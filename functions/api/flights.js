/* Cloudflare Pages Function: /api/flights
   Public, read-only proxy for live flight data: adsb.lol first, OpenSky Network as fallback.
   Keeps the visitor's browser on the same origin (no CORS problems) and returns a small, clean list. */
const CACHE_SECONDS = 8;

const json = (body, status) => new Response(JSON.stringify(body), {
  status: status || 200,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'public, max-age=' + CACHE_SECONDS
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
  const list = Array.isArray(data && data.ac) ? data.ac : [];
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
  const tried = [];

  /* 1. adsb.lol — free, no key, global coverage from volunteer receivers */
  try {
    const r = await get('https://api.adsb.lol/v2/lat/' + fix(lat) + '/lon/' + fix(lon) + '/dist/' + Math.round(dist), 7000);
    if (r.ok) {
      const data = await r.json();
      const aircraft = fromAdsbLol(data);
      if (aircraft.length || (data && typeof data.total === 'number')) {
        return json({ source: 'adsb.lol', sourceUrl: 'https://adsb.lol', updated: Date.now(), count: aircraft.length, aircraft });
      }
      tried.push('adsb.lol: no list in response');
    } else {
      tried.push('adsb.lol: HTTP ' + r.status);
    }
  } catch (e) {
    tried.push('adsb.lol: ' + (e && e.message ? e.message : 'failed'));
  }

  /* 2. OpenSky Network — anonymous access, rate-limited */
  try {
    const dLat = dist / 60;
    const dLon = Math.min(180, dist / (60 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
    const q = 'lamin=' + fix(Math.max(-85, lat - dLat)) + '&lomin=' + fix(lon - dLon) + '&lamax=' + fix(Math.min(85, lat + dLat)) + '&lomax=' + fix(lon + dLon);
    const r = await get('https://opensky-network.org/api/states/all?' + q, 8000);
    if (r.ok) {
      const data = await r.json();
      const aircraft = fromOpenSky(data);
      return json({ source: 'opensky', sourceUrl: 'https://opensky-network.org', updated: Date.now(), count: aircraft.length, aircraft });
    }
    tried.push('opensky: HTTP ' + r.status);
  } catch (e) {
    tried.push('opensky: ' + (e && e.message ? e.message : 'failed'));
  }

  return json({ error: 'The public flight feeds are not answering right now. Try again in a minute.', detail: tried }, 502);
}
