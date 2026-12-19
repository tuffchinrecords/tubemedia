/* Tube Media Love — real accounts, real likes and a real chat, kept in D1.
   A peer id is an opaque 16-character hash of an email, so the page never
   sees another member's email address. */
import { cleanEmail, sha256Hex } from './accounts.js';

const TABLES = [
  'CREATE TABLE IF NOT EXISTS love_likes (a TEXT NOT NULL, b TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (a, b))',
  'CREATE TABLE IF NOT EXISTS love_passes (a TEXT NOT NULL, b TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (a, b))',
  'CREATE TABLE IF NOT EXISTS love_blocks (a TEXT NOT NULL, b TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (a, b))',
  'CREATE TABLE IF NOT EXISTS love_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, a TEXT NOT NULL, b TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0)'
];
let ready = null;
export function ensure(db) {
  if (!ready) {
    ready = Promise.all(TABLES.map((s) => db.prepare(s).run())).catch((e) => { ready = null; throw e; });
  }
  return ready;
}

export const peerId = async (email) => (await sha256Hex('love-peer:' + cleanEmail(email))).slice(0, 16);

/* every account that filled in a Love profile, with its peer id */
export async function allPeers(db) {
  const rows = await db.prepare('SELECT email, love FROM users WHERE love IS NOT NULL').all();
  const out = [];
  for (const r of (rows && rows.results ? rows.results : [])) {
    const email = cleanEmail(r.email);
    let s = null;
    try { s = JSON.parse(r.love); } catch (e) { s = null; }
    const p = s && s.profile;
    if (!p || !p.name || !Number.isFinite(Number(p.age))) continue;
    out.push({ email: email, id: await peerId(email), p: p });
  }
  return out;
}

export async function resolvePeer(db, pid) {
  const id = String(pid || '').trim().toLowerCase();
  if (!/^[0-9a-f]{16}$/.test(id)) return null;
  const all = await allPeers(db);
  const hit = all.find((x) => x.id === id);
  return hit ? hit.email : null;
}

/* who liked, passed and blocked whom, as sets of emails */
export async function edges(db, me) {
  const one = async (sql, arg) => {
    const r = await db.prepare(sql).bind(arg).all();
    return new Set((r && r.results ? r.results : []).map((x) => cleanEmail(x.x || x.a || x.b)));
  };
  const [liked, passed, blocked, likedBy, blockedBy] = await Promise.all([
    one('SELECT b AS x FROM love_likes WHERE a = ?', me),
    one('SELECT b AS x FROM love_passes WHERE a = ?', me),
    one('SELECT b AS x FROM love_blocks WHERE a = ?', me),
    one('SELECT a AS x FROM love_likes WHERE b = ?', me),
    one('SELECT a AS x FROM love_blocks WHERE b = ?', me)
  ]);
  return { liked: liked, passed: passed, blocked: blocked, likedBy: likedBy, blockedBy: blockedBy };
}

/* the people to show: everyone else with a profile, with how you stand */
export async function peopleOf(db, me) {
  const peers = await allPeers(db);
  const e = await edges(db, me);
  const un = await db.prepare('SELECT a, COUNT(*) AS n FROM love_messages WHERE b = ? AND seen = 0 GROUP BY a').bind(me).all();
  const unread = {};
  for (const x of (un && un.results ? un.results : [])) unread[cleanEmail(x.a)] = Number(x.n);
  const lastRows = await db.prepare('SELECT a, b, text, at FROM love_messages WHERE a = ? OR b = ? ORDER BY id DESC').bind(me, me).all();
  const last = {};
  for (const m of (lastRows && lastRows.results ? lastRows.results : [])) {
    const o = cleanEmail(m.a) === me ? cleanEmail(m.b) : cleanEmail(m.a);
    if (!last[o]) last[o] = { text: String(m.text).slice(0, 140), at: Number(m.at), from: cleanEmail(m.a) === me ? 'me' : 'them' };
  }
  const people = [];
  for (const x of peers) {
    if (x.email === me) continue;
    if (e.blocked.has(x.email) || e.blockedBy.has(x.email)) continue;
    if (e.passed.has(x.email)) continue;
    const p = x.p;
    people.push({
      id: x.id, name: String(p.name || '').slice(0, 24), age: Number(p.age), city: String(p.city || '').slice(0, 80),
      looking: String(p.looking || 'chat').slice(0, 16), bio: String(p.bio || '').slice(0, 140),
      interests: Array.isArray(p.interests) ? p.interests.slice(0, 8).map((i) => String(i).slice(0, 24)) : [],
      liked: e.liked.has(x.email), likedBy: e.likedBy.has(x.email),
      matched: e.liked.has(x.email) && e.likedBy.has(x.email),
      unread: unread[x.email] || 0, last: last[x.email] || null
    });
  }
  return { people: people, matched: people.filter((p) => p.matched).length };
}
