/* Cloudflare Pages Function: /api/forex
   Live foreign-exchange rates for the major pairs, the euro and yen crosses,
   gold and the US dollar index — from Yahoo Finance's public chart endpoint.
   No API key, no account, nothing stored: this site only asks for the pair.
   - GET /api/forex                            → every pair's quote
   - GET /api/forex?symbol=EURUSD&range=1d     → one pair, with candles
     (symbol: EURUSD, EUR/USD or EURUSD=X; DXY; XAUUSD; range: 1d = 5-minute
      candles, 5d = 30-minute candles, 1mo = daily candles)
   - GET /api/forex?symbol=EURUSD&range=1d&watchlist=1 → the chart and every
     quote together, in one round trip */
const PAIRS = [
  ['EURUSD=X', 'EUR/USD', 'euro / US dollar', 'major'],
  ['GBPUSD=X', 'GBP/USD', 'pound / US dollar', 'major'],
  ['USDJPY=X', 'USD/JPY', 'US dollar / yen', 'major'],
  ['AUDUSD=X', 'AUD/USD', 'aussie / US dollar', 'major'],
  ['USDCAD=X', 'USD/CAD', 'US dollar / Canadian dollar', 'major'],
  ['USDCHF=X', 'USD/CHF', 'US dollar / Swiss franc', 'major'],
  ['NZDUSD=X', 'NZD/USD', 'kiwi / US dollar', 'major'],
  ['EURGBP=X', 'EUR/GBP', 'euro / pound', 'cross'],
  ['EURJPY=X', 'EUR/JPY', 'euro / yen', 'cross'],
  ['GBPJPY=X', 'GBP/JPY', 'pound / yen', 'cross'],
  ['XAUUSD=X', 'XAU/USD', 'gold · COMEX futures', 'metal'],
  ['DX-Y.NYB', 'DXY', 'US dollar index', 'index']
];
/* Yahoo lists gold as the COMEX gold future, not spot: XAUUSD=X has no chart,
   so the gold row falls back to GC=F and says so in its label */
const ALT = { 'XAUUSD=X': 'GC=F' };
const RANGES = { '1d': '5m', '5d': '30m', '1mo': '1d' };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const YAHOO_HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

const json = (body, status, maxAge) => new Response(JSON.stringify(body), {
  status: status || 200,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': maxAge ? 'public, max-age=' + maxAge : 'no-store',
    'x-content-type-options': 'nosniff'
  }
});

const num = (v) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/* how many decimals a rate is quoted in: EUR/USD 4, USD/JPY and DXY 3, gold 1-2 */
const decimals = (n) => {
  if (!Number.isFinite(n)) return 2;
  for (let d = 0; d <= 5; d += 1) {
    const scaled = n * Math.pow(10, d);
    if (Math.abs(scaled - Math.round(scaled)) < 1e-6) return d;
  }
  return 5;
};

/* short-lived memory inside this worker: a 60-second refresh, or a second
   visitor, then costs one Yahoo call instead of a dozen — faster, and far less
   likely to be throttled by Yahoo. A fresh answer is used at once; if Yahoo
   cannot be reached, the last good answer is served for up to 15 minutes and
   marked stale, instead of failing the page. */
const MEMO = new Map();
const memo = (key, freshTtl, staleTtl) => {
  const hit = MEMO.get(key);
  if (!hit) return null;
  const age = Date.now() - hit.at;
  if (age <= freshTtl * 1000) return { val: hit.val, fresh: true, at: hit.at };
  if (age <= staleTtl * 1000) return { val: hit.val, fresh: false, at: hit.at };
  MEMO.delete(key);
  return null;
};
const keep = (key, val) => {
  if (MEMO.size >= 80) MEMO.clear();
  const now = Date.now();
  MEMO.set(key, { at: now, val: val });
  return { val: val, fresh: true, at: now };
};
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/* the row a symbol stands for: EURUSD, EUR/USD and EURUSD=X all mean EURUSD=X */
function resolve(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  if (PAIRS.some((p) => p[0] === s)) return s;
  if (s === 'DXY' || s === 'DX-Y.NYB') return 'DX-Y.NYB';
  if (s === 'GOLD' || s === 'XAUUSD') return 'XAUUSD=X';
  if (/^[A-Z]{6}=X$/.test(s)) return s;
  if (/^[A-Z]{6}$/.test(s)) return s + '=X';
  return '';
}

