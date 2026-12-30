/* After a refresh wrote a new story, ask the live site to send a background
   alert to the devices that turned alerts on. The site does the sending (and
   skips when the same alert was already announced), so this script is only
   the nudge. Inside GitHub Actions it proves who it is with the job's ID token
   (no secret needed); PUSH_SEND_KEY is still accepted when one is set.

   With --recap it announces the newest weekly chart recap instead of the
   newest wire story: `node scripts/push-notify.mjs --recap` */
import { readdir, readFile } from 'node:fs/promises';

const key = process.env.PUSH_SEND_KEY || '';
const idUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL || '';
const idToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN || '';
/* the site sits behind a bot check that holds up a script posting from a
   datacenter address, so the call is tried on the custom domain and then on
   the Pages address, which is the same deployment without that check */
const bases = [
  (process.env.SITE_URL || 'https://youtubemedia.com').replace(/\/+$/, ''),
  'https://tubemedia.pages.dev'
];
const recap = process.argv.includes('--recap');

let payload = { notify: true };

if (recap) {
  const dir = new URL('../dancehall/posts/', import.meta.url);
  let names = [];
  try { names = (await readdir(dir)).filter((n) => /^artist-100-recap-.*\.html$/.test(n)).sort(); } catch (err) { names = []; }
  if (!names.length) {
    console.log('[push] no chart recap page to announce');
    process.exit(0);
  }
  const file = names[names.length - 1];
  let title = 'Artist 100 recap';
  try {
    const html = await readFile(new URL(file, dir), 'utf8');
    const head = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '';
    const text = head.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (text) title = text;
  } catch (err) { /* keep the plain title */ }
  payload = {
    notify: true,
    title,
    body: 'Who leads the dancehall chart this week, who moved and where the streaming numbers went.',
    url: '/dancehall/posts/' + file
  };
}

/* the job's GitHub ID token, asked for with the audience the site expects */
const actionToken = async () => {
  const u = new URL(idUrl);
  u.searchParams.set('audience', 'tubemedia-push');
  const res = await fetch(u, { headers: { authorization: 'Bearer ' + idToken, accept: 'application/json' } });
  if (!res.ok) throw new Error('ID token HTTP ' + res.status);
  const data = await res.json();
  if (!data || !data.value) throw new Error('no ID token in the answer');
  return data.value;
};

if (!key && !(idUrl && idToken)) {
  console.log('[push] no send key and no Actions ID token — no background alert sent');
} else {
  try {
    /* the same browser-like agent the site's bot check expects from a script */
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json',
      'accept-language': 'en-us,en;q=0.8',
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
    };
    if (key) headers['x-push-key'] = key;
    else headers.authorization = 'Bearer ' + await actionToken();
    let sent = false;
    for (const base of bases) {
      const res = await fetch(base + '/api/push', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });
      const text = await res.text();
      console.log('[push] ' + (recap ? 'recap' : 'story') + ' notify to ' + base + ': HTTP ' + res.status + ' ' + text.slice(0, 120));
      if (res.ok) { sent = true; break; }
    }
    if (!sent) console.log('[push] no alert was sent');
  } catch (err) {
    console.log('[push] notify failed: ' + err.message);
  }
}
