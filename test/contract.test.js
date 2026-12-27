// Needs a throwaway database: TEST_DATABASE_URL. All its tables are emptied.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET = 'test-secret';
delete process.env.LLM_API_KEY;

const WebSocket = require('ws');
const createApp = require('../src/app');
const store = require('../src/store');
const auth = require('../src/auth');
const hub = require('../src/hub');
const { createSimulator } = require('../src/simulator');

test('API contract and realtime', { skip: !process.env.TEST_DATABASE_URL && 'set TEST_DATABASE_URL' }, async (t) => {
  await store.init();
  await store.query('TRUNCATE balls, predictions, chat, users RESTART IDENTITY');
  const sim = await createSimulator('demo');
  const server = http.createServer(createApp(sim));
  const wss = hub.attach(server);
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;

  const call = async (method, url, body, token) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  let fan;
  let admin;
  await t.test('auth and roles', async () => {
    const signup = await call('POST', '/api/auth/signup', { email: 'a@b.co', password: 'secret1', name: 'A', role: 'admin' });
    assert.equal(signup.body.user.role, 'fan'); // cannot make yourself admin
    fan = signup.body.token;
    assert.equal((await call('POST', '/api/auth/login', { email: 'a@b.co', password: 'nope' })).status, 401);
    await auth.createUser('admin@b.co', 'secret1', 'Admin', 'admin');
    admin = (await call('POST', '/api/auth/login', { email: 'admin@b.co', password: 'secret1' })).body.token;
    assert.equal((await call('POST', '/api/matches/demo/simulate', {})).status, 401);
    assert.equal((await call('POST', '/api/matches/demo/simulate', {}, fan)).status, 403);
    assert.equal((await call('POST', '/api/matches/demo/simulate', {}, admin)).status, 200);
  });

  await t.test('predictions lock and score', async () => {
    const url = '/api/matches/demo/predictions';
    assert.equal((await call('POST', url, { innings: 1, over: 1, bucket: '0-5' }, fan)).status, 409); // already started
    assert.equal((await call('POST', url, { innings: 1, over: 2, bucket: '6-10' }, fan)).status, 201);
    assert.equal((await call('POST', url, { innings: 1, over: 2, bucket: '11+' }, fan)).status, 409); // only one
    while (sim.current().data.over < 3) await sim.bowl();
    const { body } = await call('GET', '/api/matches/demo/leaderboard');
    assert.ok([0, 3, 10].includes(body.leaderboard[0].points));
    const { rows } = await store.query('SELECT points FROM predictions');
    assert.notEqual(rows[0].points, null);
  });

  await t.test('chat moderation and rate limit', async () => {
    const send = (message) => call('POST', '/api/matches/demo/chat', { text: message }, fan);
    assert.equal((await send('you idiot')).status, 422);
    for (let i = 0; i < 4; i++) assert.equal((await send('what a shot')).status, 201);
    assert.equal((await send('one more')).status, 429);
  });

  await t.test('ask answers from data and refuses the rest', async () => {
    const ask = async (question) => (await call('POST', '/api/matches/demo/ask', { question }, fan)).body.answer;
    assert.match(await ask('what is the score?'), /Mumbai are \d+\/\d+/);
    assert.match(await ask('who will win?'), /can't answer/);
  });

  await t.test('summary appears when an innings ends', async () => {
    while (!sim.current().state.done) await sim.bowl();
    await new Promise((r) => setTimeout(r, 500));
    const { body } = await call('GET', '/api/matches/demo/summary');
    assert.equal(body.summary.highlights.length, 3);
  });

  await t.test('50 clients get every ball in order after reconnecting', async () => {
    const from = sim.current().data.seq;
    const clients = Array.from({ length: 50 }, () => {
      const got = [];
      const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=${from - 3}`);
      ws.on('message', (m) => {
        const msg = JSON.parse(m);
        if (msg.type === 'ball') got.push(msg.seq);
      });
      return { ws, got };
    });
    for (let i = 0; i < 20; i++) await sim.bowl();
    await new Promise((r) => setTimeout(r, 1000));
    const expected = Array.from({ length: 23 }, (_, i) => from - 2 + i);
    for (const c of clients) assert.deepEqual(c.got, expected);
    const rest = await call('GET', `/api/matches/demo/balls?since=${from}`);
    assert.equal(rest.body.balls.length, 20);
    for (const c of clients) c.ws.close();
  });

  wss.close();
  server.closeAllConnections();
  server.close();
  await store.pool.end();
});
