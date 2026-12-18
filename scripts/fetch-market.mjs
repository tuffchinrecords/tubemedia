// Saves a snapshot of the market page data — the watchlist quotes, the 1-day
// candles for the watchlist and the stock heat map — so the page still has its
// charts when the live feed cannot be reached. The data comes from this site's
// own /api/market (the same feed the page uses). Runs from
// .github/workflows/market.yml every few hours and commits market/snapshot.json.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = (process.env.MARKET_BASE || 'https://youtubemedia.com').replace(/\/$/, '');
const UA = 'TubeMediaMarketSnapshot/1.0 (+https://youtubemedia.com/market/)';
const WAIT = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt) await WAIT(attempt * 1500);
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
try { list = await getJson(BASE + '/api/market'); } catch (e) { console.error('Watchlist: ' + e.message); }
const items = list && Array.isArray(list.items) ? list.items : [];
const updated = list && list.updated ? list.updated : Date.now();

let heat = null;
try { heat = await getJson(BASE + '/api/market?heat=1'); } catch (e) { console.error('Heat map: ' + e.message); }

/* all three ranges, so the fallback chart answers for 1 day, 5 days and 1 month */
const RANGES = ['1d', '5d', '1mo'];
const round = (n) => Math.round(n * 1e6) / 1e6;
const charts = {};
RANGES.forEach((r) => { charts[r] = {}; });
for (const r of RANGES) {
  for (const it of items) {
    if (!it || !it.symbol) continue;
    try {
      const d = await getJson(BASE + '/api/market?symbol=' + encodeURIComponent(it.symbol) + '&range=' + r);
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

/* the biggest companies on the heat map are the ones a tile click opens: keep
   their 1-day candles too, so a heat tile still has a chart when the live feed
   is down */
const listed = new Set(items.map((it) => it.symbol));
const heatStocks = heat && Array.isArray(heat.stocks) ? heat.stocks : [];
const extra = heatStocks.map((st) => st && st.s).filter((s) => s && !listed.has(s)).slice(0, 12);
for (const sym of extra) {
  try {
    const d = await getJson(BASE + '/api/market?symbol=' + encodeURIComponent(sym) + '&range=1d');
    const pts = d && d.item && Array.isArray(d.item.points)
      ? d.item.points.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0)
        .map((p) => ({ t: p.t, o: round(p.o), h: round(p.h), l: round(p.l), c: round(p.c), v: p.v })) : [];
    if (pts.length) charts['1d'][sym] = pts;
    await WAIT(120);
  } catch (e) {
    console.error(sym + ' 1d heat: ' + e.message);
  }
}

const out = {
  saved: updated,
  source: 'Yahoo Finance',
  items: items.map((it) => Object.assign({}, it, { points: [] })),
  charts: charts,
  heat: heat && Array.isArray(heat.stocks)
    ? { count: heat.count || heat.stocks.length, stocks: heat.stocks, sectors: Array.isArray(heat.sectors) ? heat.sectors : [] }
    : { count: 0, stocks: [], sectors: [] }
};
if (!out.items.length && !out.heat.stocks.length) {
  console.error('No market data came back from ' + BASE + ' — snapshot left as it was.');
  process.exit(1);
}
await writeFile(path.join(ROOT, 'market/snapshot.json'), JSON.stringify(out));
const chartCount = RANGES.reduce((n, r) => n + Object.keys(charts[r]).length, 0);
console.log('Saved market/snapshot.json: ' + out.items.length + ' watchlist quotes, ' +
  chartCount + ' charts (' + RANGES.join(', ') + '), ' + out.heat.stocks.length + ' companies in ' +
  out.heat.sectors.length + ' sectors.');
