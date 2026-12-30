/* /api/push — background story alerts for the header bell.

   GET   /api/push             → { key }            the VAPID public key to subscribe with
   GET   /api/push?latest=1    → { title, body, url }  the newest story (read by the service worker)
   POST  /api/push  {subscription}   → { ok, count }   save a browser's push subscription
   POST  /api/push  {notify:true} + x-push-key header, or a GitHub Actions
                     bearer token → { ok, sent, gone }  send to every subscriber
   DELETE /api/push {endpoint} → { ok, count }          forget a subscription

   Subscriptions live in the Cloudflare D1 database bound as DB (table
   push_subs, created on first use). With no DB bound the route answers 503
   and the page simply keeps its in-page alerts. */
import { ensureKeys, publicKeyOf, sendPush } from './_lib/push.js';
import { verifyActionToken } from './_lib/ghoidc.js';

const json = (data, status) => new Response(JSON.stringify(data), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

const table = async (env) => {
  if (!env || !env.DB) return null;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, created TEXT, sub TEXT)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS push_meta (k TEXT PRIMARY KEY, v TEXT)').run();
  return env.DB;
};

const metaStore = (DB) => ({
  get: async (k) => {
    const row = await DB.prepare('SELECT v FROM push_meta WHERE k = ?').bind(k).first();
    if (!row) return null;
    try { return JSON.parse(row.v); } catch (err) { return null; }
  },
  set: async (k, v) => {
    await DB.prepare('INSERT INTO push_meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')
      .bind(k, JSON.stringify(v)).run();
  }
});

const latestStory = async (request) => {
  const origin = new URL(request.url).origin;
  for (const [file, base] of [['dancehall.json', '/dancehall/'], ['news.json', '/news/']]) {
    try {
      const res = await fetch(origin + '/' + file, { cache: 'no-store' });
      if (!res.ok) continue;
      const data = await res.json();
      const it = (data.items || []).find((x) => x && x.post && x.title && !x.promo)
        || (data.items || []).find((x) => x && x.post && x.title);
      if (!it) continue;
      const post = String(it.post).replace(/^posts\//, '');
      return {
        id: String(it.post) + '|' + String(it.title),
        title: it.title,
        body: (it.excerpt || '').slice(0, 140) || (it.source ? it.source + ' on Tube Media' : 'A new story is on Tube Media.'),
        url: base + String(it.post).replace(/^\/+/, '')
      };
    } catch (err) { /* try the next feed */ }
  }
  return { title: 'Tube Media', body: 'A new story is on Tube Media.', url: '/' };
};

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method === 'GET') {
    if (url.searchParams.get('latest')) {
      /* the alert the last send announced, when there was one; otherwise the
         newest story on the wires, for a push sent from outside this site */
      try {
        const DB = await table(env);
        if (DB) {
          const saved = await metaStore(DB).get('latest');
          if (saved && saved.title && saved.url) return json(saved);
        }
      } catch (err) { /* fall back to the wires */ }
      return json(await latestStory(request));
    }
    const DB = await table(env);
    if (!DB) return json({ key: '', ready: false });
    const jwk = await ensureKeys(metaStore(DB));
    return json({ key: publicKeyOf(jwk), ready: true });
  }

  let body = {};
  try { body = await request.json(); } catch (err) { body = {}; }

  if (request.method === 'DELETE') {
    const DB = await table(env);
    if (!DB) return json({ ok: false, count: 0 });
    if (body.endpoint) await DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(String(body.endpoint)).run();
    const row = await DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first();
    return json({ ok: true, count: row ? row.n : 0 });
  }

  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const DB = await table(env);
  if (!DB) return json({ ok: false, error: 'Push storage is not configured on this deployment' }, 503);

  if (body.subscription && body.subscription.endpoint) {
    const s = body.subscription;
    if (!s.keys || !s.keys.auth || !s.keys.p256dh) return json({ error: 'A subscription needs endpoint and keys' }, 400);
    await DB.prepare('INSERT INTO push_subs (endpoint, created, sub) VALUES (?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET sub = excluded.sub')
      .bind(String(s.endpoint), new Date().toISOString(), JSON.stringify(s)).run();
    const row = await DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first();
    return json({ ok: true, count: row ? row.n : 0 });
  }

  if (body.unsubscribe || body.endpoint) {
    const ep = String(body.unsubscribe || body.endpoint);
    await DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(ep).run();
    const row = await DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first();
    return json({ ok: true, count: row ? row.n : 0 });
  }

  if (body.notify) {
    /* a shared key when one is set, or a GitHub Actions ID token from a
       workflow of this repository, so the scheduled jobs send without a secret */
    const want = env.PUSH_SEND_KEY || '';
    const given = request.headers.get('x-push-key') || '';
    const bearer = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    let allowed = !!(want && given && given === want);
    if (!allowed && bearer) allowed = await verifyActionToken(bearer);
    if (!allowed) {
      if (!want && !bearer) return json({ ok: false, error: 'PUSH_SEND_KEY is not set on this deployment' }, 503);
      return json({ error: 'Forbidden' }, 403);
    }
    const store = metaStore(DB);
    /* a sender may name the alert (the weekly chart recap, say); without one
       the newest story on the wires is announced */
    const newest = (body.title && body.url)
      ? {
        id: 'custom|' + String(body.url) + '|' + String(body.title),
        title: String(body.title),
        body: String(body.body || 'New on Tube Media.'),
        url: String(body.url)
      }
      : await latestStory(request);
    const seen = await store.get('seen');
    if (newest.id && newest.id === seen) return json({ ok: true, skipped: true, sent: 0 });
    if (newest.id) {
      await store.set('seen', newest.id);
      await store.set('latest', { title: newest.title, body: newest.body, url: newest.url });
    }
    const jwk = await ensureKeys(store);
    const rows = (await DB.prepare('SELECT endpoint, sub FROM push_subs').all()).results || [];
    let sent = 0;
    let gone = 0;
    for (const row of rows) {
      let sub = null;
      try { sub = JSON.parse(row.sub); } catch (err) { sub = { endpoint: row.endpoint }; }
      try {
        const status = await sendPush(sub, jwk);
        if (status >= 200 && status < 300) sent += 1;
        else if (status === 404 || status === 410) {
          gone += 1;
          await DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(row.endpoint).run();
        }
      } catch (err) { /* leave the subscription for the next send */ }
    }
    return json({ ok: true, sent, gone, total: rows.length });
  }

  return json({ error: 'Send a subscription or notify:true' }, 400);
}
