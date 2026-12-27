const test = require('node:test');
const assert = require('node:assert');
const { applyBall, newInnings, nextState } = require('../src/engine');

const ball = (runs = 0, extra = null, wicket = false) => ({ runs, extra, wicket });

test('wide adds a run but not a legal ball', () => {
  const { state } = applyBall(newInnings(1, 1), ball(0, 'wide'));
  assert.equal(state.runs, 1);
  assert.equal(state.legalBalls, 0);
});

test('six legal balls make one over and the run rate is correct', () => {
  let state = newInnings(1, 1);
  let last;
  for (let i = 0; i < 6; i++) ({ state, ball: last } = applyBall(state, ball(2)));
  assert.equal(last.score.overs, '1.0');
  assert.equal(last.score.runRate, 12);
});

test('chase ends the innings and the next game starts', () => {
  const { state } = applyBall(newInnings(1, 2, 4), ball(4));
  assert.equal(state.done, true);
  assert.equal(nextState(state).game, 2);
});

const { pointsFor } = require('../src/predictions');
const { answerFor } = require('../src/ask');
const { onlyKnownNumbers } = require('../src/commentary');

test('10 points for the right bucket, 3 for the next one, else 0', () => {
  assert.equal(pointsFor('0-5', 5), 10);
  assert.equal(pointsFor('6-10', 11), 3);
  assert.equal(pointsFor('0-5', 11), 0);
});

test('top scorer comes from the balls', () => {
  const { ball: b } = applyBall(newInnings(1, 1), ball(6));
  assert.match(answerFor('top_scorer', [b]), /Arjun with 6 runs/);
});

test('an invented number is rejected', () => {
  assert.equal(onlyKnownNumbers('A huge 6!', { runs: 6 }), true);
  assert.equal(onlyKnownNumbers('His 50 comes up!', { runs: 6 }), false);
});

const { summarise } = require('../src/summary');

test('innings summary has three highlights computed from the balls', async () => {
  delete process.env.LLM_API_KEY;
  const { ball: b } = applyBall(newInnings(1, 1), ball(6));
  const summary = await summarise([b]);
  assert.equal(summary.highlights.length, 3);
  assert.match(summary.highlights[0], /Arjun with 6 runs/);
});
