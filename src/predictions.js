const { query } = require('./store');

const BUCKETS = ['0-5', '6-10', '11+'];
const bucketOf = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

function pointsFor(predicted, runs) {
  const gap = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(bucketOf(runs)));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}

// The only over open for prediction is the next one that has not started.
function openOver(lastBall) {
  if (!lastBall) return { game: 1, innings: 1, over: 1 };
  const { game, innings, over } = lastBall.data;
  if (lastBall.state.done) {
    return innings === 1 ? { game, innings: 2, over: 1 } : { game: game + 1, innings: 1, over: 1 };
  }
  return over < 20 ? { game, innings, over: over + 1 } : null;
}

// Called after every ball: scores the over once it has finished.
async function scoreFinishedOver(matchId, ball, state) {
  const overFinished = state.done || (!ball.extra && state.legalBalls % 6 === 0);
  if (!overFinished) return false;
  const key = [matchId, ball.game, ball.innings, ball.over];
  const { rows } = await query(
    `SELECT COALESCE(SUM((data->>'runs')::int + (data->>'extraRuns')::int), 0)::int AS runs FROM balls
     WHERE match_id = $1 AND (data->>'game')::int = $2 AND (data->>'innings')::int = $3 AND (data->>'over')::int = $4`,
    key,
  );
  for (const bucket of BUCKETS) {
    await query(
      'UPDATE predictions SET points = $6 WHERE match_id = $1 AND game = $2 AND innings = $3 AND over = $4 AND bucket = $5 AND points IS NULL',
      [...key, bucket, pointsFor(bucket, rows[0].runs)],
    );
  }
  return true;
}

async function leaderboard(matchId) {
  const { rows } = await query(
    `SELECT u.name, COALESCE(SUM(p.points), 0)::int AS points, COUNT(*)::int AS predictions
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 GROUP BY u.id, u.name ORDER BY points DESC, u.name LIMIT 20`,
    [matchId],
  );
  return rows;
}

module.exports = { BUCKETS, bucketOf, pointsFor, openOver, scoreFinishedOver, leaderboard };
