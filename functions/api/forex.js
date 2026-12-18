/* Cloudflare Pages Function: /api/forex
   Live foreign-exchange rates for the major pairs, the euro and yen crosses,
   gold and the US dollar index — from Yahoo Finance's public chart endpoint.
   No API key, no account, nothing stored: this site only asks for the pair.
   - GET /api/forex                            → every pair's quote
   - GET /api/forex?symbol=EURUSD&range=1d     → one pair, with candles
     (symbol: EURUSD, EUR/USD or EURUSD=X; DXY; XAUUSD; range: 1m = 1-minute
      candles from the latest session, 5m = 5-minute candles over 5 days,
      15m, 1h, 4h, 1d = 5-minute candles, 5d = 30-minute candles, 1mo/3mo/6mo/1y
      = daily candles)
   - GET /api/forex?symbol=EURUSD&range=1d&watchlist=1 → the chart and every
     quote together, in one round trip */
const PAIRS = [
  ['XAUUSD=X', 'XAU/USD', 'gold · COMEX futures', 'metal'],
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
  ['DX-Y.NYB', 'DXY', 'US dollar index', 'index']
];
/* Yahoo lists gold as the COMEX gold future, not spot: XAUUSD=X has no chart,
   so the gold row falls back to GC=F and says so in its label */
const ALT = { 'XAUUSD=X': 'GC=F' };
/* small hours and the wider ranges: each key is the range the page asks for,
   with the Yahoo range, its interval and, for 4h, the aggregation step.
   The 24-hour ranges fall back to a five-day window at the same interval,
   because Yahoo's 1-day window sometimes answers with no candles at all */
const RANGES = {
  '1m': { y: '1d', i: '1m', fallback: { y: '5d', i: '1m', keepH: 24 } },
  '5m': { y: '5d', i: '5m' },
  '15m': { y: '5d', i: '15m' },
  '1h': { y: '5d', i: '60m' },
  '4h': { y: '1mo', i: '60m', agg: 4 },
  '1d': { y: '1d', i: '5m', fallback: { y: '5d', i: '5m', keepH: 24 } },
  '5d': { y: '5d', i: '30m' },
  '1mo': { y: '1mo', i: '1d' },
  '3mo': { y: '3mo', i: '1d' },
  '6mo': { y: '6mo', i: '1d' },
  '1y': { y: '1y', i: '1d' }
};
/* the 1-day chart: a 24-hour window of 5-minute candles. Yahoo's own one-day
   window is the calendar day in New York, which for gold and the other futures
   opens at midnight and misses the evening session — the move the header
   reports, and the close it is measured from */
const DAY_CHART = { y: '5d', i: '5m', keepH: 24, fallback: { y: '1d', i: '5m' } };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const YAHOO_HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

const json = (body, status, maxAge) => new Response(JSON.stringify(body), {
  status: status || 200,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': maxAge ? 'public, max-age=' + maxAge : 'no-store',
    'x-content-type-options': 'nosniff',
    /* the feed is public: the preview copy of the page (another host) may ask for it too */
    'access-control-allow-origin': '*'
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

/* two visitors (or the page's own retry) asking for the same thing at the same
   moment share one trip to Yahoo instead of each sending its own burst */
const INFLIGHT = new Map();
const once = (key, fn) => {
  const running = INFLIGHT.get(key);
  if (running) return running;
  const run = Promise.resolve().then(fn).finally(() => { INFLIGHT.delete(key); });
  INFLIGHT.set(key, run);
  return run;
};

/* the last good answer is kept at the edge for a day: when Yahoo will not
   answer, the page gets that — with its own time on it — instead of the saved
   snapshot, which only the hourly Action refreshes */
const LAST = (key) => 'https://forex-last.tubemedia.internal/' + encodeURIComponent(key);
async function lastGood(key) {
  try {
    const hit = await caches.default.match(LAST(key));
    if (!hit) return null;
    return await hit.json();
  } catch (e) { return null; }
}
async function keepGood(key, body) {
  try {
    await caches.default.put(LAST(key), new Response(JSON.stringify(body), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'max-age=86400' }
    }));
  } catch (e) { /* not stored: the saved snapshot is still there */ }
}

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

