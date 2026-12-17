// Saves a snapshot of the Forex page data — the 12 pair quotes and their 1-day
// candles — so the page still has its chart when the live feed cannot be
// reached. The data comes from this site's own /api/forex (the same feed the
// page uses). Runs from .github/workflows/forex.yml every hour and commits
// forex/snapshot.json.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = (process.env.FOREX_BASE || 'https://youtubemedia.com').replace(/\/$/, '');
const UA = 'TubeMediaForexSnapshot/1.0 (+https://youtubemedia.com/forex/)';
const WAIT = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  let lastErr = null;
  /* a push can start this a moment before the new deploy is live: wait and retry */
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (attempt) await WAIT(attempt * 2500);
    try {
      const r = await fetch(url + (url.indexOf('?') > -1 ? '&' : '?') + '_=' + Date.now(), {
        headers: { 'user-agent': UA, accept: 'application/json' }
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      if (data && data.error) throw new Error(String(data.error));
      return data;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('failed');
}

let list = null;
try { list = await getJson(BASE + '/api/forex'); } catch (e) { console.error('Rates: ' + e.message); }
const items = list && Array.isArray(list.items) ? list.items : [];
const updated = list && list.updated ? list.updated : Date.now();

const charts = {};
for (const it of items) {
  if (!it || !it.symbol) continue;
  try {
    const d = await getJson(BASE + '/api/forex?symbol=' + encodeURIComponent(it.symbol) + '&range=1d');
    const pts = d && d.item && Array.isArray(d.item.points)
      ? d.item.points.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0) : [];
    if (pts.length) charts[it.symbol] = pts;
    await WAIT(120);
  } catch (e) {
    console.error(it.symbol + ': ' + e.message);
  }
}

const out = {
  saved: updated,
  source: 'Yahoo Finance',
  items: items.map((it) => Object.assign({}, it, { points: [] })),
  charts: charts
};
if (!out.items.length) {
  console.error('No forex data came back from ' + BASE + ' — snapshot left as it was.');
  process.exit(1);
}
await writeFile(path.join(ROOT, 'forex/snapshot.json'), JSON.stringify(out));
console.log('Saved forex/snapshot.json: ' + out.items.length + ' pairs, ' +
  Object.keys(out.charts).length + ' charts.');
