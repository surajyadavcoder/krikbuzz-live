const path = require('path');
const express = require('express');
const cors = require('cors');
const store = require('./store');
const auth = require('./auth');
const hub = require('./hub');
const predictions = require('./predictions');
const { ask } = require('./ask');
const { isAbusive } = require('./moderation');

const CHAT_LIMIT = 5;
const CHAT_WINDOW_MS = 10_000;

// Sliding window per key: returns true if this request is over the limit.
function limiter(max, windowMs) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    const limited = recent.length >= max;
    if (!limited) recent.push(now);
    hits.set(key, recent);
    return limited;
  };
}

const text = (value, max) => (typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null);
const route = (fn) => (req, res, next) => fn(req, res, next).catch(next);

function createApp(simulator) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  const chatLimited = limiter(CHAT_LIMIT, CHAT_WINDOW_MS);
  const askLimited = limiter(10, 60_000);
  const loginLimited = limiter(20, 60_000);

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  app.post('/api/auth/signup', route(async (req, res) => {
    const email = text(req.body?.email, 200);
    const name = text(req.body?.name, 50);
    const password = req.body?.password;
    if (!email?.includes('@') || !name || typeof password !== 'string' || password.length < 6 || password.length > 72) {
      return res.status(400).json({ error: 'Enter a name, a valid email and a password of 6 to 72 characters' });
    }
    if (loginLimited(req.ip)) return res.status(429).json({ error: 'Too many attempts, wait a minute' });
    const user = await auth.createUser(email, password, name); // signup is always a fan
    if (!user) return res.status(409).json({ error: 'That email is already registered' });
    res.status(201).json(auth.session(user));
  }));

  app.post('/api/auth/login', route(async (req, res) => {
    if (loginLimited(req.ip)) return res.status(429).json({ error: 'Too many attempts, wait a minute' });
    const { email, password } = req.body || {};
    const user = typeof email === 'string' && typeof password === 'string' ? await auth.checkLogin(email, password) : null;
    if (!user) return res.status(401).json({ error: 'Wrong email or password' });
    res.json(auth.session(user));
  }));

  app.get('/api/matches', route(async (req, res) => {
    const last = await store.lastBall('demo');
    res.json({
      matches: [{ id: 'demo', teams: ['Mumbai', 'Pune'], status: 'live', score: last?.data.score ?? null, seq: last?.data.seq ?? 0, openOver: predictions.openOver(simulator.current()) }],
    });
  }));

  app.param('id', (req, res, next, id) => (id === 'demo' ? next() : res.status(404).json({ error: 'Match not found' })));

  app.get('/api/matches/:id/balls', route(async (req, res) => {
    const since = Math.max(0, parseInt(req.query.since, 10) || 0);
    res.json({ balls: await store.ballsAfter(req.params.id, since) });
  }));

  app.post('/api/matches/:id/predictions', auth.requireUser, route(async (req, res) => {
    const { innings, over, bucket } = req.body || {};
    if (!Number.isInteger(innings) || !Number.isInteger(over) || !predictions.BUCKETS.includes(bucket)) {
      return res.status(400).json({ error: 'Send innings, over and a bucket of 0-5, 6-10 or 11+' });
    }
    const open = predictions.openOver(simulator.current());
    if (!open || innings !== open.innings || over !== open.over) {
      return res.status(409).json({ error: 'That over is not open for predictions', openOver: open });
    }
    const { rowCount } = await store.query(
      'INSERT INTO predictions (user_id, match_id, game, innings, over, bucket) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING',
      [req.user.id, req.params.id, open.game, innings, over, bucket],
    );
    if (!rowCount) return res.status(409).json({ error: 'You already predicted this over' });
    res.status(201).json({ innings, over, bucket });
  }));

  app.get('/api/matches/:id/leaderboard', route(async (req, res) => {
    res.json({ leaderboard: await predictions.leaderboard(req.params.id) });
  }));

  app.get('/api/matches/:id/summary', route(async (req, res) => {
    res.json({ summary: await store.latestSummary(req.params.id) });
  }));

  app.get('/api/matches/:id/chat', route(async (req, res) => {
    const { rows } = await store.query(
      'SELECT c.id, u.name, c.text FROM chat c JOIN users u ON u.id = c.user_id WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT 50',
      [req.params.id],
    );
    res.json({ messages: rows.reverse() });
  }));

  app.post('/api/matches/:id/chat', auth.requireUser, route(async (req, res) => {
    const message = text(req.body?.text, 300);
    if (!message) return res.status(400).json({ error: 'Message must be 1 to 300 characters' });
    if (chatLimited(req.user.id)) return res.status(429).json({ error: 'Slow down: 5 messages per 10 seconds' });
    if (await isAbusive(message)) return res.status(422).json({ error: 'Message blocked as abusive' });
    const { rows } = await store.query('INSERT INTO chat (match_id, user_id, text) VALUES ($1, $2, $3) RETURNING id', [req.params.id, req.user.id, message]);
    const saved = { id: rows[0].id, name: req.user.name, text: message };
    hub.publish(req.params.id, { type: 'chat', ...saved });
    res.status(201).json(saved);
  }));

  app.post('/api/matches/:id/ask', auth.requireUser, route(async (req, res) => {
    const question = text(req.body?.question, 200);
    if (!question) return res.status(400).json({ error: 'Question must be 1 to 200 characters' });
    if (askLimited(req.user.id)) return res.status(429).json({ error: 'Too many questions, wait a minute' });
    const last = await store.lastBall(req.params.id);
    const balls = last ? await store.gameBalls(req.params.id, last.data.game) : [];
    res.json({ answer: await ask(question, balls) });
  }));

  app.post('/api/matches/:id/simulate', auth.requireUser, auth.requireAdmin, route(async (req, res) => {
    res.json({ ball: await simulator.bowl() });
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(express.static(path.join(__dirname, '../client/dist')));

  app.use((err, req, res, next) => {
    if (err.status === 400) return res.status(400).json({ error: 'Invalid JSON' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });
  return app;
}

module.exports = createApp;
