// Saves a snapshot of the Forex page data — the 12 pair quotes and their
// candles for every timeframe (15m, 1H, 4H, 1D, 5D, 1M) — so the page still has
// its chart when the live feed cannot be reached. The data comes from this
// site's own /api/forex (the same feed the page uses). Runs from
// .github/workflows/forex.yml every hour and commits forex/snapshot.json.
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

/* every timeframe the page offers — the small hours and the wider ranges — so
   the fallback chart answers for 15m, 1H, 4H, 1D, 5D and 1M */
const RANGES = ['15m', '1h', '4h', '1d', '5d', '1mo'];
const round = (n) => Math.round(n * 1e6) / 1e6;
const charts = {};
RANGES.forEach((r) => { charts[r] = {}; });
for (const r of RANGES) {
  for (const it of items) {
    if (!it || !it.symbol) continue;
    try {
      const d = await getJson(BASE + '/api/forex?symbol=' + encodeURIComponent(it.symbol) + '&range=' + r);
      const pts = d && d.item && Array.isArray(d.item.points)
        ? d.item.points.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0)
          .map((p) => ({ t: p.t, o: round(p.o), h: round(p.h), l: round(p.l), c: round(p.c), v: p.v })) : [];
      if (pts.length) charts[r][it.symbol] = pts;
      await WAIT(120);
    } catch (e) {
      console.error(it.symbol + ' ' + r + ': ' + e.message);
    }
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
const chartCount = RANGES.reduce((n, r) => n + Object.keys(charts[r]).length, 0);
console.log('Saved forex/snapshot.json: ' + out.items.length + ' pairs, ' +
  chartCount + ' charts (' + RANGES.join(', ') + ').');
