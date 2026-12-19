/* GET /api/love/people — the other Love accounts with a profile, and how you
   stand with each: liked, liked you back, matched, unread messages */
import { json, dbOf, notReady, currentUser, cleanEmail } from '../_lib/accounts.js';
import { ensure, peopleOf } from '../_lib/love.js';

export async function onRequestGet(context) {
  const db = dbOf(context);
  if (!db) return notReady();
  try {
    await ensure(db);
    const who = await currentUser(context);
    if (!who) return json({ error: 'Sign in to see people.' }, 401);
    const out = await peopleOf(db, cleanEmail(who.email));
    return json({ people: out.people });
  } catch (e) {
    return json({ error: 'The Love service failed.', detail: String((e && e.message) || e) }, 500);
  }
}
