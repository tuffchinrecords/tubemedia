/* /api/vote — the Artist 100 reader poll: who is your favourite artist.

   GET  /api/vote            → { ok, total, top: [{ slug, name, n }] }
   POST /api/vote {slug}     → counts one vote per visitor per day, returns the tally

   Votes live in the Cloudflare D1 database bound as DB (tables votes,
   vote_log, created on first use). One vote per IP address per day; the
   address is hashed and never stored in the clear. With no DB bound the route
   answers 503 and the page shows the chart without the poll. */
const json = (data, status) => new Response(JSON.stringify(data), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

const table = async (env) => {
  if (!env || !env.DB) return null;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS votes (slug TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS vote_log (day TEXT NOT NULL, ip TEXT NOT NULL, slug TEXT NOT NULL, PRIMARY KEY (day, ip))').run();
  return env.DB;
};

const namesOf = async (request, slugs) => {
  const out = {};
  try {
    const res = await fetch(new URL(request.url).origin + '/dancehall/artists.json', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      for (const r of data.rows || []) {
        const slug = r[7] || String(r[2] || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        if (slug) out[slug] = String(r[2] || '');
      }
    }
  } catch (err) { /* the tally still works without the names */ }
  for (const s of slugs) if (!out[s]) out[s] = String(s).replace(/-/g, ' ');
  return out;
};

const tally = async (request, DB) => {
  const rows = (await DB.prepare('SELECT slug, n FROM votes ORDER BY n DESC, slug ASC LIMIT 20').all()).results || [];
  const names = await namesOf(request, rows.map((r) => r.slug));
  const totalRow = await DB.prepare('SELECT COALESCE(SUM(n), 0) AS t FROM votes').first();
  return {
    ok: true,
    total: totalRow ? Number(totalRow.t) || 0 : 0,
    top: rows.map((r) => ({ slug: r.slug, name: names[r.slug] || r.slug, n: Number(r.n) || 0 }))
  };
};

const hashIp = async (ip) => {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tm-vote|' + ip));
    return Array.from(new Uint8Array(buf)).slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch (err) {
    return 'x' + ip.length;
  }
};

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'GET') {
    try {
      const DB = await table(env);
      if (!DB) return json({ ok: false, top: [], total: 0, error: 'Voting is not configured on this deployment' }, 503);
      return json(await tally(request, DB));
    } catch (err) {
      return json({ ok: false, top: [], total: 0, error: 'The vote tally could not be read' }, 500);
    }
  }
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const slug = String(body.slug || '').toLowerCase();
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return json({ error: 'Send the artist as { slug }' }, 400);

  try {
    const DB = await table(env);
    if (!DB) return json({ ok: false, top: [], total: 0, error: 'Voting is not configured on this deployment' }, 503);
    const day = new Date().toISOString().slice(0, 10);
    const ip = await hashIp(request.headers.get('cf-connecting-ip') || 'unknown');
    const log = await DB.prepare('INSERT OR IGNORE INTO vote_log (day, ip, slug) VALUES (?, ?, ?)').bind(day, ip, slug).run();
    let counted = false;
    if (log && log.meta && log.meta.changes > 0) {
      await DB.prepare('INSERT INTO votes (slug, n) VALUES (?, 1) ON CONFLICT(slug) DO UPDATE SET n = n + 1').bind(slug).run();
      counted = true;
    }
    const out = await tally(request, DB);
    return json(Object.assign({ counted }, out));
  } catch (err) {
    return json({ ok: false, top: [], total: 0, error: 'The vote could not be saved' }, 500);
  }
}
