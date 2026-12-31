/* Writes the saved market and forex numbers into the market and forex pages as
   plain text, between the <!-- mk-today --> / <!-- /mk-today --> and
   <!-- fx-today --> / <!-- /fx-today --> markers, so a search crawler — and a
   reader with scripts off — sees the prices themselves rather than
   "Loading the market…". The page's live quotes still sit on top.

   Runs from .github/workflows/market.yml and forex.yml right after the snapshot
   is fetched, before the commit, so the page and the snapshot always match.
   Usage: node scripts/build-today.mjs */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* a snapshot older than this is called saved, not today */
const STALE = 6 * 3600 * 1000;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, d) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
};
const money = (v, d) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d });
};
const pct = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n).toFixed(2) + '%';
};
const tone = (v) => {
  const n = Number(v);
  return n > 0 ? ' class="mk-up"' : n < 0 ? ' class="mk-down"' : '';
};
const stamp = (ms) => new Date(ms).toLocaleString('en-US', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York'
}) + ' ET';

/* the one line that says where these numbers came from, and when */
const when = (saved, stale) => (stale
  ? 'The live feed has not answered since; these are the last saved prices from '
  : 'Delayed quotes saved at ')
  + '<time datetime="' + new Date(saved).toISOString() + '">' + esc(stamp(saved)) + '</time>.'
  + ' The quotes above refresh every 60 seconds while the page is open.';

const table = (head, rows) => '<div class="table-wrap">\n          <table>\n'
  + '            <thead><tr><th>' + head.join('</th><th>') + '</th></tr></thead>\n'
  + '            <tbody>\n              ' + rows.join('\n              ') + '\n            </tbody>\n'
  + '          </table>\n        </div>';

const marketBlock = (s) => {
  const items = Array.isArray(s.items) ? s.items.filter((it) => it && it.symbol && Number.isFinite(Number(it.price))) : [];
  const saved = Number(s.saved) || 0;
  if (!items.length || !saved) return '';
  const stale = Date.now() - saved > STALE;
  const rows = items.map((it) => '<tr><td><strong>' + esc(String(it.symbol).replace(/^\^/, '')) + '</strong> '
    + esc(it.name || '') + '</td><td>' + money(it.price) + '</td><td' + tone(it.changePct) + '>' + pct(it.changePct) + '</td></tr>');
  /* what actually moved today, straight from the heat map's large caps */
  const heat = s.heat && Array.isArray(s.heat.stocks)
    ? s.heat.stocks.filter((x) => x && x.s && Number.isFinite(Number(x.c)) && Number.isFinite(Number(x.p)))
    : [];
  let moved = '';
  if (heat.length > 1) {
    const sorted = heat.slice().sort((a, b) => Number(b.c) - Number(a.c));
    const up = sorted[0], down = sorted[sorted.length - 1];
    const name = (x) => esc(x.n || x.s) + ' (' + esc(x.s) + ')';
    moved = '<h2>What moved most today</h2>\n        <p><strong>' + name(up) + '</strong> ' + money(up.p) + ' '
      + pct(up.c) + ' at the top and <strong>' + name(down) + '</strong> ' + money(down.p) + ' ' + pct(down.c)
      + ' at the bottom — the biggest gain and the biggest fall among the large caps in the <a href="#mh-stage">heat map</a>.</p>';
  }
  return [
    '<h2>Market today</h2>',
    '        <p>' + when(saved, stale) + '</p>',
    '        ' + table(['Ticker', 'Last', 'Today'], rows),
    moved
  ].filter(Boolean).join('\n        ');
};

