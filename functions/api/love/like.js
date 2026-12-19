/* POST /api/love/like — like or pass on another account; a like they gave you
   back is a match and opens a chat */
import { json, dbOf, notReady, currentUser, readBody, cleanEmail } from '../_lib/accounts.js';
import { ensure, resolvePeer } from '../_lib/love.js';

export async function onRequestPost(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  try {
    await ensure(db);
    const who = await currentUser(context);
    if (!who) return json({ error: 'Sign in to like someone.' }, 401);
    const body = await readBody(context.request);
    if (!body) return json({ error: 'Send a JSON body.' }, 400);
    const me = cleanEmail(who.email);
    const other = await resolvePeer(db, body.peer);
    if (!other) return json({ error: 'That person is not on Love.' }, 404);
    if (other === me) return json({ error: 'That is you.' }, 400);
    const block = await db.prepare('SELECT 1 AS x FROM love_blocks WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)')
      .bind(me, other, other, me).first();
    if (block) return json({ error: 'That account is blocked.' }, 409);
    if (body.like === false) {
      await db.prepare('INSERT INTO love_passes (a, b, at) VALUES (?, ?, ?) ON CONFLICT(a, b) DO UPDATE SET at = excluded.at')
        .bind(me, other, Date.now()).run();
      await db.prepare('DELETE FROM love_likes WHERE a = ? AND b = ?').bind(me, other).run();
      return json({ ok: true, matched: false });
    }
    await db.prepare('INSERT INTO love_likes (a, b, at) VALUES (?, ?, ?) ON CONFLICT(a, b) DO UPDATE SET at = excluded.at')
      .bind(me, other, Date.now()).run();
    const back = await db.prepare('SELECT 1 AS x FROM love_likes WHERE a = ? AND b = ?').bind(other, me).first();
    return json({ ok: true, matched: !!back });
  } catch (e) {
    return json({ error: 'The Love service failed.' }, 500);
  }
}
