/* temporary: what bindings the Pages project hands to a Function */
import { json } from './_lib/accounts.js';

export async function onRequestGet(context) {
  const env = (context.env) || {};
  const out = {};
  for (const k of Object.keys(env)) {
    const v = env[k];
    let probe = '';
    try {
      if (v && typeof v.prepare === 'function') {
        const r = await v.prepare('SELECT 1 AS x').first();
        probe = 'query ok ' + JSON.stringify(r);
      } else {
        probe = typeof v;
      }
    } catch (e) {
      probe = 'err: ' + String((e && e.message) || e);
    }
    out[k] = probe;
  }
  return json({ keys: Object.keys(env), shape: out });
}
