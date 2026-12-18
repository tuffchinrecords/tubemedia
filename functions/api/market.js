/* Cloudflare Pages Function: /api/market
   Live quotes for the creator-economy watchlist — Alphabet (YouTube), Meta (Instagram),
   Snap, Pinterest, Reddit, Rumble, Netflix and Spotify — plus the S&P 500, Nasdaq and
   Dow Jones indices, from Yahoo Finance's public chart endpoint.
   No API key, no account, nothing stored: this site only asks for the list of symbols.
   - GET /api/market                            → every symbol's quote
   - GET /api/market?symbol=GOOGL&range=1d      → one symbol, with chart points
     (range: 1d = 5-minute candles, 5d = 30-minute, 1mo = daily) */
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
const RANGES = { '1d': '5m', '5d': '30m', '1mo': '1d' };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
/* the heat map universe: the most active large caps and the large caps screeners,
   merged and kept to companies worth at least $5 billion */
const HEAT_SCREENERS = [['most_actives', 100], ['undervalued_large_caps', 100], ['day_gainers', 40], ['day_losers', 40]];
const HEAT_MIN_CAP = 5000000000;

/* short-lived memory inside this worker: a 60-second page refresh, or a second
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
const LAST = (key) => 'https://market-last.tubemedia.internal/' + encodeURIComponent(key);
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

function parse(symbol, data, withPoints) {
  const known = SYMBOLS.find((s) => s[0] === symbol);
  const result = data && data.chart && Array.isArray(data.chart.result) ? data.chart.result[0] : null;
  if (!result || !result.meta) return null;
  const meta = result.meta;
  const row = known || [symbol, String(meta.shortName || meta.longName || symbol), 'stock'];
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
  /* the previous session's close, not the close before the range's window:
     Yahoo's chartPreviousClose moves with every range, so today's change
     changed with the timeframe. The longer ranges carry no previous close in
     the meta, so on a daily chart it is the close of the day before the last
     candle. */
  let prev = num(meta.regularMarketPreviousClose) != null ? num(meta.regularMarketPreviousClose)
    : num(meta.previousClose) != null ? num(meta.previousClose) : null;
  if (prev == null) {
    const m = points.length;
    if (m >= 2 && points[m - 1].t - points[m - 2].t >= 20 * 3600000) prev = points[m - 2].c;
  }
  if (prev == null) prev = num(meta.chartPreviousClose);
  const change = price != null && prev ? price - prev : 0;
  const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);
  return {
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
    dayHigh: num(meta.regularMarketDayHigh) != null ? num(meta.regularMarketDayHigh) : null,
    dayLow: num(meta.regularMarketDayLow) != null ? num(meta.regularMarketDayLow) : null,
    w52High: num(meta.fiftyTwoWeekHigh),
    w52Low: num(meta.fiftyTwoWeekLow),
    volume: num(meta.regularMarketVolume),
    points: points
  };
}

const YAHOO_HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

async function chart(symbol, range, withPoints) {
  const key = 'c|' + symbol + '|' + range + '|' + (withPoints ? '1' : '0');
  const hit = memo(key, 25, 900);
  if (hit && hit.fresh) return hit;
  return once(key, async () => {
    const interval = RANGES[range] || RANGES['1d'];
    /* the tries share one deadline, so a slow Yahoo still lands inside the
       page's own wait instead of making the page give up on it */
    const deadline = Date.now() + 7000;
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt) {
        if (Date.now() > deadline - 400) break;
        await delay(300);
      }
      const host = YAHOO_HOSTS[attempt % YAHOO_HOSTS.length];
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.max(500, Math.min(3500, deadline - Date.now())));
      try {
        const res = await fetch('https://' + host + '/v8/finance/chart/' + encodeURIComponent(symbol) +
          '?range=' + encodeURIComponent(range) + '&interval=' + interval + '&includePrePost=false', {
          signal: ctrl.signal,
          headers: { 'user-agent': UA, accept: 'application/json' }
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const item = parse(symbol, data, withPoints);
        if (item) return keep(key, item);
        throw new Error('no data');
      } catch (e) {
        lastErr = e;
      } finally {
        clearTimeout(timer);
      }
    }
    if (hit) return hit;
    throw lastErr || new Error('failed');
  });
}

