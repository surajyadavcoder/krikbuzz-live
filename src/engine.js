// Pure match rules: no database, no network, so it is easy to test.
const TEAMS = {
  Mumbai: ['Arjun', 'Kabir', 'Rohan', 'Vivaan', 'Ishaan', 'Aditya', 'Dev', 'Yash', 'Nikhil', 'Sahil', 'Om'],
  Pune: ['Aarav', 'Reyansh', 'Karan', 'Manav', 'Parth', 'Neel', 'Ansh', 'Tejas', 'Veer', 'Harsh', 'Laksh'],
};
const OVERS = 20;

function newInnings(game, innings, target = null) {
  const [batting, bowling] = innings === 1 ? ['Mumbai', 'Pune'] : ['Pune', 'Mumbai'];
  return { game, innings, batting, bowling, target, runs: 0, wickets: 0, legalBalls: 0, striker: 0, nonStriker: 1, done: false };
}

// Random result of one delivery.
function randomOutcome(random = Math.random) {
  const r = random();
  if (r < 0.04) return { runs: 0, extra: 'wide', wicket: false };
  if (r < 0.06) return { runs: 0, extra: 'noball', wicket: false };
  if (r < 0.11) return { runs: 0, extra: null, wicket: true };
  const table = [[0.42, 0], [0.73, 1], [0.82, 2], [0.83, 3], [0.94, 4], [1, 6]];
  const x = random();
  return { runs: table.find(([limit]) => x < limit)[1], extra: null, wicket: false };
}

// Applies one delivery and returns the new state plus the ball record.
function applyBall(state, outcome) {
  const s = { ...state };
  const players = TEAMS[s.batting];
  const over = Math.floor(s.legalBalls / 6);
  const ball = {
    game: s.game, innings: s.innings, over: over + 1, ballInOver: (s.legalBalls % 6) + 1,
    batter: players[s.striker], bowler: TEAMS[s.bowling][10 - (over % 5)],
    runs: outcome.runs, extra: outcome.extra, extraRuns: outcome.extra ? 1 : 0, wicket: outcome.wicket,
  };

  s.runs += ball.runs + ball.extraRuns;
  if (!ball.extra) s.legalBalls += 1; // wides and no-balls do not count towards the over
  if (ball.wicket) {
    s.wickets += 1;
    s.striker = Math.min(s.wickets + 1, 10); // next batter comes in
  }
  if (ball.runs % 2 === 1) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  if (!ball.extra && s.legalBalls % 6 === 0) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];

  s.done = s.wickets === 10 || s.legalBalls === OVERS * 6 || (s.target !== null && s.runs >= s.target);
  return { state: s, ball: { ...ball, score: scoreOf(s) } };
}

function scoreOf(s) {
  return {
    batting: s.batting, runs: s.runs, wickets: s.wickets,
    overs: `${Math.floor(s.legalBalls / 6)}.${s.legalBalls % 6}`,
    runRate: s.legalBalls ? Number(((s.runs * 6) / s.legalBalls).toFixed(2)) : 0,
    target: s.target,
  };
}

// State to use for the next delivery (starts a new innings or a new game when needed).
function nextState(s) {
  if (!s) return newInnings(1, 1);
  if (!s.done) return s;
  return s.innings === 1 ? newInnings(s.game, 2, s.runs + 1) : newInnings(s.game + 1, 1);
}

module.exports = { applyBall, randomOutcome, nextState, newInnings, scoreOf };
