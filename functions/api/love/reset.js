/* POST /api/love/reset — clear your Love profile, likes, passes, blocks,
   chats and messages; your account stays */
import { json, dbOf, notReady, currentUser, cleanEmail } from '../_lib/accounts.js';
import { ensure } from '../_lib/love.js';

export async function onRequestPost(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  try {
    await ensure(db);
    const who = await currentUser(context);
    if (!who) return json({ error: 'Sign in to reset your Love data.' }, 401);
    const me = cleanEmail(who.email);
    await Promise.all([
      db.prepare('DELETE FROM love_likes WHERE a = ? OR b = ?').bind(me, me).run(),
      db.prepare('DELETE FROM love_passes WHERE a = ? OR b = ?').bind(me, me).run(),
      db.prepare('DELETE FROM love_blocks WHERE a = ? OR b = ?').bind(me, me).run(),
      db.prepare('DELETE FROM love_messages WHERE a = ? OR b = ?').bind(me, me).run(),
      db.prepare('UPDATE users SET love = NULL WHERE email = ?').bind(me).run()
    ]);
    return json({ ok: true });
  } catch (e) {
    return json({ error: 'The Love service failed.' }, 500);
  }
}
