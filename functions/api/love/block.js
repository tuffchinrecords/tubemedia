/* POST /api/love/block — block another account: hidden from each other's
   Discover, likes and chats, and the chat thread is closed */
import { json, dbOf, notReady, currentUser, readBody, cleanEmail } from '../_lib/accounts.js';
import { ensure, resolvePeer } from '../_lib/love.js';

export async function onRequestPost(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  try {
    await ensure(db);
    const who = await currentUser(context);
    if (!who) return json({ error: 'Sign in to block someone.' }, 401);
    const body = await readBody(context.request);
    if (!body) return json({ error: 'Send a JSON body.' }, 400);
    const me = cleanEmail(who.email);
    const other = await resolvePeer(db, body.peer);
    if (!other) return json({ error: 'That person is not on Love.' }, 404);
    if (other === me) return json({ error: 'That is you.' }, 400);
    await db.prepare('INSERT INTO love_blocks (a, b, at) VALUES (?, ?, ?) ON CONFLICT(a, b) DO UPDATE SET at = excluded.at')
      .bind(me, other, Date.now()).run();
    return json({ ok: true });
  } catch (e) {
    return json({ error: 'The Love service failed.' }, 500);
  }
}
