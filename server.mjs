// Tube Media — static files, email accounts and live public flight data.
// No dependencies: Node's own http, fs, crypto and fetch. Listens on 0.0.0.0:$PORT.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import { ensureKeys, publicKeyOf, sendPush } from './functions/api/_lib/push.js';
import { verifyActionToken } from './functions/api/_lib/ghoidc.js';
import { webSearch } from './functions/api/_lib/websearch.js';
import { weekStartOf } from './functions/api/_lib/week.js';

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
  '.css': 'public, max-age=3600, stale-while-revalidate=604800',
  '.js': 'public, max-age=3600, stale-while-revalidate=604800',
  '.json': 'public, max-age=300',
  '.xml': 'public, max-age=600',
  '.txt': 'public, max-age=3600',
  '.pdf': 'public, max-age=2592000, stale-while-revalidate=604800',
  '.png': 'public, max-age=2592000, stale-while-revalidate=604800',
  '.svg': 'public, max-age=2592000, stale-while-revalidate=604800',
  '.jpg': 'public, max-age=2592000, stale-while-revalidate=604800'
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

/* the public ADS-B networks, in order: adsb.lol, airplanes.live, adsb.fi */
const FLIGHT_FEEDS = [
  ['adsb.lol', 'https://api.adsb.lol/v2/lat/', 'lon', 'dist'],
  ['airplanes.live', 'https://api.airplanes.live/v2/point/', '', ''],
  ['adsb.fi', 'https://opendata.adsb.fi/api/v2/lat/', 'lon', 'dist']
];
const FLIGHT_CACHE = new Map();   /* the last answer per circle, reused for a few seconds */
const FLIGHT_LAST = new Map();    /* the last good answer per circle, when every feed fails */
const FLIGHT_FRESH = 8000;
const FLIGHT_STALE = 300000;

async function flights(lat, lon, dist, res) {
  const fix = (n) => Math.round(n * 100) / 100;
  const key = fix(lat) + ',' + fix(lon) + ',' + Math.round(dist);
  const now = Date.now();
  const cached = FLIGHT_CACHE.get(key);
  if (cached && now - cached.cachedAt < FLIGHT_FRESH) {
    sendJson(res, cached.body);
    return;
  }
  const tried = [];
  for (const feed of FLIGHT_FEEDS) {
    const name = feed[0];
    const url = feed[2]
      ? feed[1] + fix(lat) + '/' + feed[2] + '/' + fix(lon) + '/' + feed[3] + '/' + Math.round(dist)
      : feed[1] + fix(lat) + '/' + fix(lon) + '/' + Math.round(dist);
    try {
      const data = await getJson(url, 6500);
      const aircraft = fromAdsbLol(data);
      if (aircraft.length || (data && typeof data.total === 'number') || (data && Array.isArray(data.ac)) || (data && Array.isArray(data.aircraft))) {
        const body = {
          source: name,
          sourceUrl: url.split('/')[2],
          updated: now,
          count: aircraft.length,
          aircraft: aircraft
        };
        if (FLIGHT_CACHE.size > 120) FLIGHT_CACHE.clear();
        FLIGHT_CACHE.set(key, { cachedAt: now, body: body });
        if (FLIGHT_LAST.size > 60) FLIGHT_LAST.delete(FLIGHT_LAST.keys().next().value);
        FLIGHT_LAST.set(key, body);
        sendJson(res, body);
        return;
      }
      tried.push(name + ': no list in response');
    } catch (e) {
      tried.push(name + ': ' + (e && e.message ? e.message : 'failed'));
    }
  }
  try {
    const dLat = dist / 60;
    const dLon = Math.min(180, dist / (60 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
    const q = 'lamin=' + fix(Math.max(-85, lat - dLat)) + '&lomin=' + fix(lon - dLon) + '&lamax=' + fix(Math.min(85, lat + dLat)) + '&lomax=' + fix(lon + dLon);
    const data = await getJson('https://opensky-network.org/api/states/all?' + q, 8000);
    const aircraft = fromOpenSky(data);
    const body = { source: 'opensky', sourceUrl: 'opensky-network.org', updated: now, count: aircraft.length, aircraft: aircraft };
    FLIGHT_LAST.set(key, body);
    sendJson(res, body);
    return;
  } catch (e) {
    tried.push('opensky: ' + (e && e.message ? e.message : 'failed'));
  }
  /* every feed failed: show the last good answer for this circle if it is recent, and say it is stale */
  const last = FLIGHT_LAST.get(key);
  if (last && now - last.updated < FLIGHT_STALE) {
    sendJson(res, { ...last, stale: true, tried: tried });
    return;
  }
  sendJson(res, { error: 'The public flight feeds are not answering right now — trying again shortly.', detail: tried }, 502);
}

/* ------------------------- media downloader proxy ------------------------- */
const MEDIA_MAX = 300 * 1024 * 1024;
const MEDIA_UA = 'TubeMediaDownloader/1.0 (+https://youtubemedia.com/tools/media-downloader.html)';
const MEDIA_BLOCKED = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|tiktok\.com|instagram\.com|facebook\.com|fb\.watch)$/i;

function mediaAllowed(u, selfHost) {
  if (!u || u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) return false;
  if (selfHost && h === selfHost) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const p = h.split('.').map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127)) return false;
  }
  if (h.indexOf(':') > -1) return false;
  if (u.port && u.port !== '443') return false;
  return true;
}

async function mediaFetch(start, ms, selfHost) {
  let current = start;
  for (let hop = 0; hop < 4; hop += 1) {
    let u;
    try { u = new URL(current); } catch (e) { return null; }
    if (!mediaAllowed(u, selfHost)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, ms || 12000);
    let r;
    try {
      r = await fetch(u.toString(), {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'user-agent': MEDIA_UA, accept: '*/*' }
      });
    } catch (e) {
      clearTimeout(timer);
      return null;
    }
    if (r.status >= 300 && r.status < 400) {
      clearTimeout(timer);
      const loc = r.headers.get('location');
      if (!loc) return null;
      try { current = new URL(loc, u).toString(); } catch (e) { return null; }
      continue;
    }
    return { res: r, url: u.toString(), timer: timer };
  }
  return null;
}

