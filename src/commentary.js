const llm = require('./llm');

// Always-available line built only from the ball itself.
function templateLine(b) {
  const who = `${b.bowler} to ${b.batter}`;
  if (b.wicket) return `${who}: OUT! ${b.batter} has to go.`;
  if (b.extra === 'wide') return `${who}: wide, one extra run.`;
  if (b.extra === 'noball') return `${who}: no ball, one extra run.`;
  if (b.runs === 6) return `${who}: SIX, that has gone all the way!`;
  if (b.runs === 4) return `${who}: FOUR, beats the field.`;
  if (b.runs === 0) return `${who}: dot ball.`;
  return `${who}: ${b.runs} run${b.runs > 1 ? 's' : ''}.`;
}

// Guardrail: every number in the AI line must exist in the data we gave it.
function onlyKnownNumbers(line, data) {
  const known = new Set(JSON.stringify(data).match(/\d+(\.\d+)?/g) || []);
  return (line.match(/\d+(\.\d+)?/g) || []).every((n) => known.has(n));
}

async function aiLine(ball) {
  const line = await llm.complete(
    'You are a cricket commentator. Reply with ONE short line about this delivery. Use only the facts in the JSON. Do not mention any statistic or number that is not in it.',
    JSON.stringify(ball),
  );
  if (!line) return null;
  const oneLine = line.split('\n')[0].slice(0, 200);
  return onlyKnownNumbers(oneLine, ball) ? oneLine : null;
}

module.exports = { templateLine, aiLine, onlyKnownNumbers };
