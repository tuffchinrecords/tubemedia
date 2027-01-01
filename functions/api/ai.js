/* Cloudflare Pages Function: /api/ai
   POST { prompt } → { ok, text } — drafts the AI analyzer's prompt on the server
   with an OpenAI-compatible chat API. The key is an environment variable
   (AI_API_KEY, set in the app; AI_MODEL is optional and defaults to gpt-4o-mini).
   Until a key is entered the route answers 503 with a clear message, and the
   page shows that sentence. One address gets 30 drafts an hour. */
const json = (body, status) => new Response(JSON.stringify(body), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

/* one address: 30 drafts an hour, counted per IP in Cloudflare's cache, like
   the media and flight routes */
const limited = async (request, max, windowSec) => {
  const cache = (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
  if (!cache) return false;
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (!ip) return false;
  const key = new Request('https://tubemedia.cache/ai-limit?ip=' + encodeURIComponent(ip), { method: 'GET' });
  const now = Date.now();
  let n = 0;
  let reset = now + windowSec * 1000;
  try {
    const hit = await cache.match(key);
    if (hit) {
      const parts = String(await hit.text()).split(':');
      if (Number.isFinite(Number(parts[0]))) n = Number(parts[0]);
      if (Number.isFinite(Number(parts[1]))) reset = Number(parts[1]);
    }
  } catch (err) { /* count from one */ }
  if (now >= reset) { n = 0; reset = now + windowSec * 1000; }
  if (n >= max) return true;
  try {
    await cache.put(key, new Response((n + 1) + ':' + reset, {
      headers: { 'content-type': 'text/plain', 'cache-control': 'public, max-age=' + windowSec }
    }));
  } catch (err) { /* the draft still runs */ }
  return false;
};

export async function onRequestPost(context) {
  const { request, env } = context;
  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const prompt = String(body.prompt || '').trim().slice(0, 6000);
  if (!prompt) return json({ ok: false, error: 'Send the prompt to draft.' }, 400);

  const key = String((env && env.AI_API_KEY) || '').trim();
  if (!key) {
    return json({ ok: false, error: 'The AI drafter is not switched on yet — the site owner has not entered an API key.' }, 503);
  }
  if (await limited(request, 30, 3600)) {
    return json({ ok: false, error: 'That is a lot of drafts in an hour — try again in a little while.' }, 429);
  }

  const base = String((env && env.AI_BASE_URL) || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = String((env && env.AI_MODEL) || 'gpt-4o-mini');
  try {
    const res = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: model,
        temperature: 0.6,
        max_tokens: 520,
        messages: [
          { role: 'system', content: 'You are a plain-spoken creator-economy writing assistant for Tube Media. Be concrete and honest, never invent statistics, and keep the reply under 250 words.' },
          { role: 'user', content: prompt }
        ]
      })
    });
    let data = null;
    try { data = await res.json(); } catch (err) { data = null; }
    if (!res.ok || !data) {
      const msg = data && data.error && data.error.message ? data.error.message : 'The AI service did not answer right now.';
      return json({ ok: false, error: msg }, res.status === 401 || res.status === 403 ? 502 : 502);
    }
    const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content
      ? String(data.choices[0].message.content).trim()
      : '';
    if (!text) return json({ ok: false, error: 'The AI service sent an empty answer. Try again.' }, 502);
    return json({ ok: true, text: text });
  } catch (err) {
    return json({ ok: false, error: 'The AI service could not be reached. Try again in a moment.' }, 502);
  }
}
