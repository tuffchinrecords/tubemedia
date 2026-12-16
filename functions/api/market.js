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

const json = (body, status, maxAge) => new Response(JSON.stringify(body), {
  status: status || 200,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': maxAge ? 'public, max-age=' + maxAge : 'no-store',
    'x-content-type-options': 'nosniff'
  }
});

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function parse(symbol, data, withPoints) {
  const row = SYMBOLS.find((s) => s[0] === symbol) || [symbol, symbol, 'creator'];
  const result = data && data.chart && Array.isArray(data.chart.result) ? data.chart.result[0] : null;
  if (!result || !result.meta) return null;
  const meta = result.meta;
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
  }
  const last = points.length ? points[points.length - 1].c : num(close[close.length - 1]);
  const price = num(meta.regularMarketPrice) != null ? num(meta.regularMarketPrice) : last;
  const prev = num(meta.chartPreviousClose) != null ? num(meta.chartPreviousClose) : num(meta.previousClose);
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

async function chart(symbol, range, withPoints) {
  const interval = RANGES[range] || RANGES['1d'];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) +
      '?range=' + encodeURIComponent(range) + '&interval=' + interval + '&includePrePost=false', {
      signal: ctrl.signal,
      headers: { 'user-agent': UA, accept: 'application/json' }
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    return parse(symbol, data, withPoints);
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const wanted = String(url.searchParams.get('symbol') || '').trim().toUpperCase();
  const rawRange = String(url.searchParams.get('range') || '1d');
  const range = RANGES[rawRange] ? rawRange : '1d';

  if (wanted) {
    if (!SYMBOLS.some((s) => s[0] === wanted)) {
      return json({ error: 'Unknown symbol. Try GOOGL, META, SNAP, PINS, RDDT, RUM, NFLX, SPOT, ^GSPC, ^IXIC or ^DJI.' }, 400);
    }
    try {
      const item = await chart(wanted, range, true);
      if (!item) return json({ error: 'That symbol did not answer.' }, 502);
      return json({ updated: Date.now(), source: 'Yahoo Finance', range: range, item: item }, 200, 30);
    } catch (e) {
      return json({ error: 'The market feed did not answer just now. Try again in a minute.' }, 502);
    }
  }

  const results = await Promise.all(SYMBOLS.map(async (row) => {
    try { return await chart(row[0], '1d', false); } catch (e) { return null; }
  }));
  const items = results.filter(Boolean);
  if (!items.length) {
    return json({ error: 'The market feed did not answer just now. Try again in a minute.' }, 502);
  }
  return json({ updated: Date.now(), source: 'Yahoo Finance', range: '1d', items: items }, 200, 30);
}
