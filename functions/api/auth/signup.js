/* POST /api/auth/signup — create an email account { email, password, name } */
import {
  json, dbOf, notReady, cleanEmail, emailOk, checkPassword, randomHex, hashPassword,
  readBody, startSession, tooManyTries, clientIp
} from '../_lib/accounts.js';

export async function onRequestPost(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  const body = await readBody(context.request);
  if (!body) return json({ error: 'Send a JSON body.' }, 400);
  const email = cleanEmail(body.email);
  const password = String(body.password || '');
  const name = String(body.name || '').trim().slice(0, 24) || email.split('@')[0].slice(0, 24);
  if (!emailOk(email)) return json({ error: 'Enter a real email address, like you@example.com.' }, 400);
  try {
    if (await tooManyTries(db, clientIp(context) + '|' + email)) {
      return json({ error: 'Too many tries — wait a few minutes and try again.' }, 429);
    }
    const bad = checkPassword(password);
    if (bad) return json({ error: bad }, 400);
    const exists = await db.prepare('SELECT email FROM users WHERE email = ?').bind(email).first();
    if (exists) return json({ error: 'An account with this email already exists — sign in instead.' }, 409);
    const salt = randomHex(16);
    const hash = await hashPassword(password, salt);
    await db.prepare('INSERT INTO users (email, name, salt, hash, created, love) VALUES (?, ?, ?, ?, ?, NULL)')
      .bind(email, name, salt, hash, Date.now()).run();
    const cookie = await startSession(context, email);
    return json({ email: email, name: name }, 200, { 'set-cookie': cookie });
  } catch (e) {
    return json({ error: 'The account service failed.', detail: String((e && e.message) || e) }, 500);
  }
}
