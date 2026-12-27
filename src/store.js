const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on('error', (e) => console.error('database connection lost', e.message));
const query = (text, params) => pool.query(text, params);

async function init() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id            serial PRIMARY KEY,
      email         text NOT NULL UNIQUE,
      name          text NOT NULL,
      password_hash text NOT NULL,
      role          text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin'))
    );
    CREATE TABLE IF NOT EXISTS balls (
      match_id   text        NOT NULL,
      seq        integer     NOT NULL,
      data       jsonb       NOT NULL,  -- the ball exactly as clients receive it
      state      jsonb       NOT NULL,  -- match state after this ball, used to resume after a restart
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (match_id, seq)
    );
    CREATE TABLE IF NOT EXISTS predictions (
      user_id  integer NOT NULL REFERENCES users(id),
      match_id text    NOT NULL,
      game     integer NOT NULL,   -- the demo loops, so each new game gets its own predictions
      innings  integer NOT NULL,
      over     integer NOT NULL,
      bucket   text    NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
      points   integer,            -- NULL until the over is complete
      PRIMARY KEY (user_id, match_id, game, innings, over)  -- one prediction per fan per over
    );
    CREATE TABLE IF NOT EXISTS chat (
      id         serial PRIMARY KEY,
      match_id   text        NOT NULL,
      user_id    integer     NOT NULL REFERENCES users(id),
      text       text        NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );`);
}

async function saveBall(matchId, ball, state) {
  await query('INSERT INTO balls (match_id, seq, data, state) VALUES ($1, $2, $3, $4)', [matchId, ball.seq, ball, state]);
}

async function saveCommentary(matchId, seq, commentary) {
  await query("UPDATE balls SET data = data || jsonb_build_object('commentary', $3::text) WHERE match_id = $1 AND seq = $2", [matchId, seq, commentary]);
}

async function saveSummary(matchId, seq, summary) {
  await query("UPDATE balls SET data = data || jsonb_build_object('summary', $3::jsonb) WHERE match_id = $1 AND seq = $2", [matchId, seq, JSON.stringify(summary)]);
}

// The newest finished innings, stored on its last ball.
async function latestSummary(matchId) {
  const { rows } = await query("SELECT data->'summary' AS summary FROM balls WHERE match_id = $1 AND data ? 'summary' ORDER BY seq DESC LIMIT 1", [matchId]);
  return rows[0]?.summary || null;
}

async function ballsAfter(matchId, since) {
  const { rows } = await query('SELECT data FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq', [matchId, since]);
  return rows.map((r) => r.data);
}

async function gameBalls(matchId, game) {
  const { rows } = await query("SELECT data FROM balls WHERE match_id = $1 AND (data->>'game')::int = $2 ORDER BY seq", [matchId, game]);
  return rows.map((r) => r.data);
}

async function lastBall(matchId) {
  const { rows } = await query('SELECT data, state FROM balls WHERE match_id = $1 ORDER BY seq DESC LIMIT 1', [matchId]);
  return rows[0] || null;
}

// The demo loops forever, so old balls are removed to keep a free database small.
async function prune() {
  await query("DELETE FROM balls WHERE created_at < now() - interval '1 day'");
}

module.exports = { pool, query, init, saveBall, saveCommentary, saveSummary, latestSummary, ballsAfter, gameBalls, lastBall, prune };
