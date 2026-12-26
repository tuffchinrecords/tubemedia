/* Keeps the Artist 100 chart on the dancehall pages current, and keeps the
   TuffChin Records page stocked with the label's latest releases.

   Run by .github/workflows/artists.yml every day. What it does:
     1. reads the weekly Artist 100 chart and takes each artist's rank, real
        name, last week, peak and weeks on chart;
     2. keeps the existing hometown and Wikipedia note for every artist it
        already knows, and asks Wikipedia for a one-line summary of any new one;
     3. writes dancehall/artists.json and rewrites the chart on dancehall/index.html
        (top ten) and dancehall/artist-100.html (all hundred) between their markers;
     4. takes the TuffChin Records videos from dancehall.json and rewrites the
        release list on dancehall/tuffchin.html between its markers.

   Usage: node scripts/fetch-artists.mjs   (also works with --dry, which prints
   what it found and writes nothing) */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry');
const UA = 'TubeMediaChartBot/1.0 (+https://youtubemedia.com/dancehall/artist-100.html)';
const CHART_URL = 'https://www.dancehallmag.com/top-100-artist';

const decode = (s) => String(s || '')
  .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (m, d) => String.fromCharCode(parseInt(d, 16)))
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&');
const clean = (s) => decode(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const get = async (url, accept) => {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: accept || 'text/html,application/xhtml+xml' } });
  if (!r.ok) throw new Error(url + ' → ' + r.status);
  return r.text();
};

/* ---------------- read the chart ---------------- */
const html = await get(CHART_URL);
const weekMatch = html.match(/Week of\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/);
const week = weekMatch ? 'Week of ' + weekMatch[1] : 'This week';

