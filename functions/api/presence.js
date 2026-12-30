/* /api/presence — how many visitors are on the site right now.

   POST /api/presence {v} → { ok, now, window }

   Each page sends a random visitor id that the browser keeps; the database
   stores the last time each id was seen, and the count is the distinct ids
   seen in the last five minutes. Only that id and a timestamp are kept: no IP
   address, no page, no account. Stored in the Cloudflare D1 database bound as
   DB (table presence, created on first use). With no DB bound the route
   answers 503 and the page shows no count. */
const WINDOW_MS = 5 * 60 * 1000;

const json = (data, status) => new Response(JSON.stringify(data), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

const table = async (env) => {
  if (!env || !env.DB) return null;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS presence (vid TEXT PRIMARY KEY, seen INTEGER NOT NULL)').run();
  return env.DB;
};

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }
  const vid = String(body.v || '').toLowerCase();
  if (!/^[a-z0-9-]{8,64}$/.test(vid)) return json({ error: 'Send a visitor id as { v }' }, 400);

  try {
    const DB = await table(env);
    if (!DB) return json({ ok: false, error: 'Presence is not configured on this deployment' }, 503);
    const now = Date.now();
    const cut = now - WINDOW_MS;
    await DB.prepare('DELETE FROM presence WHERE seen < ?').bind(cut).run();
    await DB.prepare('INSERT INTO presence (vid, seen) VALUES (?, ?) ON CONFLICT(vid) DO UPDATE SET seen = excluded.seen')
      .bind(vid, now).run();
    const row = await DB.prepare('SELECT COUNT(*) AS n FROM presence').first();
    return json({ ok: true, now: row ? Number(row.n) || 0 : 0, window: WINDOW_MS / 1000 });
  } catch (err) {
    return json({ ok: false, error: 'The presence count could not be read' }, 500);
  }
}