/* Yahoo has no 4-hour interval: hourly candles are grouped into 4-hour bars */
function aggregate(points, hours) {
  if (!hours || points.length < 2) return points;
  const size = hours * 3600000;
  const out = [];
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    const b = Math.floor(p.t / size) * size;
    const last = out.length ? out[out.length - 1] : null;
    if (last && last.t === b) {
      if (p.h > last.h) last.h = p.h;
      if (p.l < last.l) last.l = p.l;
      last.c = p.c;
      last.v += p.v;
    } else {
      out.push({ t: b, o: p.o, h: p.h, l: p.l, c: p.c, v: p.v });
    }
  }
  return out;
}

function parse(symbol, result, withPoints, aggHours) {
  const row = PAIRS.find((p) => p[0] === symbol) || [symbol, symbol, symbol, 'pair'];
  const meta = result.meta || {};
  const quote = result.indicators && result.indicators.quote && result.indicators.quote[0] ? result.indicators.quote[0] : {};
  const ts = Array.isArray(result.timestamp) ? result.timestamp : [];
  const close = Array.isArray(quote.close) ? quote.close : [];
  const high = Array.isArray(quote.high) ? quote.high : [];
  const low = Array.isArray(quote.low) ? quote.low : [];
  const open = Array.isArray(quote.open) ? quote.open : [];
  const vol = Array.isArray(quote.volume) ? quote.volume : [];
  const built = [];
  if (withPoints) {
    for (let i = 0; i < ts.length; i += 1) {
      const c = num(close[i]);
      if (c == null || c <= 0) continue;
      built.push({
        t: Number(ts[i]) * 1000,
        o: num(open[i]) == null ? c : num(open[i]),
        h: num(high[i]) == null ? c : num(high[i]),
        l: num(low[i]) == null ? c : num(low[i]),
        c: c,
        v: num(vol[i]) || 0
      });
    }
  }
  const points = withPoints ? aggregate(built, aggHours) : built;
  const last = points.length ? points[points.length - 1].c : num(close[close.length - 1]);
  const price = num(meta.regularMarketPrice) != null ? num(meta.regularMarketPrice) : last;
  /* the previous session's close, not the close before the range's window:
     Yahoo's chartPreviousClose moves with every range, so today's change
     changed with the timeframe. The longer ranges carry no previous close in
     the meta, so on a daily chart it is the close of the day before the last
     candle. */
  let prev = num(meta.regularMarketPreviousClose) != null ? num(meta.regularMarketPreviousClose)
    : num(meta.previousClose) != null ? num(meta.previousClose) : null;
  const prevFromDay = prev != null;
  if (prev == null) {
    const m = points.length;
    if (m >= 2 && points[m - 1].t - points[m - 2].t >= 20 * 3600000) prev = points[m - 2].c;
  }
  if (prev == null) prev = num(meta.chartPreviousClose);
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
    /* does this close come from the session before, or from the range's window? */
    prevSrc: prevFromDay ? 'day' : 'range',
    points: points
  };
}

/* One Yahoo chart call. Every try stops at the deadline, so a slow Yahoo (or a
   429) cannot push the whole answer past the page's own wait and make the page
   give up on a feed that would have answered a moment later. */
async function yahooChart(code, range, interval, deadline) {
  let lastErr = null;
  const end = deadline || (Date.now() + 7500);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt) {
      if (Date.now() > end - 400) break;
      await delay(300);
    }
    const host = YAHOO_HOSTS[attempt % YAHOO_HOSTS.length];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.max(500, Math.min(3500, end - Date.now())));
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

/* the last keepH hours of a series (used when a 1-day window is empty) */
function lastHours(points, keepH) {
  if (!Array.isArray(points) || !points.length) return [];
  const lastT = points[points.length - 1].t;
  const cut = lastT - keepH * 3600000;
  return points.filter((p) => p.t >= cut);
}

