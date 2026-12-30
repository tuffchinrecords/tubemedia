/* /api/ask — Tube Media's AI web search.

   POST /api/ask {q} → { ok, q, ai, answer, sources: [{ n, title, url, host }],
                        results: [{ title, url, host, snippet }], note }

   The site searches the public web, reads the top pages, and asks a language
   model to answer from those pages only, citing them by number. Nothing about
   a search is stored. The model key is read from GROQ_API_KEY (an
   OpenAI-compatible chat endpoint; ASK_MODEL and ASK_BASE override the
   defaults). With no key the route still answers with the web results. */
import { askQuestion } from './_lib/ask.js';

const json = (data, status) => new Response(JSON.stringify(data), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST with { q }' }, 405);

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const q = String(body.q || '').trim().slice(0, 300);
  if (!q) return json({ ok: false, error: 'Ask a question first.' }, 400);

  try {
    const out = await askQuestion({
      q: q,
      key: (env && env.GROQ_API_KEY) || '',
      model: (env && env.ASK_MODEL) || '',
      base: (env && env.ASK_BASE) || ''
    });
    return json(out);
  } catch (err) {
    return json({ ok: false, error: 'The AI search failed to answer. Try again in a moment.' }, 500);
  }
}