/* One Yahoo screener page of quotes, with sector and market cap for the heat map.
   Three tries with a growing pause: Yahoo throttles a burst of calls with a 429,
   which a moment later answers normally. */
async function screener(id, count) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt) await delay(attempt === 1 ? 300 : 700);
    const host = YAHOO_HOSTS[attempt % YAHOO_HOSTS.length];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
      const res = await fetch('https://' + host + '/v1/finance/screener/predefined/saved?scrIds=' + encodeURIComponent(id) +
        '&count=' + count + '&fields=symbol,shortName,sector,industry,marketCap,regularMarketPrice,regularMarketChangePercent', {
        signal: ctrl.signal,
        headers: { 'user-agent': UA, accept: 'application/json' }
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const list = data && data.finance && Array.isArray(data.finance.result) && data.finance.result[0] && Array.isArray(data.finance.result[0].quotes)
        ? data.finance.result[0].quotes : [];
      return list.map((q) => ({
        symbol: String(q.symbol || '').trim(),
        name: String(q.shortName || q.longName || q.symbol || '').trim(),
        sector: String(q.sector || '').trim(),
        industry: String(q.industry || '').trim(),
        cap: Number(q.marketCap),
        price: Number(q.regularMarketPrice),
        pct: Number(q.regularMarketChangePercent)
      }));
    } catch (e) {
      lastErr = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('failed');
}

/* The heat map: large-cap stocks grouped by sector, sized by market cap, coloured by
   today's % move, plus each sector's cap-weighted 1-day performance. */
async function heat() {
  const hit = memo('heat', 60, 1800);
  if (hit && hit.fresh) return hit;
  return once('heat', async () => {
    /* the four screener pages are asked for a beat apart, not all at once: one
       burst is what Yahoo throttles */
    const pages = await Promise.all(HEAT_SCREENERS.map(async (pair, i) => {
      if (i) await delay(70 * i);
      try { return await screener(pair[0], pair[1]); } catch (e) { return null; }
    }));
    const rows = [];
    pages.forEach((p) => { if (p) p.forEach((r) => rows.push(r)); });
    const map = new Map();
    rows.forEach((r) => {
      if (!r.symbol || !r.sector || !(r.cap >= HEAT_MIN_CAP) || !Number.isFinite(r.pct) || !Number.isFinite(r.price)) return;
      if (map.has(r.symbol)) return;
      map.set(r.symbol, r);
    });
    const stocks = Array.from(map.values()).map((r) => ({
      s: r.symbol,
      n: r.name.slice(0, 60),
      sec: r.sector,
      ind: r.industry.slice(0, 44),
      cap: Math.round(r.cap),
      p: Math.round(r.price * 100) / 100,
      c: Math.round(r.pct * 100) / 100
    })).sort((a, b) => b.cap - a.cap);
    if (!stocks.length) { if (hit) return hit; return null; }
    const by = new Map();
    stocks.forEach((x) => {
      let g = by.get(x.sec);
      if (!g) { g = { name: x.sec, cap: 0, wsum: 0, count: 0 }; by.set(x.sec, g); }
      g.cap += x.cap;
      g.wsum += x.cap * x.c;
      g.count += 1;
    });
    const sectors = Array.from(by.values()).map((g) => ({
      name: g.name,
      cap: g.cap,
      count: g.count,
      pct: g.cap ? Math.round(g.wsum / g.cap * 100) / 100 : 0
    })).sort((a, b) => b.pct - a.pct);
    return keep('heat', { stocks: stocks, sectors: sectors });
  });
}

/* the 11 watchlist quotes, all at once: a throttle on one symbol does not sink the rest */
async function watchlist() {
  const hit = memo('list', 20, 900);
  if (hit && hit.fresh) return hit;
  return once('list', async () => {
    let fresh = true;
    const part = await Promise.all(SYMBOLS.map(async (row, i) => {
      /* a beat apart: eleven chart calls at the same instant is what Yahoo throttles */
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
  const wanted = String(url.searchParams.get('symbol') || '').trim().toUpperCase();
  const rawRange = String(url.searchParams.get('range') || '1d');
  const range = RANGES[rawRange] ? rawRange : '1d';

  if (url.searchParams.get('heat')) {
    try {
      const h = await heat();
      if (!h) {
        const prevHeat = await lastGood('heat');
        if (prevHeat) return json(Object.assign({}, prevHeat, { stale: true }), 200, 5);
        return json({ error: 'The market heat map did not answer just now. Try again in a minute.' }, 502);
      }
      const body = { updated: h.fresh ? Date.now() : h.at, source: 'Yahoo Finance', count: h.val.stocks.length, stocks: h.val.stocks, sectors: h.val.sectors };
      if (!h.fresh) body.stale = true;
      else await keepGood('heat', body);
      return json(body, 200, h.fresh ? 60 : 5);
    } catch (e) {
      const prevHeat = await lastGood('heat');
      if (prevHeat) return json(Object.assign({}, prevHeat, { stale: true }), 200, 5);
      return json({ error: 'The market heat map did not answer just now. Try again in a minute.' }, 502);
    }
  }

  if (wanted) {
    const okSym = SYMBOLS.some((s) => s[0] === wanted) || /^\^?[A-Z][A-Z0-9.\-]{0,7}$/.test(wanted);
    if (!okSym) {
      return json({ error: 'That is not a ticker. Try GOOGL, META, SNAP, PINS, RDDT, RUM, NFLX, SPOT, ^GSPC, ^IXIC, ^DJI — or any US ticker like AAPL.' }, 400);
    }
    /* the page asks for the chart and the watchlist together: one round trip,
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
      return json({ error: 'The market feed did not answer just now. Try again in a minute.' }, 502);
    }
    const fresh = (!chartRes || chartRes.fresh) && (!listRes || listRes.fresh);
    const body = { updated: Date.now(), source: 'Yahoo Finance', range: range };
    if (!fresh) {
      body.stale = true;
      body.updated = Math.min(chartRes ? chartRes.at : Date.now(), listRes ? listRes.at : Date.now());
    }
    if (item) body.item = item;
    else body.chartError = 'The chart did not answer just now. Tap Refresh to try again.';
    if (listed) { body.items = listed; body.partial = listed.length < SYMBOLS.length; }
    if (fresh && item && (!withList || listed)) await keepGood(qkey, body);
    return json(body, 200, fresh ? 25 : 5);
  }

  const listed = await watchlist();
  const items = [];
  if (listed && listed.val) listed.val.forEach((it) => items.push(it));
  if (items.length) {
    const body = { updated: listed.fresh ? Date.now() : listed.at, source: 'Yahoo Finance', range: '1d', partial: items.length < SYMBOLS.length, items: items };
    if (!listed.fresh) body.stale = true;
    else await keepGood('list', body);
    return json(body, 200, listed.fresh ? 30 : 5);
  }
  /* fallback: quotes from the screener lists, for whichever watchlist symbols are in them */
  try {
    const rows = (await screener('most_actives', 100)).concat(await screener('undervalued_large_caps', 100));
    const by = new Map();
    rows.forEach((r) => { if (r.symbol && !by.has(r.symbol)) by.set(r.symbol, r); });
    SYMBOLS.forEach((row) => {
      const r = by.get(row[0]);
      if (!r || !Number.isFinite(r.price) || !Number.isFinite(r.pct)) return;
      items.push({
        symbol: row[0], name: row[1], group: row[2], label: r.name || row[1], currency: 'USD', exchange: '',
        price: Math.round(r.price * 100) / 100, prev: null, change: 0, changePct: Math.round(r.pct * 100) / 100,
        time: Date.now(), dayHigh: null, dayLow: null, w52High: null, w52Low: null, volume: null, points: []
      });
    });
    if (items.length) {
      return json({ updated: Date.now(), source: 'Yahoo Finance', range: '1d', partial: true, fallback: true, items: items }, 200, 30);
    }
  } catch (e) { /* fall through */ }
  const prevList = await lastGood('list');
  if (prevList) return json(Object.assign({}, prevList, { stale: true }), 200, 5);
  return json({ error: 'The market feed did not answer just now. Try again in a minute.' }, 502);
}
