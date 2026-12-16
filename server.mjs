// Tube Media — static files, email accounts and live public flight data.
// No dependencies: Node's own http, fs, crypto and fetch. Listens on 0.0.0.0:$PORT.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'accounts.json');
const SESSION_DAYS = 30;
const COOKIE = 'tm_session';
const MAX_BODY = 65536;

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

/* ------------------------- accounts (JSON file) ------------------------- */
const db = { users: {}, sessions: {} };
let dbSaving = Promise.resolve();

async function loadDb() {
  try {
    const raw = await readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      db.users = parsed.users && typeof parsed.users === 'object' ? parsed.users : {};
      db.sessions = parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {};
    }
  } catch (e) { /* first run: no accounts file yet */ }
  const now = Date.now();
  Object.keys(db.sessions).forEach((tok) => {
    const s = db.sessions[tok];
    if (!s || !s.email || !(s.exp > now) || !db.users[s.email]) delete db.sessions[tok];
  });
}

function saveDb() {
  const data = JSON.stringify(db, null, 1);
  dbSaving = dbSaving.then(async () => {
    try {
      await mkdir(DATA_DIR, { recursive: true });
      await writeFile(DB_FILE + '.tmp', data, { mode: 0o600 });
      await rename(DB_FILE + '.tmp', DB_FILE);
    } catch (e) { /* ignore disk errors */ }
  });
  return dbSaving;
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const cleanEmail = (v) => String(v || '').trim().toLowerCase();
const hashPw = (pw, salt) => scryptSync(String(pw), salt, 64).toString('hex');

function checkPassword(pw) {
  const s = String(pw || '');
  if (s.length < 8) return 'Use a password of at least 8 characters.';
  if (s.length > 200) return 'That password is too long.';
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return 'Use at least one letter and one number in the password.';
  return '';
}

function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    if (!k) return;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch (e) { out[k] = ''; }
  });
  return out;
}

const isHttps = (req) => String(req.headers['x-forwarded-proto'] || '') === 'https' || !!req.socket.encrypted;

function setCookie(req, res, token) {
  const bits = [COOKIE + '=' + token, 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=' + (SESSION_DAYS * 86400)];
  if (isHttps(req)) bits.push('Secure');
  res.setHeader('set-cookie', bits.join('; '));
}

function clearCookie(req, res) {
  const bits = [COOKIE + '=', 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=0'];
  if (isHttps(req)) bits.push('Secure');
  res.setHeader('set-cookie', bits.join('; '));
}

function userFromReq(req) {
  const c = cookies(req);
  const tok = c[COOKIE];
  if (!tok) return null;
  const s = db.sessions[tok];
  if (!s || !(s.exp > Date.now())) return null;
  const u = db.users[s.email];
  if (!u) return null;
  return { email: u.email, name: u.name };
}

function newSession(req, res, email) {
  const tok = randomBytes(24).toString('hex');
  db.sessions[tok] = { email: email, exp: Date.now() + SESSION_DAYS * 86400000 };
  setCookie(req, res, tok);
  return tok;
}

function readJson(req) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { resolve(null); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const t = Buffer.concat(chunks).toString('utf8');
        resolve(t ? JSON.parse(t) : {});
      } catch (e) { resolve(null); }
    });
    req.on('error', () => resolve(null));
  });
}

const attempts = new Map();
function tooManyTries(key) {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || now - rec.start > 600000) { attempts.set(key, { n: 1, start: now }); return false; }
  rec.n += 1;
  return rec.n > 12;
}

const cleanState = (s) => {
  const out = { profile: null, liked: [], passed: [], matched: [], chats: {}, active: '' };
  if (!s || typeof s !== 'object') return out;
  if (s.profile && typeof s.profile === 'object') {
    const p = s.profile;
    out.profile = {
      name: String(p.name || '').slice(0, 24),
      age: num(p.age, 0),
      city: String(p.city || '').slice(0, 80),
      looking: String(p.looking || 'chat').slice(0, 16),
      bio: String(p.bio || '').slice(0, 140),
      interests: Array.isArray(p.interests) ? p.interests.slice(0, 8).map((x) => String(x).slice(0, 24)) : []
    };
  }
  const ids = (a) => (Array.isArray(a) ? Array.from(new Set(a.map((x) => String(x).slice(0, 40)))).slice(0, 80) : []);
  out.liked = ids(s.liked);
  out.passed = ids(s.passed);
  out.matched = ids(s.matched);
  out.active = String(s.active || '').slice(0, 40);
  if (s.chats && typeof s.chats === 'object') {
    Object.keys(s.chats).slice(0, 40).forEach((k) => {
      const list = s.chats[k];
      if (!Array.isArray(list)) return;
      out.chats[String(k).slice(0, 40)] = list.slice(-80).map((m) => ({
        from: m && m.from === 'me' ? 'me' : 'them',
        text: String((m && m.text) || '').slice(0, 300)
      }));
    });
  }
  return out;
};