/* one chart, trying the wider fallback window when the asked one has no candles */
async function oneChart(code, spec, symbol, withPoints, deadline) {
  let item = null;
  try {
    const result = await yahooChart(code, spec.y, spec.i, deadline);
    item = parse(symbol, result, withPoints, spec.agg);
  } catch (e) {
    return null;
  }
  if (!item) return null;
  /* today's change must read the same on every range: a longer range's meta has
     no close of the session before, so the 1-day chart's close stands in */
  if (item.prevSrc !== 'day' && spec.y !== '1d' && !(deadline && Date.now() > deadline - 600)) {
    const dp = await dayPrev(symbol, deadline);
    if (dp && dp.prev != null) {
      const unit = Math.pow(10, item.digits);
      const change = item.price != null ? Math.round((item.price - dp.prev) * unit) / unit : 0;
      item = Object.assign({}, item, {
        prev: Math.round(dp.prev * unit) / unit,
        change: change,
        changePct: dp.prev ? Math.round(change / dp.prev * 10000) / 100 : 0
      });
    }
  }
  if (!withPoints || (item.points && item.points.length)) {
    if (withPoints && spec.keepH && Array.isArray(item.points) && item.points.length) {
      const kept = lastHours(item.points, spec.keepH);
      if (kept.length) item = Object.assign({}, item, { points: kept });
    }
    return item;
  }
  if (!spec.fallback) return item;
  if (deadline && Date.now() > deadline - 500) return item;
  try {
    const wider = await yahooChart(code, spec.fallback.y, spec.fallback.i, deadline);
    const alt = parse(symbol, wider, true, spec.agg);
    const pts = alt && Array.isArray(alt.points)
      ? (spec.fallback.keepH ? lastHours(alt.points, spec.fallback.keepH) : alt.points) : [];
    if (pts.length) return Object.assign({}, item, { points: pts });
  } catch (e) { /* keep the empty chart rather than failing */ }
  return item;
}

/* the close of the session before, remembered per pair: the longer ranges carry
   no previous close of their own, and today's change must read the same on every
   range */
async function dayPrev(symbol, deadline) {
  const key = 'p|' + symbol;
  const hit = memo(key, 600, 86400);
  if (hit && hit.fresh) return hit.val;
  if (deadline && Date.now() > deadline - 900) return hit ? hit.val : null;
  try {
    const day = await chart(symbol, '1d', false);
    const v = day && day.val ? day.val : null;
    if (v && v.prev != null) return { prev: v.prev, digits: v.digits };
  } catch (e) { /* fall through */ }
  return hit ? hit.val : null;
}

async function chart(symbol, range, withPoints) {
  const key = 'f|' + symbol + '|' + range + '|' + (withPoints ? '1' : '0');
  /* the minute charts change every minute: a shorter memo so a refresh sees the new bar */
  const hit = memo(key, range === '1m' || range === '5m' ? 12 : 25, 900);
  if (hit && hit.fresh) return hit;
  return once(key, async () => {
    const spec = withPoints && range === '1d' ? DAY_CHART : (RANGES[range] || RANGES['1d']);
    const codes = [symbol].concat(ALT[symbol] ? [ALT[symbol]] : []);
    /* the retry, the wider fallback window and the alternative symbol all share
       one deadline: the answer lands inside the page's wait */
    const deadline = Date.now() + 7500;
    let best = null;
    for (const code of codes) {
      if (Date.now() > deadline - 400) break;
      const item = await oneChart(code, spec, symbol, withPoints, deadline);
      if (!item) continue;
      if (range === '1d' && item.prevSrc === 'day') keep('p|' + symbol, { prev: item.prev, digits: item.digits });
      delete item.prevSrc;
      if (!withPoints || (item.points && item.points.length)) return keep(key, item);
      if (!best) best = item;
    }
    if (best) return keep(key, best);
    if (hit) return hit;
    throw new Error('failed');
  });
}

/* the 12 quotes, all at once: a throttle on one pair does not sink the rest */
async function watchlist() {
  const hit = memo('list', 20, 900);
  if (hit && hit.fresh) return hit;
  return once('list', async () => {
    let fresh = true;
    const part = await Promise.all(PAIRS.map(async (row, i) => {
      /* a beat apart: twelve chart calls at the same instant is what Yahoo throttles */
      if (i) await delay(40 * i);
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
  });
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
    const qkey = 'one|' + wanted + '|' + range + '|' + (withList ? '1' : '0');
    if (!item && !listed) {
      const prev = await lastGood(qkey);
      if (prev) return json(Object.assign({}, prev, { stale: true }), 200, 5);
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
    if (fresh && item && (!withList || listed)) await keepGood(qkey, body);
    return json(body, 200, fresh ? 25 : 5);
  }

  const listed = await watchlist();
  const items = listed && listed.val ? listed.val : [];
  if (items.length) {
    const body = { updated: listed.fresh ? Date.now() : listed.at, source: 'Yahoo Finance', range: '1d', partial: items.length < PAIRS.length, items: items };
    if (!listed.fresh) body.stale = true;
    else await keepGood('list', body);
    return json(body, 200, listed.fresh ? 30 : 5);
  }
  const prevList = await lastGood('list');
  if (prevList) return json(Object.assign({}, prevList, { stale: true }), 200, 5);
  return json({ error: 'The forex feed did not answer just now. Try again in a minute.' }, 502);
}
