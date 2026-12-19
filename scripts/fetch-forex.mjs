// Saves a snapshot of the Forex page data — the 12 pair quotes and their
// candles for every timeframe (1m, 5m, 15m, 1H, 4H, 1D, 5D, 1M, 3M, 6M, 1Y) — so the
// page still has its chart when the live feed cannot be reached. The data comes
// from this site's own /api/forex (the same feed the page uses). Runs from
// .github/workflows/forex.yml every hour and commits forex/snapshot.json.
// A chart that fails this run keeps the one saved last time, so a bad hour
// never leaves a range without its fallback chart.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = (process.env.FOREX_BASE || 'https://youtubemedia.com').replace(/\/$/, '');
const UA = 'TubeMediaForexSnapshot/1.0 (+https://youtubemedia.com/forex/)';
const WAIT = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, attempts) {
  let lastErr = null;
  const tries = attempts || 2;
  /* a push can start this a moment before the new deploy is live: wait and retry */
  for (let attempt = 0; attempt < tries; attempt += 1) {
    if (attempt) await WAIT(attempt * 1500);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const r = await fetch(url + (url.indexOf('?') > -1 ? '&' : '?') + '_=' + Date.now(), {
        headers: { 'user-agent': UA, accept: 'application/json' },
        signal: ctrl.signal
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      if (data && data.error) throw new Error(String(data.error));
      return data;
    } catch (e) {
      lastErr = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('failed');
}

/* the snapshot already on disk: its charts are kept when this run cannot fetch one */
let prev = null;
try { prev = JSON.parse(await readFile(path.join(ROOT, 'forex/snapshot.json'), 'utf8')); } catch (e) { prev = null; }
const oldCharts = prev && prev.charts ? prev.charts : {};

let list = null;
try { list = await getJson(BASE + '/api/forex', 5); } catch (e) { console.error('Rates: ' + e.message); }
const liveItems = list && Array.isArray(list.items) ? list.items : [];
const oldItems = prev && Array.isArray(prev.items) ? prev.items : [];
const items = liveItems.length ? liveItems : oldItems;
const updated = liveItems.length && list.updated ? list.updated : (prev && prev.saved ? prev.saved : Date.now());

if (!items.length) {
  console.error('No forex data came back from ' + BASE + ' and there is no saved snapshot — left as it was.');
  process.exit(1);
}

/* every timeframe the page offers — the lowest minutes through the wider ranges —
   so the fallback chart answers for 1m, 5m, 15m, 1H, 4H, 1D, 5D, 1M, 3M, 6M and 1Y */
const RANGES = ['1m', '5m', '15m', '1h', '4h', '1d', '5d', '1mo', '3mo', '6mo', '1y'];
/* the snapshot is the fallback chart, not the whole archive: its last 340 bars
   cover every view the page opens on (and more), where a five-day 5-minute
   window of 1,130 bars made the file 4 MB to download and commit every hour */
const TRIM = 340;
const round = (n) => Math.round(n * 1e5) / 1e5;
const trim = (pts) => (pts.length > TRIM ? pts.slice(pts.length - TRIM) : pts);
const charts = {};
RANGES.forEach((r) => { charts[r] = {}; });
let kept = 0;
let missed = 0;
for (const r of RANGES) {
  for (const it of items) {
    if (!it || !it.symbol) continue;
    const was = oldCharts[r] && Array.isArray(oldCharts[r][it.symbol]) ? oldCharts[r][it.symbol] : null;
    try {
      const d = await getJson(BASE + '/api/forex?symbol=' + encodeURIComponent(it.symbol) + '&range=' + r);
      const pts = d && d.item && Array.isArray(d.item.points)
        ? d.item.points.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0)
          .map((p) => ({ t: p.t, o: round(p.o), h: round(p.h), l: round(p.l), c: round(p.c), v: Math.round(p.v || 0) })) : [];
      if (pts.length) charts[r][it.symbol] = trim(pts);
      else if (was) { charts[r][it.symbol] = trim(was); kept += 1; }
      else missed += 1;
      await WAIT(200);
    } catch (e) {
      console.error(it.symbol + ' ' + r + ': ' + e.message);
      if (was) { charts[r][it.symbol] = trim(was); kept += 1; }
      else missed += 1;
      await WAIT(200);
    }
  }
}

const out = {
  saved: updated,
  source: 'Yahoo Finance',
  items: items.map((it) => Object.assign({}, it, { points: [] })),
  charts: charts
};
await writeFile(path.join(ROOT, 'forex/snapshot.json'), JSON.stringify(out));
const chartCount = RANGES.reduce((n, r) => n + Object.keys(charts[r]).length, 0);
console.log('Saved forex/snapshot.json: ' + out.items.length + ' pairs, ' +
  chartCount + ' charts (' + RANGES.join(', ') + ')' +
  (kept ? ', ' + kept + ' kept from the last snapshot' : '') +
  (missed ? ', ' + missed + ' missing' : '') + '.');
