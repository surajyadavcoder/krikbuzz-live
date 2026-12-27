// "Ask the match". The AI never writes a number: it only picks WHICH question is being asked.
// The answer is calculated from stored balls by the code below.
const llm = require('./llm');

const INTENTS = ['score', 'top_scorer', 'top_wicket_taker', 'sixes', 'fours', 'extras', 'target', 'player', 'unsupported'];
const REFUSAL = "I can't answer that from this match's data. Try the score, top scorer, top wicket taker, sixes, fours, extras, target or a player's name.";

function keywordIntent(q, player) {
  if (/predict|will |who.*win|weather|yesterday|last match|career|average|captain|strike rate/.test(q)) return 'unsupported';
  if (/top scorer|most runs|highest scorer/.test(q)) return 'top_scorer';
  if (/most wickets|top wicket|best bowler/.test(q)) return 'top_wicket_taker';
  if (/\bsix(es)?\b/.test(q) && !player) return 'sixes';
  if (/\bfours?\b/.test(q) && !player) return 'fours';
  if (/extras|wides|no.?balls/.test(q)) return 'extras';
  if (/target|need|chas/.test(q)) return 'target';
  if (player) return 'player';
  if (/\bscore\b|run rate|how many (runs|wickets|overs)/.test(q)) return 'score';
  return 'unsupported';
}

async function detectIntent(question, player) {
  const reply = await llm.complete(
    `Classify a cricket fan's question about the CURRENT match. Reply with exactly one word from: ${INTENTS.join(', ')}. ` +
      "'player' means runs or wickets of a named player. Use 'unsupported' for predictions, opinions, history or anything else.",
    question,
  );
  const word = reply?.toLowerCase().match(/[a-z_]+/)?.[0];
  return INTENTS.includes(word) ? word : keywordIntent(question.toLowerCase(), player);
}

// Totals per batter and per bowler, computed from the balls.
function stats(balls) {
  const batters = {};
  const bowlers = {};
  for (const b of balls) {
    const bat = (batters[b.batter] ||= { runs: 0, balls: 0 });
    const bowl = (bowlers[b.bowler] ||= { wickets: 0, runs: 0 });
    bat.runs += b.runs;
    if (b.extra !== 'wide') bat.balls += 1;
    bowl.runs += b.runs + b.extraRuns;
    if (b.wicket) bowl.wickets += 1;
  }
  return { batters, bowlers };
}

function leaders(table, key) {
  const best = Math.max(0, ...Object.values(table).map((v) => v[key]));
  return { best, names: Object.keys(table).filter((n) => table[n][key] === best && best > 0) };
}

function findPlayer(question, balls) {
  const names = new Set(balls.flatMap((b) => [b.batter, b.bowler]));
  return [...names].find((n) => new RegExp(`\\b${n}\\b`, 'i').test(question));
}

function answerFor(intent, balls, player) {
  if (!balls.length) return 'No balls have been bowled yet.';
  const last = balls[balls.length - 1];
  const s = last.score;
  const { batters, bowlers } = stats(balls); // whole game, both innings
  const count = (fn) => balls.filter(fn).length;

  switch (intent) {
    case 'score':
      return `${s.batting} are ${s.runs}/${s.wickets} after ${s.overs} overs (run rate ${s.runRate}).`;
    case 'top_scorer': {
      const { best, names } = leaders(batters, 'runs');
      return names.length ? `Top scorer in this match: ${names.join(' and ')} with ${best} run${best === 1 ? '' : 's'}.` : 'No batter has scored yet.';
    }
    case 'top_wicket_taker': {
      const { best, names } = leaders(bowlers, 'wickets');
      return names.length ? `Most wickets in this match: ${names.join(' and ')} with ${best}.` : 'No wickets have fallen yet.';
    }
    case 'sixes':
      return `Sixes in this match: ${count((b) => b.runs === 6)}.`;
    case 'fours':
      return `Fours in this match: ${count((b) => b.runs === 4)}.`;
    case 'extras':
      return `Extras in this match: ${balls.reduce((n, b) => n + b.extraRuns, 0)}.`;
    case 'target':
      return s.target
        ? `${s.batting} are chasing ${s.target} and need ${Math.max(0, s.target - s.runs)} more.`
        : 'This is the first innings, so there is no target yet.';
    case 'player': {
      if (!player) return REFUSAL;
      const parts = [];
      if (batters[player]) parts.push(`${batters[player].runs} runs from ${batters[player].balls} balls`);
      if (bowlers[player]) parts.push(`${bowlers[player].wickets} wickets for ${bowlers[player].runs} runs`);
      return `${player} in this match: ${parts.join('; ')}.`;
    }
    default:
      return REFUSAL;
  }
}

async function ask(question, balls) {
  const player = findPlayer(question, balls);
  return answerFor(await detectIntent(question, player), balls, player);
}

module.exports = { stats, leaders, ask, answerFor, keywordIntent, REFUSAL };
