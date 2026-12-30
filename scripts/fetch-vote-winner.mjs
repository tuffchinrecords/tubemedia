/* Reads the live reader poll and writes dancehall/vote-winner.json: who leads
   this week's favourite-artist vote, once enough votes are in to call it.

   Runs in the chart workflow (artists.yml) before the artist pages are built,
   so the winner's page and the artists hub can carry the result. It never
   invents a winner: below the threshold, or if the poll cannot be read, the
   file says there is none this week. */
import { readFile, writeFile } from 'node:fs/promises';

/* the site sits behind a bot check that holds up a script calling from a
   datacenter address, so the poll is read on the custom domain first and then
   on the Pages address, which is the same deployment without that check */
const BASES = [
  (process.env.SITE_URL || 'https://youtubemedia.com').replace(/\/+$/, ''),
  'https://tubemedia.pages.dev'
];
const ROOT = new URL('../', import.meta.url);
const MIN_VOTES = 3;

const out = new URL('dancehall/vote-winner.json', ROOT);
let old = '';
try { old = await readFile(out, 'utf8'); } catch (err) { old = ''; }

let data = null;
for (const base of BASES) {
  try {
    /* a browser-like user agent: the bot check answers a bare node fetch with
       its challenge page instead of the tally */
    const res = await fetch(base + '/api/vote', {
      headers: {
        accept: 'application/json',
        'accept-language': 'en-us,en;q=0.8',
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
      }
    });
    const type = res.headers.get('content-type') || '';
    if (res.ok && /json/i.test(type)) {
      data = await res.json();
      if (data && data.ok) break;
    } else {
      console.log('[vote-winner] ' + base + ' answered HTTP ' + res.status + ' (' + type + ')');
    }
  } catch (err) {
    console.log('[vote-winner] ' + base + ' could not be reached: ' + err.message);
  }
}

if (!data || !data.ok) {
  console.log('[vote-winner] the poll could not be read — no winner written');
  process.exit(0);
}

const week = String(data.week || '');
const top = Array.isArray(data.top) && data.top.length ? data.top[0] : null;
const total = Number(data.total) || 0;
let next;
if (top && Number(top.n) >= MIN_VOTES) {
  next = { week, slug: String(top.slug), name: String(top.name || top.slug), n: Number(top.n), total, min: MIN_VOTES, at: new Date().toISOString() };
  console.log('[vote-winner] week of ' + week + ': ' + next.name + ' leads with ' + next.n + ' of ' + total + ' votes');
} else {
  next = { week, none: true, total, min: MIN_VOTES, at: new Date().toISOString() };
  console.log('[vote-winner] week of ' + week + ': no winner yet (' + total + ' vote' + (total === 1 ? '' : 's') + ', ' + MIN_VOTES + ' needed)');
}

const text = JSON.stringify(next, null, 1) + '\n';
if (text !== old) await writeFile(out, text, 'utf8');
