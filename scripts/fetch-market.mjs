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

const charts = {};
for (const it of items) {
  if (!it || !it.symbol) continue;
  try {
    const d = await getJson(BASE + '/api/market?symbol=' + encodeURIComponent(it.symbol) + '&range=1d');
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
console.log('Saved market/snapshot.json: ' + out.items.length + ' watchlist quotes, ' +
  Object.keys(out.charts).length + ' charts, ' + out.heat.stocks.length + ' companies in ' +
  out.heat.sectors.length + ' sectors.');
