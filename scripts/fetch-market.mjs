// Saves a snapshot of the market page data — the watchlist quotes, the 1-day
// candles for the watchlist and the stock heat map — so the page still has its
// charts when the live feed cannot be reached. Runs from
// .github/workflows/market.yml every few hours and commits market/snapshot.json.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
const SYMBOLS = [
  ['^GSPC', 'S&P 500', 'index'],
  ['^IXIC', 'Nasdaq Composite', 'index'],
  ['^DJI', 'Dow Jones', 'index'],
  ['GOOGL', 'Alphabet · YouTube', 'creator'],
  ['META', 'Meta · Instagram', 'creator'],
  ['SNAP', 'Snap · Snapchat', 'creator'],
  ['PINS', 'Pinterest', 'creator'],
  ['RDDT', 'Reddit', 'creator'],
  ['RUM', 'Rumble', 'creator'],
  ['NFLX', 'Netflix', 'stream'],
  ['SPOT', 'Spotify', 'stream']
];
const HEAT = [['most_actives', 100], ['undervalued_large_caps', 100], ['day_gainers', 40], ['day_losers', 40]];
const HEAT_MIN_CAP = 5000000000;

async function get(pathname) {
  for (let i = 0; i < 4; i += 1) {
    const host = HOSTS[i % HOSTS.length];
    try {
      const r = await fetch('https://' + host + pathname, { headers: { 'user-agent': UA, accept: 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { /* try the next host */ }
  }
  return null;
}

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function quoteOf(row, data) {
  const result = data && data.chart && Array.isArray(data.chart.result) ? data.chart.result[0] : null;
  if (!result || !result.meta) return null;
  const meta = result.meta;
  const q = result.indicators && result.indicators.quote && result.indicators.quote[0] ? result.indicators.quote[0] : {};
  const ts = Array.isArray(result.timestamp) ? result.timestamp : [];
  const close = Array.isArray(q.close) ? q.close : [];
  const high = Array.isArray(q.high) ? q.high : [];
  const low = Array.isArray(q.low) ? q.low : [];
  const open = Array.isArray(q.open) ? q.open : [];
  const vol = Array.isArray(q.volume) ? q.volume : [];
  const points = [];
  for (let i = 0; i < ts.length; i += 1) {
    const c = Number(close[i]);
    if (!Number.isFinite(c)) continue;
    points.push({
      t: Number(ts[i]) * 1000,
      o: num(open[i]) == null ? c : num(open[i]),
      h: num(high[i]) == null ? c : num(high[i]),
      l: num(low[i]) == null ? c : num(low[i]),
      c: c,
      v: num(vol[i]) || 0
    });
  }
  const last = points.length ? points[points.length - 1].c : num(close[close.length - 1]);
  const price = num(meta.regularMarketPrice) != null ? num(meta.regularMarketPrice) : last;
  const prev = num(meta.chartPreviousClose) != null ? num(meta.chartPreviousClose) : num(meta.previousClose);
  const change = price != null && prev ? price - prev : 0;
  const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);
  const item = {
    symbol: row[0],
    name: row[1],
    group: row[2],
    label: String(meta.longName || meta.shortName || row[1]),
    currency: String(meta.currency || 'USD'),
    exchange: String(meta.fullExchangeName || meta.exchangeName || ''),
    price: r2(price),
    prev: r2(prev),
    change: r2(change),
    changePct: prev ? Math.round(change / prev * 10000) / 100 : 0,
    time: meta.regularMarketTime ? Number(meta.regularMarketTime) * 1000 : Date.now(),
    dayHigh: num(meta.regularMarketDayHigh),
    dayLow: num(meta.regularMarketDayLow),
    w52High: num(meta.fiftyTwoWeekHigh),
    w52Low: num(meta.fiftyTwoWeekLow),
    volume: num(meta.regularMarketVolume),
    points: []
  };
  return { item: item, points: points };
}

async function screener(id, count) {
  const data = await get('/v1/finance/screener/predefined/saved?scrIds=' + encodeURIComponent(id) +
    '&count=' + count + '&fields=symbol,shortName,sector,industry,marketCap,regularMarketPrice,regularMarketChangePercent');
  const first = data && data.finance && Array.isArray(data.finance.result) && data.finance.result[0] ? data.finance.result[0] : null;
  const list = first && Array.isArray(first.quotes) ? first.quotes : [];
  return list.map((q) => ({
    symbol: String(q.symbol || '').trim(),
    name: String(q.shortName || q.longName || q.symbol || '').trim(),
    sector: String(q.sector || '').trim(),
    cap: Number(q.marketCap),
    price: Number(q.regularMarketPrice),
    pct: Number(q.regularMarketChangePercent)
  }));
}

const items = [];
const charts = {};
for (const row of SYMBOLS) {
  const data = await get('/v8/finance/chart/' + encodeURIComponent(row[0]) + '?range=1d&interval=5m&includePrePost=false');
  const parsed = quoteOf(row, data);
  if (!parsed) continue;
  items.push(parsed.item);
  charts[row[0]] = parsed.points;
}

const rows = [];
for (const pair of HEAT) {
  try { (await screener(pair[0], pair[1])).forEach((r) => rows.push(r)); } catch (e) { /* skip this list */ }
}
const map = new Map();
rows.forEach((r) => {
  if (!r.symbol || !r.sector || !(r.cap >= HEAT_MIN_CAP) || !Number.isFinite(r.pct) || !Number.isFinite(r.price)) return;
  if (map.has(r.symbol)) return;
  map.set(r.symbol, r);
});
const stocks = Array.from(map.values()).map((r) => ({
  s: r.symbol, n: r.name.slice(0, 60), sec: r.sector, ind: '',
  cap: Math.round(r.cap), p: Math.round(r.price * 100) / 100, c: Math.round(r.pct * 100) / 100
})).sort((a, b) => b.cap - a.cap);
const by = new Map();
stocks.forEach((x) => {
  let g = by.get(x.sec);
  if (!g) { g = { name: x.sec, cap: 0, wsum: 0, count: 0 }; by.set(x.sec, g); }
  g.cap += x.cap;
  g.wsum += x.cap * x.c;
  g.count += 1;
});
const sectors = Array.from(by.values()).map((g) => ({
  name: g.name, cap: g.cap, count: g.count, pct: g.cap ? Math.round(g.wsum / g.cap * 100) / 100 : 0
})).sort((a, b) => b.pct - a.pct);

const out = {
  saved: Date.now(),
  source: 'Yahoo Finance',
  items: items,
  charts: charts,
  heat: { count: stocks.length, stocks: stocks, sectors: sectors }
};
if (!items.length && !stocks.length) {
  console.error('No market data answered — snapshot left as it was.');
  process.exit(1);
}
await writeFile(path.join(ROOT, 'market/snapshot.json'), JSON.stringify(out));
console.log('Saved market/snapshot.json: ' + items.length + ' watchlist quotes, ' + Object.keys(charts).length + ' charts, ' + stocks.length + ' companies in ' + sectors.length + ' sectors.');
