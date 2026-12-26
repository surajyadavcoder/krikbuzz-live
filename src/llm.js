// One small client for any OpenAI-compatible provider (Gemini, Groq, OpenRouter).
// Returns null on any problem, so every caller must have a fallback.
let pausedUntil = 0;

async function complete(system, user, { maxTokens = 500 } = {}) {
  const { LLM_URL, LLM_API_KEY, LLM_MODEL } = process.env;
  if (!LLM_URL || !LLM_API_KEY || !LLM_MODEL || Date.now() < pausedUntil) return null;
  try {
    const res = await fetch(LLM_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LLM_API_KEY}` },
      body: JSON.stringify({
        model: LLM_MODEL,
        max_tokens: maxTokens,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.status === 429) pausedUntil = Date.now() + 60_000; // quota hit: stop asking for a minute
    if (!res.ok) {
      console.warn('LLM request failed with status', res.status);
      return null;
    }
    const body = await res.json();
    return body.choices?.[0]?.message?.content?.trim() || null;
  } catch (e) {
    console.warn('LLM request failed:', e.message);
    return null;
  }
}

module.exports = { complete };
