/* Shared helpers for the Tube Media email-account Pages Functions (Cloudflare D1).
   Same contract as the Node preview server's /api/auth and /api/love/state:
   cookie tm_session (HttpOnly, 30 days), PBKDF2-SHA256 passwords, JSON bodies.
   Needs a D1 database bound to the Pages project as DB (see d1/README.md). */

export const COOKIE = 'tm_session';
export const SESSION_DAYS = 30;
const ITER = 100000;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

export const json = (body, status, extra) => new Response(JSON.stringify(body), {
  status: status || 200,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...(extra || {})
  }
});

/* the bound D1 database: DB as the docs say, or any binding that is one, so a
   database bound under another name still switches the accounts on. A service
   binding answers for every method it is asked about, so it is skipped by its
   fetch method, which D1 has not got. */
export const dbOf = (context) => {
  const env = (context && context.env) || {};
  if (env.DB) return env.DB;
  for (const k of Object.keys(env)) {
    const v = env[k];
    if (v && typeof v.prepare === 'function' && typeof v.batch === 'function'
      && typeof v.exec === 'function' && typeof v.fetch !== 'function') return v;
  }
  return null;
};
export const notReady = () => json({ error: 'Accounts are not switched on here yet.' }, 503);

/* the account tables: the same ones as d1/schema.sql, made on first use so a
   fresh database works without pasting the schema into its console */
const TABLES = [
  'CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created INTEGER NOT NULL, love TEXT)',
  'CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, exp INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS sessions_email ON sessions (email)',
  'CREATE TABLE IF NOT EXISTS attempts (k TEXT PRIMARY KEY, n INTEGER NOT NULL, start INTEGER NOT NULL)'
];
let ready = null;
export function ensureAccounts(db) {
  if (!ready) {
    ready = Promise.all(TABLES.map((s) => db.prepare(s).run())).catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const hex = (buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');

const unhex = (s) => {
  const out = new Uint8Array(Math.floor(String(s).length / 2));
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(String(s).slice(i * 2, i * 2 + 2), 16);
  return out;
};

export const randomHex = (bytes) => hex(crypto.getRandomValues(new Uint8Array(bytes || 16)));

export const sha256Hex = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));

export async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unhex(saltHex), iterations: ITER, hash: 'SHA-256' }, key, 256);
  return hex(bits);
}

export const safeEqual = (a, b) => {
  const x = String(a || '');
  const y = String(b || '');
  if (!x.length || x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i += 1) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
};

export const cleanEmail = (v) => String(v || '').trim().toLowerCase();
export const emailOk = (email) => EMAIL_RE.test(email) && email.length <= 254;

export function checkPassword(pw) {
  const s = String(pw || '');
  if (s.length < 8) return 'Use a password of at least 8 characters.';
  if (s.length > 200) return 'That password is too long.';
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return 'Use at least one letter and one number in the password.';
  return '';
}

export function readCookies(request) {
  const out = {};
  String(request.headers.get('cookie') || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    if (!k) return;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch (e) { out[k] = ''; }
  });
  return out;
}

export const sessionCookie = (token) => COOKIE + '=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + (SESSION_DAYS * 86400) + '; Secure';
export const clearCookie = () => COOKIE + '=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Secure';

export async function readBody(request) {
  let text = '';
  try { text = await request.text(); } catch (e) { return null; }
  if (!text || text.length > 65536) return null;
  try { return JSON.parse(text); } catch (e) { return null; }
}

export async function currentUser(context) {
  const db = dbOf(context);
  if (!db) return null;
  const token = readCookies(context.request)[COOKIE];
  if (!token || !/^[0-9a-f]{32,128}$/i.test(token)) return null;
  await ensureAccounts(db);
  const th = await sha256Hex(token);
  const row = await db.prepare('SELECT u.email AS email, u.name AS name FROM sessions s JOIN users u ON u.email = s.email WHERE s.token_hash = ? AND s.exp > ?')
    .bind(th, Date.now()).first();
  return row ? { email: row.email, name: row.name } : null;
}

export async function startSession(context, email) {
  const db = dbOf(context);
  await ensureAccounts(db);
  const token = randomHex(32);
  const th = await sha256Hex(token);
  await db.prepare('INSERT INTO sessions (token_hash, email, exp) VALUES (?, ?, ?)')
    .bind(th, email, Date.now() + SESSION_DAYS * 86400000).run();
  return sessionCookie(token);
}

/* 12 tries in 10 minutes per ip + email, same as the Node server */
export async function tooManyTries(db, key) {
  await ensureAccounts(db);
  const now = Date.now();
  const row = await db.prepare('SELECT n, start FROM attempts WHERE k = ?').bind(key).first();
  if (!row || now - Number(row.start) > 600000) {
    await db.prepare('INSERT INTO attempts (k, n, start) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = 1, start = excluded.start')
      .bind(key, now).run();
    return false;
  }
  const n = Number(row.n) + 1;
  await db.prepare('UPDATE attempts SET n = ? WHERE k = ?').bind(n, key).run();
  return n > 12;
}

export const clientIp = (context) => {
  const h = context.request.headers;
  return String(h.get('cf-connecting-ip') || h.get('x-forwarded-for') || 'local').split(',')[0].trim();
};

const clampNum = (v, fb) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
};

/* Keep the saved Love data to the same shape and sizes the page uses */
export function cleanLoveState(s) {
  const out = { profile: null, liked: [], passed: [], matched: [], chats: {}, active: '' };
  if (!s || typeof s !== 'object') return out;
  if (s.profile && typeof s.profile === 'object') {
    const p = s.profile;
    out.profile = {
      name: String(p.name || '').slice(0, 24),
      age: clampNum(p.age, 0),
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
}