const forexBlock = (s) => {
  const items = Array.isArray(s.items) ? s.items.filter((it) => it && it.name && Number.isFinite(Number(it.price))) : [];
  const saved = Number(s.saved) || 0;
  if (!items.length || !saved) return '';
  const stale = Date.now() - saved > STALE;
  const rows = items.map((it) => {
    const d = it.digits == null ? 4 : Number(it.digits);
    return '<tr><td><strong>' + esc(it.name) + '</strong> ' + esc(it.label || '') + '</td><td>'
      + num(it.price, d) + '</td><td' + tone(it.changePct) + '>' + pct(it.changePct) + '</td></tr>';
  });
  let moved = '';
  if (items.length > 1) {
    const sorted = items.slice().sort((a, b) => Number(b.changePct) - Number(a.changePct));
    const up = sorted[0], down = sorted[sorted.length - 1];
    moved = '<h2>What moved most today</h2>\n        <p><strong>' + esc(up.name) + '</strong> '
      + pct(up.changePct) + ' at the top and <strong>' + esc(down.name) + '</strong> ' + pct(down.changePct)
      + ' at the bottom — the biggest rise and the biggest fall among the pairs, gold and the dollar index on this board.</p>';
  }
  const lead = stale
    ? 'The live feed has not answered since; these are the last saved rates from '
    : 'Delayed rates saved at ';
  return [
    '<h2>Rates today</h2>',
    '        <p>' + lead + '<time datetime="' + new Date(saved).toISOString() + '">' + esc(stamp(saved)) + '</time>.'
      + ' The rates above refresh while the page is open.</p>',
    '        ' + table(['Pair', 'Rate', 'Today'], rows),
    moved
  ].filter(Boolean).join('\n        ');
};

const swap = async (file, open, close, block) => {
  const from = path.join(ROOT, file);
  let html = '';
  try {
    html = await readFile(from, 'utf8');
  } catch (e) {
    console.error(file + ': ' + e.message);
    return 0;
  }
  const a = html.indexOf(open);
  const b = html.indexOf(close);
  if (a < 0 || b < a) {
    console.error(file + ': no ' + open + ' markers — left as it was.');
    return 0;
  }
  if (!block) {
    console.log(file + ': no numbers came back — left as it was.');
    return 0;
  }
  const next = html.slice(0, a + open.length) + '\n        ' + block + '\n        ' + html.slice(b);
  if (next === html) {
    console.log(file + ': already up to date.');
    return 0;
  }
  await writeFile(from, next);
  console.log(file + ': wrote today\'s numbers.');
  return 1;
};

const readJson = async (file) => {
  try {
    return JSON.parse(await readFile(path.join(ROOT, file), 'utf8'));
  } catch (e) {
    console.error(file + ': ' + e.message);
    return null;
  }
};

/* the sitemap's lastmod for a page that was just written, so Google sees the
   page changed today without anyone editing the sitemap by hand */
const touchSitemap = async (relPath) => {
  const file = path.join(ROOT, 'sitemap.xml');
  let xml = '';
  try {
    xml = await readFile(file, 'utf8');
  } catch (e) {
    return;
  }
  /* the sitemap names the clean address Cloudflare Pages serves the page at */
  const cleanPath = '/' + String(relPath).replace(/(^|\/)index\.html$/i, '$1').replace(/\.html$/i, '');
  const loc = '(<loc>https://youtubemedia\\.com' + cleanPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</loc>\\s*<lastmod>)(\\d{4}-\\d{2}-\\d{2})(</lastmod>)';
  const day = new Date().toISOString().slice(0, 10);
  const next = xml.replace(new RegExp(loc), (m, a, d, b) => a + day + b);
  if (next !== xml) {
    await writeFile(file, next);
    console.log('sitemap.xml: lastmod for ' + relPath + ' set to ' + day + '.');
  }
};

let changed = 0;
/* a bot run writes only its own page: market.yml runs it with "market" and
   forex.yml with "forex", so the two jobs never edit the same file and their
   commits do not collide */
const only = process.argv.slice(2).filter((a) => a === 'market' || a === 'forex');
const want = (name) => (only.length ? only.indexOf(name) > -1 : true);
if (want('market')) {
  const market = await readJson('market/snapshot.json');
  if (market && await swap('market/index.html', '<!-- mk-today -->', '<!-- /mk-today -->', marketBlock(market))) {
    changed += 1;
    await touchSitemap('market/index.html');
  }
}
if (want('forex')) {
  const forex = await readJson('forex/snapshot.json');
  if (forex && await swap('forex/index.html', '<!-- fx-today -->', '<!-- /fx-today -->', forexBlock(forex))) {
    changed += 1;
    await touchSitemap('forex/index.html');
  }
}
console.log('Done: ' + changed + ' page(s) written.');
