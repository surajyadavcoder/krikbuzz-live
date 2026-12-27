// Innings summary: the three highlights are calculated by code, the AI only rewords them.
const llm = require('./llm');
const { onlyKnownNumbers } = require('./commentary');
const { stats, leaders } = require('./ask');

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function highlights(balls) {
  const { batters, bowlers } = stats(balls);
  const bat = leaders(batters, 'runs');
  const bowl = leaders(bowlers, 'wickets');
  const fours = balls.filter((b) => b.runs === 4).length;
  const sixes = balls.filter((b) => b.runs === 6).length;
  return [
    bat.names.length ? `Top scorer: ${bat.names.join(' and ')} with ${plural(bat.best, 'run')}.` : 'No batter scored.',
    bowl.names.length ? `Best bowling: ${bowl.names.join(' and ')} with ${plural(bowl.best, 'wicket')}.` : 'No wickets fell.',
    `Boundaries: ${plural(fours, 'four')}, ${fours === 1 && sixes === 1 ? 'one six' : sixes + (sixes === 1 ? ' six' : ' sixes')}.`,
  ];
}

async function summarise(balls) {
  const last = balls[balls.length - 1];
  const facts = highlights(balls);
  const summary = { game: last.game, innings: last.innings, score: last.score, highlights: facts };
  const reply = await llm.complete(
    'Rewrite these three cricket highlights in a lively style, one per line, three lines only. Keep every name and number exactly. Add no new facts.',
    facts.join('\n'),
  );
  const lines = reply?.split('\n').map((l) => l.replace(/^[-*\d.)\s]+/, '').trim()).filter(Boolean);
  if (lines?.length === 3 && lines.every((line, i) => onlyKnownNumbers(line, facts[i]))) summary.highlights = lines;
  return summary;
}

module.exports = { highlights, summarise };