const cleanFileName = (s) => String(s || '')
  .replace(/[\u0000-\u001f]/g, '')
  .replace(/[^\w.\- ]+/g, '-')
  .replace(/\s+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 80);

const decodeHtml = (s) => String(s || '')
  .replace(/\\u0026/gi, '&')
  .replace(/\\u003d/gi, '=')
  .replace(/\\\//g, '/')
  .replace(/&amp;/g, '&')
  .replace(/&#38;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&#x27;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>');

const tagAttr = (tag, names) => {
  for (const n of names) {
    const m = tag.match(new RegExp('\\b' + n + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
    if (m) return m[1] || m[2] || m[3] || '';
  }
  return '';
};

function findPageVideos(html, pageUrl, selfHost) {
  const out = [];
  const seen = new Set();
  let pageTitle = '';
  const tmatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (tmatch) pageTitle = decodeHtml(tmatch[1]).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

  const add = (raw, label, type) => {
    if (out.length >= 8) return;
    let s = decodeHtml(raw).trim().replace(/^['"]|['"]$/g, '');
    if (!s || /^(blob:|data:|javascript:)/i.test(s)) return;
    if (s.indexOf('//') === 0) s = 'https:' + s;
    let u;
    try { u = new URL(s, pageUrl); } catch (e) { return; }
    if (!mediaAllowed(u, selfHost)) return;
    if (/\.(m3u8|mpd|ism)(\?|$)/i.test(u.pathname)) return;
    const href = u.toString();
    if (seen.has(href)) return;
    seen.add(href);
    const t = String(type || '').split(';')[0].trim().slice(0, 60);
    const l = String(label || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    out.push({ url: href, label: l || pageTitle || 'Video on this page', type: t });
  };

  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  metas.forEach((tag) => {
    const key = (tagAttr(tag, ['property', 'name', 'itemprop']) || '').toLowerCase();
    const val = tagAttr(tag, ['content']);
    if (!val) return;
    if (key === 'og:video' || key === 'og:video:url' || key === 'og:video:secure_url' ||
      key === 'twitter:player:stream') {
      add(val, pageTitle);
    }
  });

  const vids = html.match(/<video\b[\s\S]*?<\/video>/gi) || [];
  vids.forEach((block) => {
    const srcs = block.match(/<(?:video|source)\b[^>]*>/gi) || [];
    srcs.forEach((tag) => {
      const src = tagAttr(tag, ['src', 'data-src']);
      const type = tagAttr(tag, ['type']);
      if (src) add(src, pageTitle, type);
    });
  });

  const lds = html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  lds.forEach((block) => {
    const body = block.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    let data;
    try { data = JSON.parse(body); } catch (e) { return; }
    const walk = (node, depth) => {
      if (!node || depth > 6) return;
      if (Array.isArray(node)) { node.forEach((n) => walk(n, depth + 1)); return; }
      if (typeof node !== 'object') return;
      const at = String(node['@type'] || '');
      if (node.contentUrl && (/video/i.test(at) || /video/i.test(String(node.encodingFormat || '')))) {
        add(node.contentUrl, node.name || pageTitle || 'Video on this page', node.encodingFormat);
      }
      Object.keys(node).forEach((k) => {
        if (k === 'contentUrl' || k === 'author' || k === 'publisher' || k === 'logo') return;
        walk(node[k], depth + 1);
      });
    };
    walk(data, 0);
  });

  const plain = html.match(/https?(?::|%3A)(?:\\?\/){2}[^\s"'<>\\]+?\.(?:mp4|m4v|webm|mov|ogv|mkv|avi)(?:\?[^\s"'<>\\]*)?/gi) || [];
  plain.forEach((raw) => add(raw.replace(/&amp;/g, '&'), pageTitle || 'Video linked on this page'));

  return out;
}

async function mediaRoute(req, res, url) {
  const selfHost = String(req.headers.host || '').split(':')[0].toLowerCase();

  const probe = url.searchParams.get('probe');
  if (probe) {
    let pu;
    try { pu = new URL(probe); } catch (e) { sendJson(res, { error: 'Send a page link.' }, 400); return; }
    if (MEDIA_BLOCKED.test(pu.hostname.toLowerCase())) {
      sendJson(res, { videos: [], note: 'This platform does not publish its video file to other sites.' });
      return;
    }
    if (!mediaAllowed(pu, selfHost)) { sendJson(res, { error: 'That link cannot be read.' }, 400); return; }
    const f = await mediaFetch(pu.toString(), 9000, selfHost);
    if (!f) { sendJson(res, { videos: [], error: 'The page did not answer.' }, 502); return; }
    clearTimeout(f.timer);
    if (!f.res.ok) { sendJson(res, { videos: [], error: 'The page answered HTTP ' + f.res.status + '.' }, 502); return; }
    const ct = String(f.res.headers.get('content-type') || '');
    if (!/html|xml/i.test(ct)) {
      const t = ct.split(';')[0].trim().toLowerCase();
      if (/^(video|audio)\//.test(t)) {
        sendJson(res, { page: f.url, videos: [{ url: f.url, label: 'The file itself', type: t }] });
        return;
      }
      sendJson(res, { videos: [] });
      return;
    }
    const html = (await f.res.text()).slice(0, 500000);
    sendJson(res, { page: f.url, videos: findPageVideos(html, f.url, selfHost) });
    return;
  }

  const target = url.searchParams.get('url') || '';
  let tu;
  try { tu = new URL(target); } catch (e) { sendJson(res, { error: 'Send the file link, for example /api/media?url=https://…/video.mp4&name=video.mp4' }, 400); return; }
  if (MEDIA_BLOCKED.test(tu.hostname.toLowerCase())) {
    sendJson(res, { error: 'This platform does not publish its video file to other sites, so there is nothing to download from it here.' }, 422);
    return;
  }
  if (!mediaAllowed(tu, selfHost)) { sendJson(res, { error: 'That link cannot be fetched.' }, 400); return; }
  const f = await mediaFetch(tu.toString(), 300000, selfHost);
  if (!f) { sendJson(res, { error: 'That file did not answer.' }, 502); return; }
  const r = f.res;
  if (!r.ok) {
    clearTimeout(f.timer);
    sendJson(res, { error: 'The file answered HTTP ' + r.status + '.' }, 502);
    return;
  }
  const ct = String(r.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  const okType = /^(video|audio|image)\//.test(ct) || ct === 'application/pdf' || ct === 'application/epub+zip' ||
    ct === 'application/zip' || ct === 'application/octet-stream' || ct === 'application/mp4' ||
    ct === 'application/x-matroska' || ct === 'binary/octet-stream' || ct === 'application/ogg';
  if (!okType) {
    clearTimeout(f.timer);
    sendJson(res, { error: 'That link is a web page, not a media file. Paste the link to the file itself, or a page that plays its own video.' }, 415);
    return;
  }
  const len = Number(r.headers.get('content-length') || 0);
  if (len > MEDIA_MAX) {
    clearTimeout(f.timer);
    sendJson(res, { error: 'That file is too large to pass through here.' }, 413);
    return;
  }
  const ext = (() => {
    const e = (tu.pathname.match(/\.([a-z0-9]{2,5})$/i) || [])[1] || '';
    return e ? '.' + e.toLowerCase() : '';
  })();
  let name = cleanFileName(url.searchParams.get('name'));
  if (!name) name = cleanFileName(tu.pathname.split('/').pop()) || 'tube-media-file';
  if (ext && name.toLowerCase().indexOf(ext) === -1) name += ext;
  const enc = r.headers.get('content-encoding');
  const headers = {
    ...SECURITY,
    'content-type': ct,
    'content-disposition': 'attachment; filename="' + name + '"',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer'
  };
  if (len && !enc) headers['content-length'] = String(len);
  res.writeHead(200, headers);
  if (req.method === 'HEAD' || !r.body) { clearTimeout(f.timer); res.end(); return; }
  res.on('close', () => clearTimeout(f.timer));
  const body = Readable.fromWeb(r.body);
  body.on('error', () => { try { res.end(); } catch (e) { /* ignore */ } });
  body.pipe(res);
}

/* ------------------------- market quotes proxy ------------------------- */
const MARKET_ROWS = [
  ['^GSPC', 'S&P 500', 'index'], ['^IXIC', 'Nasdaq Composite', 'index'], ['^DJI', 'Dow Jones', 'index'],
  ['GOOGL', 'Alphabet · YouTube', 'creator'], ['META', 'Meta · Instagram', 'creator'], ['SNAP', 'Snap · Snapchat', 'creator'],
  ['PINS', 'Pinterest', 'creator'], ['RDDT', 'Reddit', 'creator'], ['RUM', 'Rumble', 'creator'],
  ['NFLX', 'Netflix', 'stream'], ['SPOT', 'Spotify', 'stream']
];
const MARKET_RANGES = { '1d': '5m', '5d': '30m', '1mo': '1d' };
const MARKET_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const HEAT_SCREENERS = [['most_actives', 100], ['undervalued_large_caps', 100], ['day_gainers', 40], ['day_losers', 40]];
const HEAT_MIN_CAP = 5000000000;

function sendMarket(res, body, status) {
  res.writeHead(status || 200, {
    ...SECURITY,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': status && status !== 200 ? 'no-store' : 'public, max-age=30'
  });
  res.end(JSON.stringify(body));
}

const MARKET_HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
async function yahooJson(pathname, ms) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const host = MARKET_HOSTS[attempt % MARKET_HOSTS.length];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms || 6000);
    try {
      const r = await fetch('https://' + host + pathname, {
        signal: ctrl.signal,
        headers: { 'user-agent': MARKET_UA, accept: 'application/json' }
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      lastErr = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('failed');
}

async function marketChart(symbol, range, withPoints) {
  const known = MARKET_ROWS.find((s) => s[0] === symbol);
  const interval = MARKET_RANGES[range] || MARKET_RANGES['1d'];
  const data = await yahooJson('/v8/finance/chart/' + encodeURIComponent(symbol) +
    '?range=' + encodeURIComponent(range) + '&interval=' + interval + '&includePrePost=false', 6000);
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
      const c = Number(close[i]);
      if (close[i] == null || !Number.isFinite(c) || c <= 0) continue;
      points.push({
        t: Number(ts[i]) * 1000,
        o: open[i] == null || !Number.isFinite(Number(open[i])) ? c : Number(open[i]),
        h: high[i] == null || !Number.isFinite(Number(high[i])) ? c : Number(high[i]),
        l: low[i] == null || !Number.isFinite(Number(low[i])) ? c : Number(low[i]),
        c: c,
        v: vol[i] == null || !Number.isFinite(Number(vol[i])) ? 0 : Number(vol[i])
      });
    }
  }
  const last = points.length ? points[points.length - 1].c : Number(close[close.length - 1]);
  const price = Number.isFinite(Number(meta.regularMarketPrice)) ? Number(meta.regularMarketPrice) : (Number.isFinite(last) ? last : null);
  const prevRaw = meta.chartPreviousClose != null ? meta.chartPreviousClose : meta.previousClose;
  const prev = Number.isFinite(Number(prevRaw)) ? Number(prevRaw) : null;
  const change = price != null && prev ? price - prev : 0;
  const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);
  const pick = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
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
    dayHigh: pick(meta.regularMarketDayHigh),
    dayLow: pick(meta.regularMarketDayLow),
    w52High: pick(meta.fiftyTwoWeekHigh),
    w52Low: pick(meta.fiftyTwoWeekLow),
    volume: pick(meta.regularMarketVolume),
    points: points
  };
}

async function marketScreener(id, count) {
  const data = await yahooJson('/v1/finance/screener/predefined/saved?scrIds=' + encodeURIComponent(id) +
    '&count=' + count + '&fields=symbol,shortName,sector,industry,marketCap,regularMarketPrice,regularMarketChangePercent', 6000);
  const first = data && data.finance && Array.isArray(data.finance.result) && data.finance.result[0] ? data.finance.result[0] : null;
  const list = first && Array.isArray(first.quotes) ? first.quotes : [];
  return list.map((q) => ({
    symbol: String(q.symbol || '').trim(),
    name: String(q.shortName || q.longName || q.symbol || '').trim(),
    sector: String(q.sector || '').trim(),
    industry: String(q.industry || '').trim(),
    cap: Number(q.marketCap),
    price: Number(q.regularMarketPrice),
    pct: Number(q.regularMarketChangePercent)
  }));
}

async function marketHeat() {
  const pages = await Promise.all(HEAT_SCREENERS.map(async (pair) => {
    try { return await marketScreener(pair[0], pair[1]); } catch (e) { return null; }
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
  if (!stocks.length) return null;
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
  return { stocks: stocks, sectors: sectors };
}

async function marketRoute(req, res, url) {
  const wanted = String(url.searchParams.get('symbol') || '').trim().toUpperCase();
  const rawRange = String(url.searchParams.get('range') || '1d');
  const range = MARKET_RANGES[rawRange] ? rawRange : '1d';
  if (url.searchParams.get('heat')) {
    try {
      const h = await marketHeat();
      if (!h) { sendMarket(res, { error: 'The market heat map did not answer just now. Try again in a minute.' }, 502); return; }
      sendMarket(res, { updated: Date.now(), source: 'Yahoo Finance', count: h.stocks.length, stocks: h.stocks, sectors: h.sectors });
    } catch (e) {
      sendMarket(res, { error: 'The market heat map did not answer just now. Try again in a minute.' }, 502);
    }
    return;
  }
  if (wanted) {
    const okSym = MARKET_ROWS.some((s) => s[0] === wanted) || /^\^?[A-Z][A-Z0-9.\-]{0,7}$/.test(wanted);
    if (!okSym) {
      sendMarket(res, { error: 'That is not a ticker. Try GOOGL, META, SNAP, PINS, RDDT, RUM, NFLX, SPOT, ^GSPC, ^IXIC, ^DJI — or any US ticker like AAPL.' }, 400);
      return;
    }
    try {
      const item = await marketChart(wanted, range, true);
      if (!item) { sendMarket(res, { error: 'That symbol did not answer.' }, 502); return; }
      sendMarket(res, { updated: Date.now(), source: 'Yahoo Finance', range: range, item: item });
    } catch (e) {
      sendMarket(res, { error: 'The market feed did not answer just now. Try again in a minute.' }, 502);
    }
    return;
  }
  const items = [];
  for (let i = 0; i < MARKET_ROWS.length; i += 4) {
    const part = await Promise.all(MARKET_ROWS.slice(i, i + 4).map(async (row) => {
      try { return await marketChart(row[0], '1d', false); } catch (e) { return null; }
    }));
    part.forEach((it) => { if (it) items.push(it); });
  }
  if (items.length) {
    sendMarket(res, { updated: Date.now(), source: 'Yahoo Finance', range: '1d', partial: items.length < MARKET_ROWS.length, items: items });
    return;
  }
  try {
    const rows = (await marketScreener('most_actives', 100)).concat(await marketScreener('undervalued_large_caps', 100));
    const by = new Map();
    rows.forEach((r) => { if (r.symbol && !by.has(r.symbol)) by.set(r.symbol, r); });
    MARKET_ROWS.forEach((row) => {
      const r = by.get(row[0]);
      if (!r || !Number.isFinite(r.price) || !Number.isFinite(r.pct)) return;
      items.push({
        symbol: row[0], name: row[1], group: row[2], label: r.name || row[1], currency: 'USD', exchange: '',
        price: Math.round(r.price * 100) / 100, prev: null, change: 0, changePct: Math.round(r.pct * 100) / 100,
        time: Date.now(), dayHigh: null, dayLow: null, w52High: null, w52Low: null, volume: null, points: []
      });
    });
    if (items.length) {
      sendMarket(res, { updated: Date.now(), source: 'Yahoo Finance', range: '1d', partial: true, fallback: true, items: items });
      return;
    }
  } catch (e) { /* fall through */ }
  sendMarket(res, { error: 'The market feed did not answer just now. Try again in a minute.' }, 502);
}

/* ---------------------------- forex rates proxy ---------------------------- */
const FOREX_ROWS = [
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
/* Yahoo lists gold as the COMEX gold future, not spot: XAUUSD=X has no chart */
const FOREX_ALT = { 'XAUUSD=X': 'GC=F' };
/* small hours and the wider ranges: Yahoo range, interval and, for 4h, the aggregation step.
   The 24-hour ranges fall back to a five-day window at the same interval, because
   Yahoo's 1-day window sometimes answers with no candles at all */
const FOREX_RANGES = {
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
function forexAggregate(points, hours) {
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

function forexCode(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  if (FOREX_ROWS.some((p) => p[0] === s)) return s;
  if (s === 'DXY' || s === 'DX-Y.NYB') return 'DX-Y.NYB';
  if (s === 'GOLD' || s === 'XAUUSD') return 'XAUUSD=X';
  if (/^[A-Z]{6}=X$/.test(s)) return s;
  if (/^[A-Z]{6}$/.test(s)) return s + '=X';
  return '';
}

function forexDecimals(n) {
  if (!Number.isFinite(n)) return 2;
  for (let d = 0; d <= 5; d += 1) {
    const scaled = n * Math.pow(10, d);
    if (Math.abs(scaled - Math.round(scaled)) < 1e-6) return d;
  }
  return 5;
}

async function forexChart(symbol, range, withPoints) {
  const row = FOREX_ROWS.find((p) => p[0] === symbol) || [symbol, symbol, symbol, 'pair'];
  const spec = FOREX_RANGES[range] || FOREX_RANGES['1d'];
  const codes = [symbol].concat(FOREX_ALT[symbol] ? [FOREX_ALT[symbol]] : []);
  let result = null;
  let lastErr = null;
  let code = null;
  for (const c of codes) {
    try {
      const data = await yahooJson('/v8/finance/chart/' + encodeURIComponent(c) +
        '?range=' + encodeURIComponent(spec.y) + '&interval=' + spec.i + '&includePrePost=false', 5000);
      const r = data && data.chart && Array.isArray(data.chart.result) ? data.chart.result[0] : null;
      if (r && r.meta) { result = r; code = c; break; }
      throw new Error('no data');
    } catch (e) { lastErr = e; }
  }
  if (!result) throw lastErr || new Error('failed');
  /* Yahoo's 1-day window can come back without candles: the five-day window at
     the same interval carries the latest session too, so cut it to 24 hours */
  let trimmed = false;
  if (withPoints && spec.fallback && !(Array.isArray(result.timestamp) && result.timestamp.length)) {
    try {
      const data2 = await yahooJson('/v8/finance/chart/' + encodeURIComponent(code) +
        '?range=' + encodeURIComponent(spec.fallback.y) + '&interval=' + spec.fallback.i + '&includePrePost=false', 5000);
      const r2 = data2 && data2.chart && Array.isArray(data2.chart.result) ? data2.chart.result[0] : null;
      if (r2 && r2.meta && Array.isArray(r2.timestamp) && r2.timestamp.length) { result = r2; trimmed = true; }
    } catch (e) { /* keep the empty chart */ }
  }
  const meta = result.meta;
  const quote = result.indicators && result.indicators.quote && result.indicators.quote[0] ? result.indicators.quote[0] : {};
  const ts = Array.isArray(result.timestamp) ? result.timestamp : [];
  const close = Array.isArray(quote.close) ? quote.close : [];
  const high = Array.isArray(quote.high) ? quote.high : [];
  const low = Array.isArray(quote.low) ? quote.low : [];
  const open = Array.isArray(quote.open) ? quote.open : [];
  const vol = Array.isArray(quote.volume) ? quote.volume : [];
  const pick = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const built = [];
  if (withPoints) {
    for (let i = 0; i < ts.length; i += 1) {
      const c = pick(close[i]);
      if (c == null || c <= 0) continue;
      const o = pick(open[i]);
      const h = pick(high[i]);
      const l = pick(low[i]);
      const v = pick(vol[i]);
      built.push({ t: Number(ts[i]) * 1000, o: o == null ? c : o, h: h == null ? c : h, l: l == null ? c : l, c: c, v: v == null ? 0 : v });
    }
  }
  let points = withPoints ? forexAggregate(built, spec.agg) : built;
  if (trimmed && points.length) {
    /* the wider window answered: keep its last keepH hours */
    const lastT = points[points.length - 1].t;
    points = points.filter((p) => p.t >= lastT - spec.fallback.keepH * 3600000);
  }
  const last = points.length ? points[points.length - 1].c : pick(close[close.length - 1]);
  const price = pick(meta.regularMarketPrice) != null ? pick(meta.regularMarketPrice) : last;
  const prev = pick(meta.chartPreviousClose) != null ? pick(meta.chartPreviousClose) : pick(meta.previousClose);
  const change = price != null && prev ? price - prev : 0;
  const digits = Math.max(2, Math.min(5, forexDecimals(price != null ? price : prev)));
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
    dayHigh: pick(meta.regularMarketDayHigh),
    dayLow: pick(meta.regularMarketDayLow),
    w52High: pick(meta.fiftyTwoWeekHigh),
    w52Low: pick(meta.fiftyTwoWeekLow),
    points: points
  };
}

async function forexList() {
  const part = await Promise.all(FOREX_ROWS.map(async (row) => {
    try { return await forexChart(row[0], '1d', false); } catch (e) { return null; }
  }));
  return part.filter((it) => it);
}

async function forexRoute(req, res, url) {
  const wanted = forexCode(url.searchParams.get('symbol'));
  const rawRange = String(url.searchParams.get('range') || '1d');
  const range = FOREX_RANGES[rawRange] ? rawRange : '1d';
  if (url.searchParams.get('symbol') && !wanted) {
    sendMarket(res, { error: 'That is not a currency pair. Try EURUSD, GBPUSD, USDJPY, AUDUSD, USDCAD, USDCHF, NZDUSD, EURGBP, EURJPY, GBPJPY, XAUUSD or DXY — or any pair like USDSEK.' }, 400);
    return;
  }
  if (wanted) {
    const withList = url.searchParams.get('watchlist') === '1';
    const [chartRes, list] = await Promise.all([
      forexChart(wanted, range, true).then((item) => item, () => null),
      withList ? forexList() : Promise.resolve(null)
    ]);
    const listed = list && list.length ? list : null;
    if (!chartRes && !listed) {
      sendMarket(res, { error: 'The forex feed did not answer just now. Try again in a minute.' }, 502);
      return;
    }
    const body = { updated: Date.now(), source: 'Yahoo Finance', range: range };
    if (chartRes) body.item = chartRes;
    else body.chartError = 'The chart did not answer just now. Tap Refresh to try again.';
    if (listed) { body.items = listed; body.partial = listed.length < FOREX_ROWS.length; }
    sendMarket(res, body);
    return;
  }
  const items = await forexList();
  if (items.length) {
    sendMarket(res, { updated: Date.now(), source: 'Yahoo Finance', range: '1d', partial: items.length < FOREX_ROWS.length, items: items });
    return;
  }
  sendMarket(res, { error: 'The forex feed did not answer just now. Try again in a minute.' }, 502);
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

/* Compressed text bodies are made once per file version and kept in memory:
   brotli first (smallest), gzip as the fallback, and both are reused. */
const COMPRESSED = new Map();

function packBody(file, s, accept) {
  const wantsBr = /\bbr\b/.test(accept);
  const wantsGz = /\bgzip\b/.test(accept);
  if (!wantsBr && !wantsGz) return Promise.resolve(null);
  const key = file + ':' + s.size + ':' + Math.round(s.mtimeMs);
  const hit = COMPRESSED.get(key);
  if (hit && (!wantsBr || hit.br) && (!wantsGz || hit.gz)) return Promise.resolve(hit);
  return readFile(file).then((raw) => {
    const out = hit || { br: null, gz: null };
    if (wantsBr && !out.br) {
      out.br = brotliCompressSync(raw, { params: {
        [zlibConstants.BROTLI_PARAM_QUALITY]: 9,
        [zlibConstants.BROTLI_PARAM_SIZE_HINT]: raw.length
      } });
    }
    if (wantsGz && !out.gz) out.gz = gzipSync(raw, { level: 9 });
    if (COMPRESSED.size > 400) COMPRESSED.clear();
    COMPRESSED.set(key, out);
    return out;
  });
}

function streamFile(file, res) {
  const s = createReadStream(file);
  s.on('error', () => { try { res.end(); } catch (e) { /* ignore */ } });
  s.pipe(res);
}

async function serveFile(req, res, file, s, ext) {
  const head = req.method === 'HEAD';
  const type = TYPES[ext] || 'application/octet-stream';
  const etag = 'W/"' + s.size.toString(16) + '-' + Math.round(s.mtimeMs).toString(16) + '"';
  const headers = {
    ...SECURITY,
    'content-type': type,
    'cache-control': CACHE[ext] || 'public, max-age=0, must-revalidate',
    etag: etag,
    vary: 'Accept-Encoding',
    'last-modified': s.mtime.toUTCString()
  };
  const inm = String(req.headers['if-none-match'] || '');
  if (inm && inm.split(/\s*,\s*/).indexOf(etag) > -1) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  if (head || !GZIP.has(ext)) {
    headers['content-length'] = String(s.size);
    res.writeHead(200, headers);
    if (head) { res.end(); return; }
    streamFile(file, res);
    return;
  }
  try {
    const packed = await packBody(file, s, String(req.headers['accept-encoding'] || ''));
    const body = packed && packed.br ? packed.br : packed && packed.gz ? packed.gz : null;
    if (body) {
      headers['content-encoding'] = packed.br ? 'br' : 'gzip';
      headers['content-length'] = String(body.length);
      res.writeHead(200, headers);
      res.end(body);
      return;
    }
  } catch (e) { /* send the plain file if compression fails */ }
  headers['content-length'] = String(s.size);
  res.writeHead(200, headers);
  streamFile(file, res);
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
    streamFile(file, res);
  }).catch(() => {
    res.writeHead(404, { ...SECURITY, 'content-type': 'text/plain; charset=utf-8' });
    res.end(head ? undefined : 'Not found');
  });
}

const API = new Set(['/api/auth/me', '/api/auth/signup', '/api/auth/signin', '/api/auth/signout', '/api/love/state']);

/* ------------------------- background alerts (web push) -------------------------
   The bell's background alerts: a browser hands over an anonymous push address,
   it is kept in data/push.json, and a new headline on either wire is pushed to
   every subscribed device with no payload (the service worker fetches the
   newest story from /api/push?latest=1). No account, no email. */
const PUSH_FILE = path.join(DATA_DIR, 'push.json');
const pushStore = { subs: {}, vapid: null, seen: '', latest: null };
let pushSaving = Promise.resolve();

async function loadPush() {
  try {
    const raw = await readFile(PUSH_FILE, 'utf8');
    const p = JSON.parse(raw);
    if (p && typeof p === 'object') {
      pushStore.subs = p.subs && typeof p.subs === 'object' ? p.subs : {};
      pushStore.vapid = p.vapid || null;
      pushStore.seen = typeof p.seen === 'string' ? p.seen : '';
      pushStore.latest = p.latest && p.latest.title && p.latest.url ? p.latest : null;
    }
  } catch (e) { /* first run */ }
}

function savePush() {
  const data = JSON.stringify(pushStore, null, 1);
  pushSaving = pushSaving.then(async () => {
    try {
      await mkdir(DATA_DIR, { recursive: true });
      await writeFile(PUSH_FILE + '.tmp', data, { mode: 0o600 });
      await rename(PUSH_FILE + '.tmp', PUSH_FILE);
    } catch (e) { /* ignore disk errors */ }
  });
  return pushSaving;
}

const pushMeta = {
  get: async (k) => (k === 'vapid' ? pushStore.vapid : null),
  set: async (k, v) => { if (k === 'vapid') { pushStore.vapid = v; await savePush(); } }
};

const newestStory = async () => {
  for (const [file, base] of [['dancehall.json', '/dancehall/'], ['news.json', '/news/']]) {
    try {
      const data = JSON.parse(await readFile(path.join(ROOT, file), 'utf8'));
      const list = data.items || [];
      const it = list.find((x) => x && x.post && x.title && !x.promo) || list.find((x) => x && x.post && x.title);
      if (!it) continue;
      return {
        id: String(it.post) + '|' + String(it.title),
        title: it.title,
        body: (it.excerpt || '').slice(0, 140) || (it.source ? it.source + ' on Tube Media' : 'A new story is on Tube Media.'),
        url: base + String(it.post).replace(/^\/+/, '')
      };
    } catch (e) { /* try the next wire */ }
  }
  return { id: '', title: 'Tube Media', body: 'A new story is on Tube Media.', url: '/' };
};

async function sendToAll() {
  const jwk = await ensureKeys(pushMeta);
  let sent = 0;
  let gone = 0;
  const subs = Object.values(pushStore.subs);
  for (const s of subs) {
    try {
      const status = await sendPush(s, jwk);
      if (status >= 200 && status < 300) sent += 1;
      else if (status === 404 || status === 410) { gone += 1; delete pushStore.subs[String(s.endpoint)]; }
    } catch (e) { /* keep the subscription for the next send */ }
  }
  if (gone) await savePush();
  return { sent: sent, gone: gone, total: subs.length };
}

async function pushRoute(req, res, url) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (url.searchParams.get('latest')) {
      /* the alert the last send announced when there was one, otherwise the
         newest story on the wires */
      if (pushStore.latest && pushStore.latest.title && pushStore.latest.url) {
        sendJson(res, pushStore.latest);
        return;
      }
      const s = await newestStory();
      sendJson(res, { title: s.title, body: s.body, url: s.url });
      return;
    }
    const jwk = await ensureKeys(pushMeta);
    sendJson(res, { key: publicKeyOf(jwk), ready: true, count: Object.keys(pushStore.subs).length });
    return;
  }
  const body = (await readJson(req)) || {};
  if (body.subscription && body.subscription.endpoint) {
    const s = body.subscription;
    if (!s.keys || !s.keys.auth || !s.keys.p256dh) { sendJson(res, { error: 'A subscription needs endpoint and keys' }, 400); return; }
    pushStore.subs[String(s.endpoint)] = s;
    await savePush();
    sendJson(res, { ok: true, count: Object.keys(pushStore.subs).length });
    return;
  }
  if (body.unsubscribe || body.endpoint) {
    delete pushStore.subs[String(body.unsubscribe || body.endpoint)];
    await savePush();
    sendJson(res, { ok: true, count: Object.keys(pushStore.subs).length });
    return;
  }
  if (body.notify) {
    /* a shared key when one is set, or a GitHub Actions ID token from a
       workflow of this repository */
    const want = process.env.PUSH_SEND_KEY || '';
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    let allowed = !want || req.headers['x-push-key'] === want;
    if (!allowed && bearer) allowed = await verifyActionToken(bearer);
    if (!allowed) { sendJson(res, { error: 'Forbidden' }, 403); return; }
    /* a sender may name the alert (the weekly chart recap, say); without one
       the newest story on the wires is announced */
    const named = body.title && body.url
      ? {
        id: 'custom|' + String(body.url) + '|' + String(body.title),
        title: String(body.title),
        body: String(body.body || 'New on Tube Media.'),
        url: String(body.url)
      }
      : null;
    const newest = named || await newestStory();
    if (newest.id && newest.id === pushStore.seen) {
      sendJson(res, { ok: true, skipped: true, sent: 0, gone: 0, total: Object.keys(pushStore.subs).length });
      return;
    }
    if (newest.id) {
      pushStore.seen = newest.id;
      pushStore.latest = { title: newest.title, body: newest.body, url: newest.url };
      await savePush();
    }
    const out = await sendToAll();
    sendJson(res, { ok: true, sent: out.sent, gone: out.gone, total: out.total });
    return;
  }
  sendJson(res, { error: 'Send a subscription or notify:true' }, 400);
}

/* ------------------------- the reader poll (Artist 100) -------------------------
   One vote per visitor per day for a favourite artist, counted per week (the
   week starts on Monday, UTC), kept in data/votes.json as
   { weeks: { "YYYY-MM-DD": { slug: n } }, log: { "day|ip": slug } }. The address
   is hashed and never stored in the clear. */
const VOTE_FILE = path.join(DATA_DIR, 'votes.json');
const voteStore = { weeks: {}, log: {} };
let voteSaving = Promise.resolve();

async function loadVotes() {
  try {
    const p = JSON.parse(await readFile(VOTE_FILE, 'utf8'));
    if (p && typeof p === 'object') {
      voteStore.log = p.log && typeof p.log === 'object' ? p.log : {};
      if (p.weeks && typeof p.weeks === 'object') {
        voteStore.weeks = p.weeks;
      } else if (p.counts && typeof p.counts === 'object') {
        /* an older file kept one running total: it becomes this week's votes */
        voteStore.weeks = {};
        voteStore.weeks[weekStartOf(new Date())] = p.counts;
      }
    }
  } catch (e) { /* first run */ }
}

function saveVotes() {
  const data = JSON.stringify(voteStore, null, 1);
  voteSaving = voteSaving.then(async () => {
    try {
      await mkdir(DATA_DIR, { recursive: true });
      await writeFile(VOTE_FILE + '.tmp', data, { mode: 0o600 });
      await rename(VOTE_FILE + '.tmp', VOTE_FILE);
    } catch (e) { /* ignore disk errors */ }
  });
  return voteSaving;
}

async function voteTally(week) {
  const counts = voteStore.weeks[week] || {};
  const names = {};
  try {
    const chart = JSON.parse(await readFile(path.join(ROOT, 'dancehall', 'artists.json'), 'utf8'));
    for (const r of chart.rows || []) {
      const slug = r[7] || String(r[2] || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      if (slug) names[slug] = String(r[2] || '');
    }
  } catch (e) { /* names optional */ }
  const top = Object.entries(counts)
    .map(([slug, n]) => ({ slug, name: names[slug] || String(slug).replace(/-/g, ' '), n: Number(n) || 0 }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n || a.slug.localeCompare(b.slug))
    .slice(0, 20);
  const total = Object.values(counts).reduce((s, n) => s + (Number(n) || 0), 0);
  return { ok: true, week: week, total: total, top: top };
}

async function voteRoute(req, res) {
  const week = weekStartOf(new Date());
  if (req.method === 'GET' || req.method === 'HEAD') {
    sendJson(res, await voteTally(week));
    return;
  }
  if (req.method !== 'POST') { sendJson(res, { error: 'Method not allowed' }, 405); return; }
  const body = (await readJson(req)) || {};
  const slug = String(body.slug || '').toLowerCase();
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) { sendJson(res, { error: 'Send the artist as { slug }' }, 400); return; }
  const day = new Date().toISOString().slice(0, 10);
  const ip = createHash('sha256').update('tm-vote|' + (req.socket.remoteAddress || 'unknown')).digest('hex').slice(0, 16);
  const key = day + '|' + ip;
  let counted = false;
  if (!voteStore.log[key]) {
    voteStore.log[key] = slug;
    if (!voteStore.weeks[week]) voteStore.weeks[week] = {};
    voteStore.weeks[week][slug] = (Number(voteStore.weeks[week][slug]) || 0) + 1;
    counted = true;
    await saveVotes();
  }
  sendJson(res, Object.assign({ counted: counted }, await voteTally(week)));
}

/* ------------------------- web search (/api/websearch) -------------------------
   The same route the live site serves: the public search results read out as
   plain links, with nothing stored. */
async function websearchRoute(req, res) {
  if (req.method !== 'POST') { sendJson(res, { ok: false, error: 'Use POST with { q }' }, 405); return; }
  const body = (await readJson(req)) || {};
  const q = String(body.q || '').trim().slice(0, 200);
  if (!q) { sendJson(res, { ok: false, error: 'Type something to search for first.' }, 400); return; }
  const diag = [];
  const results = await webSearch(q, 12, diag);
  sendJson(res, { ok: true, q: q, results: results, diag: diag.join(' ') });
}

/* ------------------------- AI draft (/api/ai) -------------------------
   The same route the live site serves: the AI analyzer's prompt drafted with
   an OpenAI-compatible chat API when AI_API_KEY is set. With no key it answers
   503 and the page says so. */
async function aiRoute(req, res) {
  if (req.method !== 'POST') { sendJson(res, { ok: false, error: 'Use POST with { prompt }' }, 405); return; }
  const body = (await readJson(req)) || {};
  const prompt = String(body.prompt || '').trim().slice(0, 6000);
  if (!prompt) { sendJson(res, { ok: false, error: 'Send the prompt to draft.' }, 400); return; }
  const key = String(process.env.AI_API_KEY || '').trim();
  if (!key) {
    sendJson(res, { ok: false, error: 'The AI drafter is not switched on yet — the site owner has not entered an API key.' }, 503);
    return;
  }
  const base = String(process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = String(process.env.AI_MODEL || 'gpt-4o-mini');
  try {
    const r = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: model,
        temperature: 0.6,
        max_tokens: 520,
        messages: [
          { role: 'system', content: 'You are a plain-spoken creator-economy writing assistant for Tube Media. Be concrete and honest, never invent statistics, and keep the reply under 250 words.' },
          { role: 'user', content: prompt }
        ]
      })
    });
    let data = null;
    try { data = await r.json(); } catch (err) { data = null; }
    if (!r.ok || !data) {
      const msg = data && data.error && data.error.message ? data.error.message : 'The AI service did not answer right now.';
      sendJson(res, { ok: false, error: msg }, 502);
      return;
    }
    const text = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content
      ? String(data.choices[0].message.content).trim()
      : '';
    if (!text) { sendJson(res, { ok: false, error: 'The AI service sent an empty answer. Try again.' }, 502); return; }
    sendJson(res, { ok: true, text: text });
  } catch (err) {
    sendJson(res, { ok: false, error: 'The AI service could not be reached. Try again in a moment.' }, 502);
  }
}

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
  if (url.pathname === '/api/media') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { sendJson(res, { error: 'Use GET.' }, 405); return; }
    mediaRoute(req, res, url).catch(() => {
      try { sendJson(res, { error: 'The media service failed.' }, 500); } catch (e) { /* ignore */ }
    });
    return;
  }
  if (url.pathname === '/api/market') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { sendMarket(res, { error: 'Use GET.' }, 405); return; }
    marketRoute(req, res, url).catch(() => sendMarket(res, { error: 'The market feed failed to answer.' }, 502));
    return;
  }
  if (url.pathname === '/api/forex') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { sendMarket(res, { error: 'Use GET.' }, 405); return; }
    forexRoute(req, res, url).catch(() => sendMarket(res, { error: 'The forex feed failed to answer.' }, 502));
    return;
  }
  if (API.has(url.pathname)) {
    authRoute(req, res, url).then((handled) => {
      if (!handled) sendJson(res, { error: 'Not found.' }, 404);
    }).catch(() => sendJson(res, { error: 'The account service failed.' }, 500));
    return;
  }
  if (url.pathname === '/api/push') {
    pushRoute(req, res, url).catch(() => {
      try { sendJson(res, { error: 'The push service failed.' }, 500); } catch (e) { /* ignore */ }
    });
    return;
  }
  if (url.pathname === '/api/websearch') {
    websearchRoute(req, res).catch(() => {
      try { sendJson(res, { ok: false, error: 'The search failed to answer. Try again in a moment.' }, 500); } catch (e) { /* ignore */ }
    });
    return;
  }
  if (url.pathname === '/api/ai') {
    aiRoute(req, res).catch(() => {
      try { sendJson(res, { ok: false, error: 'The AI service failed.' }, 500); } catch (e) { /* ignore */ }
    });
    return;
  }
  if (url.pathname === '/api/vote') {
    voteRoute(req, res).catch(() => {
      try { sendJson(res, { error: 'The vote service failed.' }, 500); } catch (e) { /* ignore */ }
    });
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

loadDb().then(() => loadPush()).then(() => loadVotes()).then(() => {
  server.listen(PORT, HOST, () => {
    console.log('Tube Media on http://' + HOST + ':' + PORT + ' — accounts at /api/auth, flights at /api/flights, media at /api/media, market at /api/market, forex at /api/forex, alerts at /api/push');
  });
  /* a new headline on either wire goes out to subscribed devices; the first
     check only records what is already there */
  const watchStories = async () => {
    try {
      if (!Object.keys(pushStore.subs).length) return;
      const s = await newestStory();
      if (!s.id || s.id === pushStore.seen) return;
      const first = !pushStore.seen;
      pushStore.seen = s.id;
      pushStore.latest = { title: s.title, body: s.body, url: s.url };
      await savePush();
      if (!first) await sendToAll();
    } catch (e) { /* leave it for the next pass */ }
  };
  setTimeout(watchStories, 6000);
  setInterval(watchStories, 240000);
});
