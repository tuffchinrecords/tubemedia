/* Cloudflare Pages Function: /api/flights
   Public, read-only proxy for live flight data: adsb.lol first, then
   airplanes.live and adsb.fi, with OpenSky Network as the last fallback.
   Keeps the visitor's browser on the same origin (no CORS problems), reuses a
   fresh answer for a few seconds and, when every feed fails, returns the last
   good answer for that circle marked stale. */
const CACHE_SECONDS = 8;
const FRESH_MS = 8000;
const STALE_MS = 300000;

const cache = new Map();
const lastGood = new Map();

const json = (body, status, maxAge) => new Response(JSON.stringify(body), {
  status: status || 200,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'public, max-age=' + (maxAge == null ? CACHE_SECONDS : maxAge)
  }
});

const num = (v, fb) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
};

const get = async (url, ms) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms || 7000);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: { accept: 'application/json', 'user-agent': 'TubeMediaSky/1.0 (+https://youtubemedia.com/sky/)' }
    });
  } finally {
    clearTimeout(timer);
  }
};

const fromAdsbLol = (data) => {
  const list = Array.isArray(data && data.ac) ? data.ac : Array.isArray(data && data.aircraft) ? data.aircraft : [];
  return list.map((a) => ({
    id: String(a.hex || ''),
    callsign: String(a.flight || '').trim(),
    lat: num(a.lat, NaN),
    lon: num(a.lon, NaN),
    alt: num(a.alt_baro, num(a.alt_geom, 0)),
    gs: num(a.gs, 0),
    track: num(a.track, 0),
    vrate: num(a.baro_rate, 0),
    squawk: String(a.squawk || ''),
    type: String(a.t || ''),
    reg: String(a.r || ''),
    operator: String(a.ownOp || ''),
    ground: a.alt_baro === 'ground' || !!a.ground
  })).filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lon));
};

const fromOpenSky = (data) => {
  const list = Array.isArray(data && data.states) ? data.states : [];
  return list.map((s) => ({
    id: String(s[0] || ''),
    callsign: String(s[1] || '').trim(),
    lon: num(s[5], NaN),
    lat: num(s[6], NaN),
    alt: Math.round(num(s[13], num(s[7], 0)) * 3.28084),
    gs: Math.round(num(s[9], 0) * 1.94384),
    track: num(s[10], 0),
    vrate: Math.round(num(s[11], 0) * 196.85),
    squawk: String(s[14] || ''),
    type: '',
    reg: '',
    operator: String(s[2] || ''),
    ground: !!s[8]
  })).filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lon));
};

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const lat = num(url.searchParams.get('lat'), NaN);
  const lon = num(url.searchParams.get('lon'), NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) {
    return json({ error: 'Send lat and lon, for example /api/flights?lat=17.98&lon=-76.8&dist=150' }, 400);
  }
  const dist = Math.max(15, Math.min(250, num(url.searchParams.get('dist'), 150)));
  const fix = (n) => Math.round(n * 100) / 100;
  const key = fix(lat) + ',' + fix(lon) + ',' + Math.round(dist);
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < FRESH_MS) return json(hit.body);
  const tried = [];

  /* 1-3. the public ADS-B networks: adsb.lol, airplanes.live, adsb.fi */
  const feeds = [
    ['adsb.lol', 'https://api.adsb.lol/v2/lat/' + fix(lat) + '/lon/' + fix(lon) + '/dist/' + Math.round(dist)],
    ['airplanes.live', 'https://api.airplanes.live/v2/point/' + fix(lat) + '/' + fix(lon) + '/' + Math.round(dist)],
    ['adsb.fi', 'https://opendata.adsb.fi/api/v2/lat/' + fix(lat) + '/lon/' + fix(lon) + '/dist/' + Math.round(dist)]
  ];
  for (const feed of feeds) {
    try {
      const r = await get(feed[1], 6500);
      if (r.ok) {
        const data = await r.json();
        const aircraft = fromAdsbLol(data);
        if (aircraft.length || (data && typeof data.total === 'number') || (data && Array.isArray(data.ac)) || (data && Array.isArray(data.aircraft))) {
          const body = { source: feed[0], sourceUrl: feed[1].split('/')[2], updated: now, count: aircraft.length, aircraft: aircraft };
          if (cache.size > 120) cache.clear();
          cache.set(key, { at: now, body: body });
          if (lastGood.size > 60) lastGood.delete(lastGood.keys().next().value);
          lastGood.set(key, body);
          return json(body);
        }
        tried.push(feed[0] + ': no list in response');
      } else {
        tried.push(feed[0] + ': HTTP ' + r.status);
      }
    } catch (e) {
      tried.push(feed[0] + ': ' + (e && e.message ? e.message : 'failed'));
    }
  }

  /* 4. OpenSky Network — anonymous access, rate-limited */
  try {
    const dLat = dist / 60;
    const dLon = Math.min(180, dist / (60 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
    const q = 'lamin=' + fix(Math.max(-85, lat - dLat)) + '&lomin=' + fix(lon - dLon) + '&lamax=' + fix(Math.min(85, lat + dLat)) + '&lomax=' + fix(lon + dLon);
    const r = await get('https://opensky-network.org/api/states/all?' + q, 8000);
    if (r.ok) {
      const data = await r.json();
      const aircraft = fromOpenSky(data);
      const body = { source: 'opensky', sourceUrl: 'opensky-network.org', updated: now, count: aircraft.length, aircraft: aircraft };
      lastGood.set(key, body);
      return json(body);
    }
    tried.push('opensky: HTTP ' + r.status);
  } catch (e) {
    tried.push('opensky: ' + (e && e.message ? e.message : 'failed'));
  }

  /* every feed failed: show the last good answer for this circle if it is recent, marked stale */
  const last = lastGood.get(key);
  if (last && now - last.updated < STALE_MS) {
    return json({ ...last, stale: true, tried: tried });
  }
  return json({ error: 'The public flight feeds are not answering right now — trying again shortly.', tried: tried }, 502);
}
