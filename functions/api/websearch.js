/* /api/websearch — the web search on /web.html.

   POST /api/websearch {q} → { ok, q, results: [{ title, url, host, snippet }], diag }

   The site asks the public search pages (DuckDuckGo, and Bing, DuckDuckGo's
   instant answers and Wikipedia when those do not answer), reads out the
   titles, addresses and snippets, and returns them as plain links. Nothing
   about a search is stored. No key, no dependency.

   A phrase that came back with results is kept in Cloudflare's cache for six
   hours, so the same words are asked of the search pages once instead of once
   per visitor. The cache lives in each data centre, which is what keeps the
   public search pages from being hammered when traffic is high. */
import { webSearch } from './_lib/websearch.js';

const json = (data, status) => new Response(JSON.stringify(data), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

const TTL = 6 * 60 * 60;
const keyOf = (q) => new Request('https://tubemedia.cache/websearch?q=' +
  encodeURIComponent(q.toLowerCase().replace(/\s+/g, ' ').trim()), { method: 'GET' });

export async function onRequest(context) {
  const { request } = context;
  if (request.method !== 'POST') return json({ ok: false, error: 'Use POST with { q }' }, 405);

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const q = String(body.q || '').trim().slice(0, 200);
  if (!q) return json({ ok: false, error: 'Type something to search for first.' }, 400);

  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const key = keyOf(q);
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return json(await hit.json());
    } catch (err) { /* a miss is just a miss */ }
  }

  try {
    const diag = [];
    const results = await webSearch(q, 12, diag);
    const payload = { ok: true, q: q, results: results, diag: diag.join(' ') };
    if (cache && results.length) {
      try {
        await cache.put(key, new Response(JSON.stringify(payload), {
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=' + TTL }
        }));
      } catch (err) { /* the answer still goes back without being kept */ }
    }
    return json(payload);
  } catch (err) {
    return json({ ok: false, error: 'The search failed to answer. Try again in a moment.' }, 500);
  }
}
