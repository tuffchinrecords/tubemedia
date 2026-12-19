/* GET  /api/love/chat?peer=<id>  — the messages with one match (marks theirs read)
   POST /api/love/chat            — send { peer, text } (matches only, 20 a minute) */
import { json, dbOf, notReady, currentUser, readBody, cleanEmail } from '../_lib/accounts.js';
import { ensure, resolvePeer } from '../_lib/love.js';

const MAX = 240;
const listOf = (rows) => (rows && rows.results ? rows.results : []).map((m) => ({
  id: Number(m.id), from: m.from, text: String(m.text), at: Number(m.at)
}));

async function isMatch(db, me, other) {
  const a = await db.prepare('SELECT 1 AS x FROM love_likes WHERE a = ? AND b = ?').bind(me, other).first();
  const b = await db.prepare('SELECT 1 AS x FROM love_likes WHERE a = ? AND b = ?').bind(other, me).first();
  const blk = await db.prepare('SELECT 1 AS x FROM love_blocks WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)')
    .bind(me, other, other, me).first();
  return !!(a && b && !blk);
}

export async function onRequestGet(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  try {
    await ensure(db);
    const who = await currentUser(context);
    if (!who) return json({ error: 'Sign in to open the chat.' }, 401);
    const me = cleanEmail(who.email);
    const url = new URL(context.request.url);
    const other = await resolvePeer(db, url.searchParams.get('peer'));
    if (!other) return json({ error: 'That person is not on Love.' }, 404);
    if (!(await isMatch(db, me, other))) return json({ error: 'You can chat once you have both liked each other.' }, 403);
    await db.prepare('UPDATE love_messages SET seen = 1 WHERE a = ? AND b = ? AND seen = 0').bind(other, me).run();
    const rows = await db.prepare(
      'SELECT id, text, at, CASE WHEN a = ? THEN \'me\' ELSE \'them\' END AS "from" FROM love_messages ' +
      'WHERE (a = ? AND b = ?) OR (a = ? AND b = ?) ORDER BY id DESC LIMIT 200'
    ).bind(me, me, other, other, me).all();
    return json({ messages: listOf(rows).reverse() });
  } catch (e) {
    return json({ error: 'The Love service failed.' }, 500);
  }
}

export async function onRequestPost(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  try {
    await ensure(db);
    const who = await currentUser(context);
    if (!who) return json({ error: 'Sign in to send a message.' }, 401);
    const body = await readBody(context.request);
    if (!body) return json({ error: 'Send a JSON body.' }, 400);
    const me = cleanEmail(who.email);
    const other = await resolvePeer(db, body.peer);
    if (!other) return json({ error: 'That person is not on Love.' }, 404);
    if (!(await isMatch(db, me, other))) return json({ error: 'You can chat once you have both liked each other.' }, 403);
    const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, MAX);
    if (!text) return json({ error: 'Write a message first.' }, 400);
    const recent = await db.prepare('SELECT COUNT(*) AS n FROM love_messages WHERE a = ? AND at > ?').bind(me, Date.now() - 60000).first();
    if (recent && Number(recent.n) >= 20) return json({ error: 'Slow down a little — 20 messages a minute.' }, 429);
    const now = Date.now();
    const res = await db.prepare('INSERT INTO love_messages (a, b, text, at, seen) VALUES (?, ?, ?, ?, 0)')
      .bind(me, other, text, now).run();
    return json({ ok: true, id: Number(res && res.meta ? res.meta.last_row_id : 0), at: now });
  } catch (e) {
    return json({ error: 'The Love service failed.' }, 500);
  }
}