function sendJson(res, body, status) {
  const text = JSON.stringify(body);
  res.writeHead(status || 200, {
    ...SECURITY,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(text);
}

async function authRoute(req, res, url) {
  const route = url.pathname;
  if (route === '/api/auth/me' && req.method === 'GET') {
    const u = userFromReq(req);
    if (!u) { sendJson(res, { error: 'Not signed in.' }, 401); return true; }
    sendJson(res, u);
    return true;
  }
  if (route === '/api/auth/signout' && req.method === 'POST') {
    const tok = cookies(req)[COOKIE];
    if (tok) delete db.sessions[tok];
    clearCookie(req, res);
    saveDb();
    sendJson(res, { ok: true });
    return true;
  }
  if ((route === '/api/auth/signup' || route === '/api/auth/signin') && req.method === 'POST') {
    const body = await readJson(req);
    if (!body) { sendJson(res, { error: 'Send a JSON body.' }, 400); return true; }
    const email = cleanEmail(body.email);
    const password = String(body.password || '');
    const name = String(body.name || '').trim().slice(0, 24) || email.split('@')[0].slice(0, 24);
    if (!EMAIL_RE.test(email) || email.length > 254) {
      sendJson(res, { error: 'Enter a real email address, like you@example.com.' }, 400);
      return true;
    }
    const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').split(',')[0].trim();
    if (tooManyTries(ip + '|' + email)) {
      sendJson(res, { error: 'Too many tries — wait a few minutes and try again.' }, 429);
      return true;
    }
    if (route === '/api/auth/signup') {
      const bad = checkPassword(password);
      if (bad) { sendJson(res, { error: bad }, 400); return true; }
      if (db.users[email]) {
        sendJson(res, { error: 'An account with this email already exists — sign in instead.' }, 409);
        return true;
      }
      const salt = randomBytes(16).toString('hex');
      db.users[email] = {
        email: email,
        name: name,
        salt: salt,
        hash: hashPw(password, salt),
        created: Date.now(),
        love: null
      };
      newSession(req, res, email);
      await saveDb();
      sendJson(res, { email: email, name: name });
      return true;
    }
    const u = db.users[email];
    if (!u || !u.salt || !u.hash) {
      sendJson(res, { error: 'Email or password is wrong.' }, 401);
      return true;
    }
    const a = Buffer.from(u.hash, 'hex');
    const b = Buffer.from(hashPw(password, u.salt), 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      sendJson(res, { error: 'Email or password is wrong.' }, 401);
      return true;
    }
    newSession(req, res, email);
    attempts.delete(ip + '|' + email);
    await saveDb();
    sendJson(res, { email: u.email, name: u.name });
    return true;
  }
  if (route === '/api/love/state' && req.method === 'GET') {
    const who = userFromReq(req);
    if (!who) { sendJson(res, { error: 'Sign in to load your Love data.' }, 401); return true; }
    sendJson(res, { state: db.users[who.email] ? db.users[who.email].love || null : null });
    return true;
  }
  if (route === '/api/love/state' && req.method === 'POST') {
    const who = userFromReq(req);
    if (!who) { sendJson(res, { error: 'Sign in to save your Love data.' }, 401); return true; }
    const body = await readJson(req);
    if (!body) { sendJson(res, { error: 'Send a JSON body.' }, 400); return true; }
    const state = cleanState(body.state);
    if (JSON.stringify(state).length > 60000) { sendJson(res, { error: 'That is too much data to save.' }, 413); return true; }
    const u = db.users[who.email];
    if (!u) { sendJson(res, { error: 'Account not found.' }, 401); return true; }
    u.love = state;
    await saveDb();
    sendJson(res, { ok: true, saved: Date.now() });
    return true;
  }
  return false;
}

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
  if (!path.extname(base)) tries.push(base + '.html', base + '/index.html');
  tries.push(base, base + '.html', base + '/index.html');
  for (const t of tries) {
    const file = path.join(ROOT, t);
    if (!file.startsWith(ROOT)) continue;
    if (file.startsWith(DATA_DIR)) continue;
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

const API = new Set(['/api/auth/me', '/api/auth/signup', '/api/auth/signin', '/api/auth/signout', '/api/love/state']);

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') {
    res.writeHead(405, { ...SECURITY, allow: 'GET, HEAD, POST', 'content-type': 'text/plain; charset=utf-8' });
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
    if (req.method !== 'GET' && req.method !== 'HEAD') { sendJson(res, { error: 'Use GET.' }, 405); return; }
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
  if (API.has(url.pathname)) {
    authRoute(req, res, url).then((handled) => {
      if (!handled) sendJson(res, { error: 'Not found.' }, 404);
    }).catch(() => sendJson(res, { error: 'The account service failed.' }, 500));
    return;
  }
  if (req.method === 'POST') {
    res.writeHead(404, { ...SECURITY, 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  resolve(url.pathname).then((found) => {
    if (!found) { send404(req, res); return; }
    serveFile(req, res, found.file, found.stat, found.ext);
  }).catch(() => send404(req, res));
});

loadDb().then(() => {
  server.listen(PORT, HOST, () => {
    console.log('Tube Media on http://' + HOST + ':' + PORT + ' — accounts at /api/auth, flights at /api/flights');
  });
});
