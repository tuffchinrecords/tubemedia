/* /api/websearch — the web search on /web.html.

   POST /api/websearch {q} → { ok, q, results: [{ title, url, host, snippet }], diag }

   The site asks the public search pages (DuckDuckGo, and Bing, DuckDuckGo's
   instant answers and Wikipedia when those do not answer), reads out the
   titles, addresses and snippets, and returns them as plain links. Nothing
   about a search is stored. No key, no dependency. */
import { webSearch } from './_lib/websearch.js';

const json = (data, status) => new Response(JSON.stringify(data), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

export async function onRequest(context) {
  const { request } = context;
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST with { q }' }, 405);

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const q = String(body.q || '').trim().slice(0, 200);
  if (!q) return json({ ok: false, error: 'Type something to search for first.' }, 400);

  try {
    const diag = [];
    const results = await webSearch(q, 12, diag);
    return json({ ok: true, q: q, results: results, diag: diag.join(' ') });
  } catch (err) {
    return json({ ok: false, error: 'The search failed to answer. Try again in a moment.' }, 500);
  }
}
