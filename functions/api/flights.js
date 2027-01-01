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

/* the same circle asked for in the same moment by two visitors costs one trip
   to the public feeds: a fresh answer is kept at the edge for a few seconds */
const keepJson = async (cacheApi, ekey, body) => {
  if (cacheApi) {
    try {
      await cacheApi.put(ekey, new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=' + CACHE_SECONDS }
      }));
    } catch (e) { /* the answer still goes back */ }
  }
  return json(body);
};

/* one address may make 300 trips to the feeds an hour, counted only when the
   answer is not already cached: the page asks about every six seconds while
   it is open and lives off the cached answers, so an open tab stays well under
   it while a loop of calls cannot spend what the public ADS-B networks allow
   for everyone. Counted per IP in Cloudflare's cache, like the media route. */
const limited = async (request, max, windowSec) => {
  const cache = (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
  if (!cache) return false;
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (!ip) return false;
  const key = new Request('https://tubemedia.cache/flights-limit?ip=' + encodeURIComponent(ip), { method: 'GET' });
  const now = Date.now();
  let n = 0;
  let reset = now + windowSec * 1000;
  try {
    const hit = await cache.match(key);
    if (hit) {
      const parts = String(await hit.text()).split(':');
      if (Number.isFinite(Number(parts[0]))) n = Number(parts[0]);
      if (Number.isFinite(Number(parts[1]))) reset = Number(parts[1]);
    }
  } catch (err) { /* count from one */ }
  if (now >= reset) { n = 0; reset = now + windowSec * 1000; }
  if (n >= max) return true;
  try {
    await cache.put(key, new Response((n + 1) + ':' + reset, {
      headers: { 'content-type': 'text/plain', 'cache-control': 'public, max-age=' + windowSec }
    }));
  } catch (err) { /* the fetch still runs */ }
  return false;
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
  const cacheApi = (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
  const ekey = new Request('https://flights.tubemedia.internal/' + encodeURIComponent(key), { method: 'GET' });
  if (cacheApi) {
    try {
      const hitEdge = await cacheApi.match(ekey);
      if (hitEdge) return json(await hitEdge.json());
    } catch (e) { /* a miss is just a miss */ }
  }
  const hit = cache.get(key);
  if (hit && now - hit.at < FRESH_MS) return json(hit.body);
  /* counted only when this request has to ask the public feeds: a page left
     open on the radar lives off the cached answers */
  if (await limited(context.request, 300, 3600)) {
    return json({ error: 'That is a lot of radar refreshes — try again in a little while.' }, 429, 0);
  }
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
          return keepJson(cacheApi, ekey, body);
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
      return keepJson(cacheApi, ekey, body);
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
