/* Cloudflare Pages Function: /api/workspace
   GET  → { ok, data, updated }   the signed-in account's saved numbers
   POST { data } → { ok, updated } replaces them

   One row per account in the site's own D1 database (table workspace, made on
   first use). The calculator forms hold plain numbers the reader typed — no
   account passwords, nothing from the Love side. Signed out (no session
   cookie) the route answers 401 and the page hides its save bar. */
import { json, dbOf, notReady, currentUser } from './_lib/accounts.js';

const ready = async (db) => {
  await db.prepare('CREATE TABLE IF NOT EXISTS workspace (email TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)').run();
  return db;
};

export async function onRequest(context) {
  const { request } = context;
  const db = dbOf(context);
  if (!db) return notReady();
  const user = await currentUser(context);
  if (!user || !user.email) return json({ error: 'Sign in to keep a workspace.' }, 401);
  try {
    await ready(db);
    if (request.method === 'GET') {
      const row = await db.prepare('SELECT data, updated FROM workspace WHERE email = ?').bind(user.email).first();
      let data = {};
      if (row && row.data) {
        try { data = JSON.parse(row.data); } catch (e) { data = {}; }
      }
      return json({ ok: true, data: data && typeof data === 'object' ? data : {}, updated: row ? Number(row.updated) || 0 : 0 });
    }
    if (request.method === 'POST') {
      let body = null;
      try { body = await request.json(); } catch (e) { body = null; }
      const data = body && body.data && typeof body.data === 'object' ? body.data : null;
      if (!data) return json({ error: 'Send { data: {...} }.' }, 400);
      const text = JSON.stringify(data);
      if (text.length > 60000) return json({ error: 'That workspace is too big to save.' }, 413);
      const now = Date.now();
      await db.prepare('INSERT INTO workspace (email, data, updated) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET data = excluded.data, updated = excluded.updated')
        .bind(user.email, text, now).run();
      return json({ ok: true, updated: now });
    }
    return json({ error: 'Use GET or POST.' }, 405);
  } catch (e) {
    return json({ error: 'The workspace service failed.' }, 500);
  }
}