function parse(symbol, result, withPoints) {
  const row = PAIRS.find((p) => p[0] === symbol) || [symbol, symbol, symbol, 'pair'];
  const meta = result.meta || {};
  const quote = result.indicators && result.indicators.quote && result.indicators.quote[0] ? result.indicators.quote[0] : {};
  const ts = Array.isArray(result.timestamp) ? result.timestamp : [];
  const close = Array.isArray(quote.close) ? quote.close : [];
  const high = Array.isArray(quote.high) ? quote.high : [];
  const low = Array.isArray(quote.low) ? quote.low : [];
  const open = Array.isArray(quote.open) ? quote.open : [];
  const vol = Array.isArray(quote.volume) ? quote.volume : [];
  const points = [];
  if (withPoints) {
    for (let i = 0; i < ts.length; i += 1) {
      const c = num(close[i]);
      if (c == null || c <= 0) continue;
      points.push({
        t: Number(ts[i]) * 1000,
        o: num(open[i]) == null ? c : num(open[i]),
        h: num(high[i]) == null ? c : num(high[i]),
        l: num(low[i]) == null ? c : num(low[i]),
        c: c,
        v: num(vol[i]) || 0
      });
    }
  }
  const last = points.length ? points[points.length - 1].c : num(close[close.length - 1]);
  const price = num(meta.regularMarketPrice) != null ? num(meta.regularMarketPrice) : last;
  const prev = num(meta.chartPreviousClose) != null ? num(meta.chartPreviousClose) : num(meta.previousClose);
  const change = price != null && prev ? price - prev : 0;
  const digits = Math.max(2, Math.min(5, decimals(price != null ? price : prev)));
  const unit = Math.pow(10, digits);
  const rd = (n) => (n == null ? null : Math.round(n * unit) / unit);
  return {
    symbol: row[0],
    name: row[1],
    label: row[2],
    group: row[3],
    currency: String(meta.currency || 'USD'),
    exchange: String(meta.fullExchangeName || meta.exchangeName || ''),
    digits: digits,
    price: rd(price),
    prev: rd(prev),
    change: rd(change),
    changePct: prev ? Math.round(change / prev * 10000) / 100 : 0,
    time: meta.regularMarketTime ? Number(meta.regularMarketTime) * 1000 : Date.now(),
    dayHigh: num(meta.regularMarketDayHigh),
    dayLow: num(meta.regularMarketDayLow),
    w52High: num(meta.fiftyTwoWeekHigh),
    w52Low: num(meta.fiftyTwoWeekLow),
    points: points
  };
}

async function yahooChart(code, range, interval) {
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt) await delay(300);
    const host = YAHOO_HOSTS[attempt % YAHOO_HOSTS.length];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const res = await fetch('https://' + host + '/v8/finance/chart/' + encodeURIComponent(code) +
        '?range=' + encodeURIComponent(range) + '&interval=' + interval + '&includePrePost=false', {
        signal: ctrl.signal,
        headers: { 'user-agent': UA, accept: 'application/json' }
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const result = data && data.chart && Array.isArray(data.chart.result) ? data.chart.result[0] : null;
      if (result && result.meta) return result;
      throw new Error('no data');
    } catch (e) {
      lastErr = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('failed');
}

async function chart(symbol, range, withPoints) {
  const key = 'f|' + symbol + '|' + range + '|' + (withPoints ? '1' : '0');
  const hit = memo(key, 25, 900);
  if (hit && hit.fresh) return hit;
  const interval = RANGES[range] || RANGES['1d'];
  const codes = [symbol].concat(ALT[symbol] ? [ALT[symbol]] : []);
  let lastErr = null;
  for (const code of codes) {
    try {
      const result = await yahooChart(code, range, interval);
      const item = parse(symbol, result, withPoints);
      if (item) return keep(key, item);
    } catch (e) {
      lastErr = e;
    }
  }
  if (hit) return hit;
  throw lastErr || new Error('failed');
}

/* the 12 quotes, all at once: a throttle on one pair does not sink the rest */
async function watchlist() {
  const hit = memo('list', 20, 900);
  if (hit && hit.fresh) return hit;
  let fresh = true;
  const part = await Promise.all(PAIRS.map(async (row) => {
    try {
      const r = await chart(row[0], '1d', false);
      if (!r.fresh) fresh = false;
      return r.val;
    } catch (e) {
      fresh = false;
      return null;
    }
  }));
  const out = part.filter((it) => it);
  if (!out.length) return hit || null;
  return fresh ? keep('list', out) : { val: out, fresh: false, at: hit ? hit.at : Date.now() };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const wanted = resolve(url.searchParams.get('symbol'));
  const rawRange = String(url.searchParams.get('range') || '1d');
  const range = RANGES[rawRange] ? rawRange : '1d';

  if (url.searchParams.get('symbol') && !wanted) {
    return json({ error: 'That is not a currency pair. Try EURUSD, GBPUSD, USDJPY, AUDUSD, USDCAD, USDCHF, NZDUSD, EURGBP, EURJPY, GBPJPY, XAUUSD or DXY — or any pair like USDSEK.' }, 400);
  }

  if (wanted) {
    /* the page asks for the chart and every quote together: one round trip,
       and one of them failing still hands back the other */
    const withList = url.searchParams.get('watchlist') === '1';
    const [chartRes, listRes] = await Promise.all([
      chart(wanted, range, true).then((r) => r, () => null),
      withList ? watchlist().then((r) => r, () => null) : Promise.resolve(null)
    ]);
    const item = chartRes ? chartRes.val : null;
    const listed = listRes && listRes.val && listRes.val.length ? listRes.val : null;
    if (!item && !listed) {
      return json({ error: 'The forex feed did not answer just now. Try again in a minute.' }, 502);
    }
    const fresh = (!chartRes || chartRes.fresh) && (!listRes || listRes.fresh);
    const body = { updated: Date.now(), source: 'Yahoo Finance', range: range };
    if (!fresh) {
      body.stale = true;
      body.updated = Math.min(chartRes ? chartRes.at : Date.now(), listRes ? listRes.at : Date.now());
    }
    if (item) body.item = item;
    else body.chartError = 'The chart did not answer just now. Tap Refresh to try again.';
    if (listed) { body.items = listed; body.partial = listed.length < PAIRS.length; }
    return json(body, 200, fresh ? 25 : 5);
  }

  const listed = await watchlist();
  const items = listed && listed.val ? listed.val : [];
  if (items.length) {
    const body = { updated: listed.fresh ? Date.now() : listed.at, source: 'Yahoo Finance', range: '1d', partial: items.length < PAIRS.length, items: items };
    if (!listed.fresh) body.stale = true;
    return json(body, 200, listed.fresh ? 30 : 5);
  }
  return json({ error: 'The forex feed did not answer just now. Try again in a minute.' }, 502);
}
