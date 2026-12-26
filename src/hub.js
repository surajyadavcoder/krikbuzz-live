const { WebSocketServer } = require('ws');
const store = require('./store');

const rooms = new Map(); // matchId -> Set of sockets

function send(ws, ball) {
  if (ws.readyState !== ws.OPEN || ball.seq <= ws.lastSeq) return; // never send a ball twice
  ws.lastSeq = ball.seq;
  ws.send(JSON.stringify(ball));
}

function broadcast(matchId, ball) {
  for (const ws of rooms.get(matchId) || []) {
    if (ws.pending) ws.pending.push(ball); // still replaying history: hold live balls back
    else send(ws, ball);
  }
}

// Chat, leaderboard and commentary messages (balls go through broadcast, which keeps their order).
function publish(matchId, message) {
  const text = JSON.stringify(message);
  for (const ws of rooms.get(matchId) || []) {
    if (ws.readyState === ws.OPEN) ws.send(text);
  }
}

const watchers = (matchId) => rooms.get(matchId)?.size || 0;

function attach(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', async (ws, req) => {
    const params = new URL(req.url, 'http://x').searchParams;
    const matchId = params.get('matchId') || 'demo';
    const since = Math.max(0, parseInt(params.get('since'), 10) || 0);

    ws.alive = true;
    ws.on('pong', () => (ws.alive = true));
    ws.lastSeq = since;
    ws.pending = [];
    // Join the room BEFORE reading history, so no ball can fall in the gap.
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(ws);
    ws.on('close', () => rooms.get(matchId).delete(ws));
    ws.on('error', () => ws.terminate());

    try {
      const missed = await store.ballsAfter(matchId, since);
      for (const ball of missed) send(ws, ball);
      for (const ball of ws.pending) send(ws, ball);
      ws.pending = null;
    } catch (err) {
      console.error('replay failed', err);
      ws.close(1011);
    }
  });
  // Drop connections that died silently (phone lost network).
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 30_000);
  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}

module.exports = { attach, broadcast, publish, watchers };
