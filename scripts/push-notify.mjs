/* After a refresh wrote a new story, ask the live site to send a background
   alert to the devices that turned alerts on. The site does the sending (and
   skips when the same alert was already announced), so this script is only
   the nudge. Skips quietly when PUSH_SEND_KEY is not set.

   With --recap it announces the newest weekly chart recap instead of the
   newest wire story: `node scripts/push-notify.mjs --recap` */
import { readdir, readFile } from 'node:fs/promises';

const key = process.env.PUSH_SEND_KEY || '';
const base = (process.env.SITE_URL || 'https://youtubemedia.com').replace(/\/+$/, '');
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

if (!key) {
  console.log('[push] PUSH_SEND_KEY is not set — no background alert sent');
} else {
  try {
    const res = await fetch(base + '/api/push', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-push-key': key },
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    console.log('[push] ' + (recap ? 'recap' : 'story') + ' notify: HTTP ' + res.status + ' ' + text.slice(0, 160));
  } catch (err) {
    console.log('[push] notify failed: ' + err.message);
  }
}
