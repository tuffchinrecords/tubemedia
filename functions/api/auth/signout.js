/* POST /api/auth/signout — end the session and clear the cookie */
import { json, dbOf, readCookies, sha256Hex, clearCookie, COOKIE } from '../_lib/accounts.js';

export async function onRequestPost(context) {
  const db = dbOf(context);
  const token = readCookies(context.request)[COOKIE];
  if (db && token) {
    try {
      const th = await sha256Hex(token);
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(th).run();
    } catch (e) { /* the cookie is cleared anyway */ }
  }
  return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
}
