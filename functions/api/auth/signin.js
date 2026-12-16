/* POST /api/auth/signin — sign in with { email, password } */
import {
  json, dbOf, notReady, cleanEmail, randomHex, hashPassword, safeEqual,
  readBody, startSession, tooManyTries, clientIp
} from '../_lib/accounts.js';

export async function onRequestPost(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  const body = await readBody(context.request);
  if (!body) return json({ error: 'Send a JSON body.' }, 400);
  const email = cleanEmail(body.email);
  const password = String(body.password || '');
  if (!email || !password) return json({ error: 'Email or password is wrong.' }, 401);
  try {
    const key = clientIp(context) + '|' + email;
    if (await tooManyTries(db, key)) {
      return json({ error: 'Too many tries — wait a few minutes and try again.' }, 429);
    }
    const u = await db.prepare('SELECT email, name, salt, hash FROM users WHERE email = ?').bind(email).first();
    if (!u || !u.salt || !u.hash) {
      await hashPassword(password, randomHex(16));
      return json({ error: 'Email or password is wrong.' }, 401);
    }
    const hash = await hashPassword(password, u.salt);
    if (!safeEqual(hash, u.hash)) return json({ error: 'Email or password is wrong.' }, 401);
    const cookie = await startSession(context, email);
    await db.prepare('DELETE FROM attempts WHERE k = ?').bind(key).run();
    return json({ email: u.email, name: u.name }, 200, { 'set-cookie': cookie });
  } catch (e) {
    return json({ error: 'The account service failed.' }, 500);
  }
}