const parts = html.split(/(?=<div class="artist-project-chart__(?:featured-)?row\b)/);
const rows = [];
const seen = new Set();
for (const part of parts) {
  const slugM = part.match(/href="https:\/\/www\.dancehallmag\.com\/artists\/([a-z0-9-]+)"/i);
  const nameM = part.match(/artist-(?:project-chart__artist-name|project-chart__featured-info)[\s\S]{0,160}?<a[^>]*>\s*([^<]+?)\s*<\/a>/)
    || part.match(/<a href="https:\/\/www\.dancehallmag\.com\/artists\/[^"]+"[^>]*>\s*([^<]+?)\s*<\/a>/);
  if (!slugM || !nameM) continue;
  const slug = slugM[1].toLowerCase();
  if (seen.has(slug)) continue;
  const rankM = part.match(/artist-project-chart__(?:featured-)?rank[^>]*>\s*(\d+)/);
  const lwM = part.match(/<span>\s*LW\s*<\/span>\s*<strong>\s*([^<]+?)\s*<\/strong>/);
  const pkM = part.match(/<span>\s*PEAK\s*<\/span>\s*<strong>\s*([^<]+?)\s*<\/strong>/);
  const wkM = part.match(/<span>\s*WEEKS\s*<\/span>\s*<strong>\s*([^<]+?)\s*<\/strong>/);
  const realM = part.match(/<p[^>]*>\s*([^<]+?)\s*<\/p>/);
  if (!rankM) continue;
  seen.add(slug);
  rows.push({
    rank: Number(rankM[1]),
    move: 0,
    name: clean(nameM[1]),
    real: realM ? clean(realM[1]) : '',
    town: '',
    peak: pkM ? Number(clean(pkM[1])) || Number(rankM[1]) : Number(rankM[1]),
    weeks: wkM ? Number(clean(wkM[1])) || 1 : 1,
    lw: lwM ? Number(clean(lwM[1])) || 0 : 0,
    slug: slug,
    class: (part.match(/artist-project-chart__movement--([a-z]+)/) || [])[1] || 'same'
  });
}
rows.sort((a, b) => a.rank - b.rank);
if (rows.length < 50) throw new Error('Only ' + rows.length + ' chart rows found — the page layout may have changed');

/* ---------------- keep what we knew, ask Wikipedia for the rest ---------------- */
const jsonPath = path.join(ROOT, 'dancehall/artists.json');
let prev = { rows: [], wiki: {}, week: '' };
try { prev = JSON.parse(await readFile(jsonPath, 'utf8')); } catch (e) { /* first run */ }
const prevBySlug = new Map((prev.rows || []).map((r) => [r[7], r]));
const wiki = Object.assign({}, prev.wiki || {});

for (const r of rows) {
  const old = prevBySlug.get(r.slug);
  if (old) {
    r.town = old[4] || '';
    if (r.lw && r.lw > 1) r.move = r.lw - r.rank;
    else if (old[1] === 'N') r.move = 'N';
    else if (r.move === 0 && old[0] && old[0] !== r.rank) r.move = old[0] - r.rank;
  } else {
    r.move = 'N';
  }
  if (r.class === 'new') r.move = 'N';
}

const needWiki = rows.filter((r) => !wiki[r.name]).map((r) => r.name);
for (let i = 0; i < needWiki.length; i += 18) {
  const batch = needWiki.slice(i, i + 18);
  const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&prop=extracts&exintro=1&exsentences=1&explaintext=1&redirects=1&titles=' + encodeURIComponent(batch.join('|'));
  try {
    const res = JSON.parse(await get(url, 'application/json'));
    for (const page of Object.values((res.query && res.query.pages) || {})) {
      if (page.missing !== undefined || !page.extract) continue;
      const title = page.title;
      const bio = clean(page.extract).split(/(?<=\.)\s/)[0].slice(0, 220);
      if (!bio) continue;
      const hit = batch.find((n) => n.toLowerCase() === String(title).toLowerCase().replace(/\s*\(.*\)$/, ''));
      if (hit) wiki[hit] = [title, bio];
    }
  } catch (e) { console.log('[artists] wikipedia lookup failed: ' + e.message); }
}

const out = {
  week: week,
  source: CHART_URL,
  about: 'The Artist 100 ranks dancehall and reggae artists by its own scoring: distribution data, expert input and fan votes. The rankings are the chart\'s; the row facts and one-line notes are from Wikipedia (CC BY-SA).',
  rows: rows.map((r) => [r.rank, r.move, r.name, r.real, r.town, r.peak, r.weeks, r.slug]),
  wiki: wiki
};

/* ---------------- the chart rows, as the pages show them ---------------- */
const moveTag = (m) => (m === 'N' ? '<span class="a100-move a100-move--new">NEW</span>'
  : m > 0 ? '<span class="a100-move a100-move--up">▲ ' + m + '</span>'
  : m < 0 ? '<span class="a100-move a100-move--down">▼ ' + Math.abs(m) + '</span>'
  : '<span class="a100-move a100-move--flat">—</span>');
const hrefOf = (r) => {
  const w = wiki[r.name];
  return w ? 'https://en.wikipedia.org/wiki/' + encodeURIComponent(w[0].replace(/ /g, '_'))
    : 'https://www.dancehallmag.com/artists/' + r.slug;
};
const metaOf = (r) => [r.real, r.town].filter(Boolean).join(' · ') + (r.real || r.town ? ' · ' : '') + 'peak ' + r.peak + ' · ' + r.weeks + ' week' + (r.weeks === 1 ? '' : 's') + ' on';
const rowShort = (r) => '        <li class="a100-row">\n'
  + '          <span class="a100-rank">' + r.rank + '</span>\n'
  + '          <div class="a100-body">\n'
  + '            <p class="a100-name"><a href="' + hrefOf(r) + '" target="_blank" rel="noopener">' + esc(r.name) + '</a>' + moveTag(r.move) + '</p>\n'
  + '            <p class="a100-meta">' + esc(metaOf(r)) + '</p>\n'
  + '          </div>\n'
  + '        </li>';
const rowLong = (r) => '<li class="a100-row"><span class="a100-rank">' + r.rank + '</span><div class="a100-body">'
  + '<p class="a100-name"><a href="' + hrefOf(r) + '" target="_blank" rel="noopener">' + esc(r.name) + '</a>' + moveTag(r.move) + '</p>'
  + '<p class="a100-meta">' + esc(metaOf(r)) + '</p>'
  + (wiki[r.name] && wiki[r.name][1] ? '<p class="a100-note">' + esc(wiki[r.name][1]) + '</p>' : '')
  + '</div></li>';

const between = (text, start, end, body) => {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a + start.length);
  if (a < 0 || b < 0) throw new Error('markers ' + start + ' missing');
  return text.slice(0, a + start.length) + '\n' + body + '\n' + text.slice(b);
};

/* ---------------- write the pages ---------------- */
const indexPath = path.join(ROOT, 'dancehall/index.html');
let indexHtml = await readFile(indexPath, 'utf8');
indexHtml = between(indexHtml, '<!-- a100:start -->', '<!-- a100:end -->', rows.slice(0, 10).map(rowShort).join('\n'));
indexHtml = indexHtml.replace(/<p class="form-note" id="a100-src">[^<]*<\/p>/,
  '<p class="form-note" id="a100-src">Rankings: Artist 100, ' + esc(week.replace(/^Week of /, 'week of ')) + '. Artist notes from Wikipedia, licensed CC BY-SA 4.0.</p>');

const postPath = path.join(ROOT, 'dancehall/artist-100.html');
let postHtml = await readFile(postPath, 'utf8');
postHtml = between(postHtml, '<!-- a100post:start -->', '<!-- a100post:end -->', rows.map(rowLong).join('\n'));
const weekText = week.replace(/^Week of\s+/i, '').trim();   /* "December 21, 2026" */
postHtml = postHtml.replace(/for the week of [A-Za-z]+ \d{1,2}, \d{4}/g, 'for the week of ' + weekText);
postHtml = postHtml.replace(/Rankings: Artist 100, week of [A-Za-z]+ \d{1,2}, \d{4}/, 'Rankings: Artist 100, week of ' + weekText);

/* ---------------- TuffChin Records releases ---------------- */
let feed = [];
try {
  const raw = JSON.parse(await readFile(path.join(ROOT, 'dancehall.json'), 'utf8'));
  feed = Array.isArray(raw) ? raw : (raw.items || []);
} catch (e) { feed = []; }
const tuff = feed.filter((it) => it && (it.promo || it.source === 'TuffChin Records')).slice(0, 12);
const chartNames = new Map(rows.map((r) => [r.name.toLowerCase(), r]));
const collabs = [];
for (const it of tuff) {
  const t = String(it.title || '');
  for (const [key, r] of chartNames) {
    const word = r.name.split('/')[0];
    if (word.length > 3 && t.toLowerCase().indexOf(word.toLowerCase()) >= 0 && collabs.indexOf(r.name) < 0) collabs.push(r.name + ' (No. ' + r.rank + ')');
  }
}
const tuffRows = tuff.map((it) => {
  const thumb = it.thumb ? String(it.thumb) : '';
  const src = /^https:\/\/images\.weserv\.nl\//.test(thumb)
    ? thumb.replace('&amp;', '&')
    : (thumb ? 'https://images.weserv.nl/?url=' + encodeURIComponent(thumb.replace(/^https?:\/\//, '')) + '&w=320&h=180&fit=cover&output=webp&q=66' : '');
  const img = src ? '<a class="tc-thumb" href="' + esc(it.link) + '" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true">'
    + '<img src="' + esc(src) + '" alt="' + esc(it.title) + '" width="320" height="180" loading="lazy" decoding="async"></a>' : '';
  return '<li class="tc-item">' + img + '<a class="tc-title" href="' + esc(it.link) + '" target="_blank" rel="noopener noreferrer">' + esc(it.title) + '</a></li>';
}).join('\n');
const collabLine = collabs.length
  ? 'On this week\'s Artist 100: ' + esc(collabs.slice(0, 6).join(', ')) + ' appear on TuffChin releases.'
  : '';

const tuffPath = path.join(ROOT, 'dancehall/tuffchin.html');
let tuffHtml = await readFile(tuffPath, 'utf8');
tuffHtml = between(tuffHtml, '<!-- tc:start -->', '<!-- tc:end -->', tuffRows);
tuffHtml = between(tuffHtml, '<!-- tcnote:start -->', '<!-- tcnote:end -->', collabLine);

/* ---------------- write everything ---------------- */
console.log('[artists] ' + week + ': ' + rows.length + ' artists, ' + Object.keys(wiki).length + ' with a Wikipedia note, ' + tuff.length + ' TuffChin videos');
if (DRY) {
  console.log(out.rows.slice(0, 5));
  process.exit(0);
}
/* one row per line, so the file stays small and the diffs stay readable */
const text = '{\n'
  + '  "week": ' + JSON.stringify(out.week) + ',\n'
  + '  "source": ' + JSON.stringify(out.source) + ',\n'
  + '  "about": ' + JSON.stringify(out.about) + ',\n'
  + '  "rows": [\n' + out.rows.map((r) => '    ' + JSON.stringify(r)).join(',\n') + '\n  ],\n'
  + '  "wiki": ' + JSON.stringify(out.wiki) + '\n'
  + '}\n';
JSON.parse(text);
await writeFile(jsonPath, text);
await writeFile(indexPath, indexHtml);
await writeFile(postPath, postHtml);
await writeFile(tuffPath, tuffHtml);
console.log('[artists] wrote artists.json, dancehall/index.html, dancehall/artist-100.html, dancehall/tuffchin.html');
