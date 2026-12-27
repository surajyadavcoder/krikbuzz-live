const engine = require('./engine');
const store = require('./store');
const hub = require('./hub');
const predictions = require('./predictions');
const commentary = require('./commentary');
const { summarise } = require('./summary');

async function createSimulator(matchId) {
  let last = await store.lastBall(matchId); // { data, state } of the newest ball
  let started = last; // includes a ball that is still being saved
  let queue = Promise.resolve();

  async function deliver() {
    const result = engine.applyBall(engine.nextState(last?.state), engine.randomOutcome());
    const ball = { type: 'ball', matchId, seq: (last?.data.seq ?? 0) + 1, ...result.ball };
    ball.commentary = commentary.templateLine(ball);
    started = { data: ball, state: result.state }; // locks predictions before the first await
    try {
      await store.saveBall(matchId, ball, result.state); // save first, then broadcast
    } catch (e) {
      started = last;
      throw e;
    }
    last = started;
    hub.broadcast(matchId, ball);
    addAiCommentary(ball); // deliberately not awaited: AI must never delay the feed
    if (result.state.done) addSummary(ball); // not awaited either
    if (await predictions.scoreFinishedOver(matchId, ball, result.state)) {
      hub.publish(matchId, { type: 'leaderboard', leaderboard: await predictions.leaderboard(matchId) });
    }
    if (ball.seq % 1000 === 0) await store.prune();
    return ball;
  }

  let aiBusy = false;
  async function addAiCommentary(ball) {
    if (aiBusy || hub.watchers(matchId) === 0) return; // save free-tier quota when nobody is watching
    aiBusy = true;
    try {
      const line = await commentary.aiLine(ball);
      if (line) {
        await store.saveCommentary(matchId, ball.seq, line);
        hub.publish(matchId, { type: 'commentary', seq: ball.seq, commentary: line });
      }
    } catch (e) {
      console.error('commentary failed', e.message);
    } finally {
      aiBusy = false;
    }
  }

  async function addSummary(lastOfInnings) {
    try {
      const balls = await store.gameBalls(matchId, lastOfInnings.game);
      const summary = await summarise(balls.filter((b) => b.innings === lastOfInnings.innings));
      await store.saveSummary(matchId, lastOfInnings.seq, summary);
      hub.publish(matchId, { type: 'summary', ...summary });
    } catch (e) {
      console.error('summary failed', e.message);
    }
  }

  // One ball at a time, even if the admin and the timer ask together.
  function bowl() {
    const next = queue.then(deliver);
    queue = next.catch(() => {});
    return next;
  }

  function start(intervalMs = 2500) {
    const loop = () => bowl().catch((e) => console.error('ball failed', e.message)).finally(() => setTimeout(loop, intervalMs));
    loop();
  }

  return { bowl, start, current: () => started };
}

module.exports = { createSimulator };
