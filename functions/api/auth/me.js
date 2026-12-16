/* GET /api/auth/me — who is signed in (401 when nobody is) */
import { json, dbOf, notReady, currentUser } from '../_lib/accounts.js';

export async function onRequestGet(context) {
  if (!dbOf(context)) return notReady();
  try {
    const u = await currentUser(context);
    if (!u) return json({ error: 'Not signed in.' }, 401);
    return json({ email: u.email, name: u.name });
  } catch (e) {
    return json({ error: 'The account service failed.' }, 500);
  }
}
