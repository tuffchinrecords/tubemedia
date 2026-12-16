/* GET and POST /api/love/state — the signed-in user's Tube Media Love data */
import { json, dbOf, notReady, currentUser, readBody, cleanLoveState } from '../_lib/accounts.js';

export async function onRequestGet(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  try {
    const who = await currentUser(context);
    if (!who) return json({ error: 'Sign in to load your Love data.' }, 401);
    const row = await db.prepare('SELECT love FROM users WHERE email = ?').bind(who.email).first();
    let state = null;
    if (row && row.love) {
      try { state = JSON.parse(row.love); } catch (e) { state = null; }
    }
    return json({ state: state });
  } catch (e) {
    return json({ error: 'The account service failed.' }, 500);
  }
}

export async function onRequestPost(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  try {
    const who = await currentUser(context);
    if (!who) return json({ error: 'Sign in to save your Love data.' }, 401);
    const body = await readBody(context.request);
    if (!body) return json({ error: 'Send a JSON body.' }, 400);
    const state = cleanLoveState(body.state);
    const text = JSON.stringify(state);
    if (text.length > 60000) return json({ error: 'That is too much data to save.' }, 413);
    await db.prepare('UPDATE users SET love = ? WHERE email = ?').bind(text, who.email).run();
    return json({ ok: true, saved: Date.now() });
  } catch (e) {
    return json({ error: 'The account service failed.' }, 500);
  }
}
