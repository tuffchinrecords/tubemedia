// Tube Media — static files + live public flight data (/api/flights).
// No dependencies: Node's own http, fs and fetch. Listens on 0.0.0.0:$PORT.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.yml': 'text/plain; charset=utf-8'
};
const CACHE = {
  '.html': 'public, max-age=0, must-revalidate',
  '.css': 'public, max-age=0, must-revalidate',
  '.js': 'public, max-age=0, must-revalidate',
  '.json': 'public, max-age=300',
  '.xml': 'public, max-age=600',
  '.txt': 'public, max-age=3600',
  '.pdf': 'public, max-age=86400',
  '.png': 'public, max-age=604800',
  '.svg': 'public, max-age=604800',
  '.jpg': 'public, max-age=604800'
};
const GZIP = new Set(['.html', '.css', '.js', '.mjs', '.json', '.xml', '.txt', '.md', '.svg']);

const SECURITY = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'x-dns-prefetch-control': 'on'
};

const num = (v, fb) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
};

/* ------------------------- live flights ------------------------- */
async function getJson(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms || 7000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { accept: 'application/json', 'user-agent': 'TubeMediaSky/1.0 (+https://youtubemedia.com/sky/)' }
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

function fromAdsbLol(data) {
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
    ground: a.alt_baro === 'ground' || !!a.ground,
    seen: num(a.seen_pos, num(a.seen, 0))
  })).filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lon));
}

function fromOpenSky(data) {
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
    ground: !!s[8],
    seen: 0
  })).filter((a) => Number.isFinite(a.lat) && Number.isFinite(a.lon));
}

function sendJson(res, body, status) {
  const text = JSON.stringify(body);
  res.writeHead(status || 200, {
    ...SECURITY,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'public, max-age=6'
  });
  res.end(text);
}

async function flights(lat, lon, dist, res) {
  const fix = (n) => Math.round(n * 100) / 100;
  const tried = [];
  try {
    const data = await getJson('https://api.adsb.lol/v2/lat/' + fix(lat) + '/lon/' + fix(lon) + '/dist/' + Math.round(dist), 7000);
    const aircraft = fromAdsbLol(data);
    if (aircraft.length || (data && typeof data.total === 'number')) {
      sendJson(res, { source: 'adsb.lol', sourceUrl: 'https://adsb.lol', updated: Date.now(), count: aircraft.length, aircraft });
      return;
    }
    tried.push('adsb.lol: no list in response');
  } catch (e) {
    tried.push('adsb.lol: ' + (e && e.message ? e.message : 'failed'));
  }
  try {
    const dLat = dist / 60;
    const dLon = Math.min(180, dist / (60 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
    const q = 'lamin=' + fix(Math.max(-85, lat - dLat)) + '&lomin=' + fix(lon - dLon) + '&lamax=' + fix(Math.min(85, lat + dLat)) + '&lomax=' + fix(lon + dLon);
    const data = await getJson('https://opensky-network.org/api/states/all?' + q, 8000);
    const aircraft = fromOpenSky(data);
    sendJson(res, { source: 'opensky', sourceUrl: 'https://opensky-network.org', updated: Date.now(), count: aircraft.length, aircraft });
    return;
  } catch (e) {
    tried.push('opensky: ' + (e && e.message ? e.message : 'failed'));
  }
  sendJson(res, { error: 'The public flight feeds are not answering right now. Try again in a minute.', detail: tried }, 502);
}

/* ------------------------- static files ------------------------- */
async function statFile(file) {
  try {
    const s = await stat(file);
    return s.isFile() ? s : null;
  } catch (e) {
    return null;
  }
}

async function resolve(urlPath) {
  let rel = '';
  try {
    rel = decodeURIComponent(urlPath);
  } catch (e) {
    return null;
  }
  if (rel.indexOf('\0') > -1) return null;
  const clean = path.posix.normalize('/' + rel);
  if (clean.indexOf('/../') > -1 || clean === '/..') return null;
  const base = clean.endsWith('/') ? clean + 'index.html' : clean;
  const tries = [];
  if (!path.extname(base)) {
    tries.push(base + '.html', base + '/index.html');
  } else {
    tries.push(base);
  }
  tries.push(base + '.html', base + '/index.html');
  for (const t of tries) {
    const file = path.join(ROOT, t);
    if (!file.startsWith(ROOT)) continue;
    const s = await statFile(file);
    if (s) return { file, stat: s, ext: path.extname(file).toLowerCase() };
  }
  return null;
}

function serveFile(req, res, file, s, ext) {
  const head = req.method === 'HEAD';
  const type = TYPES[ext] || 'application/octet-stream';
  const headers = {
    ...SECURITY,
    'content-type': type,
    'cache-control': CACHE[ext] || 'public, max-age=0, must-revalidate',
    'content-length': String(s.size),
    'last-modified': s.mtime.toUTCString()
  };
  const gz = GZIP.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  if (gz) {
    headers['content-encoding'] = 'gzip';
    delete headers['content-length'];
  }
  res.writeHead(200, headers);
  if (head) { res.end(); return; }
  if (!gz) {
    createReadStream(file).pipe(res);
    return;
  }
  readFile(file).then((buf) => {
    res.end(gzipSync(buf));
  }).catch(() => { res.end(); });
}

function send404(req, res) {
  const file = path.join(ROOT, '404.html');
  const head = req.method === 'HEAD';
  statFile(file).then((s) => {
    if (!s) {
      res.writeHead(404, { ...SECURITY, 'content-type': 'text/plain; charset=utf-8' });
      res.end(head ? undefined : 'Not found');
      return;
    }
    res.writeHead(404, {
      ...SECURITY,
      'content-type': TYPES['.html'],
      'cache-control': CACHE['.html'],
      'content-length': String(s.size)
    });
    if (head) { res.end(); return; }
    createReadStream(file).pipe(res);
  }).catch(() => {
    res.writeHead(404, { ...SECURITY, 'content-type': 'text/plain; charset=utf-8' });
    res.end(head ? undefined : 'Not found');
  });
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...SECURITY, allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
    return;
  }
  let url = null;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch (e) {
    res.writeHead(400, { ...SECURITY, 'content-type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }
  if (url.pathname === '/api/flights') {
    const lat = num(url.searchParams.get('lat'), NaN);
    const lon = num(url.searchParams.get('lon'), NaN);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) {
      sendJson(res, { error: 'Send lat and lon, for example /api/flights?lat=17.98&lon=-76.8&dist=150' }, 400);
      return;
    }
    const dist = Math.max(15, Math.min(250, num(url.searchParams.get('dist'), 150)));
    flights(lat, lon, dist, res).catch(() => sendJson(res, { error: 'The flight feed failed to answer.' }, 502));
    return;
  }
  resolve(url.pathname).then((found) => {
    if (!found) { send404(req, res); return; }
    serveFile(req, res, found.file, found.stat, found.ext);
  }).catch(() => send404(req, res));
});

server.listen(PORT, HOST, () => {
  console.log('Tube Media on http://' + HOST + ':' + PORT + ' — live flight data at /api/flights');
});
