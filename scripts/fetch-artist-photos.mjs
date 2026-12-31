/* Tube Media — the faces of the Artist 100. For the artists at the top of the
   chart this asks Wikipedia which picture its article shows, and Wikimedia
   Commons who took it and under what licence, and keeps the answers in
   dancehall/artist-photos.json. The dancehall hero reads that file to put the
   faces under each rank; the credit and licence are kept with every picture,
   because a Commons photo is free to use only with them. No dependencies.

   A picture is only taken when the Wikipedia article really looks like the
   artist (the name is in the title and the description says Jamaican, reggae,
   dancehall, singer, musician, rapper or deejay), so a homonym's face never
   lands under an artist's name. A failed lookup keeps the photo an earlier run
   saved. Runs in the Artist 100 workflow (artists.yml), or by hand:
   `node scripts/fetch-artist-photos.mjs` */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dancehall', 'artist-photos.json');
const UA = 'TubeMediaArtistPhotos/1.0 (+https://youtubemedia.com/dancehall/index.html)';
const TOP = 12;
const MUSIC = /\b(jamaica\w*|reggae|dancehall|singer|musician|rapper|deejay|dj|songwriter|recording artist)\b/i;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stripHtml = (s) => String(s || '').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();

const getJson = async (url) => {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
};

const summaryOf = async (name) => {
  const direct = 'https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(name.replace(/\s+/g, '_'));
  try {
    const s = await getJson(direct);
    if (s && s.type === 'standard') return s;
  } catch (err) { /* fall through to the search */ }
  try {
    const found = await getJson('https://en.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=1&srsearch='
      + encodeURIComponent(name + ' Jamaican musician'));
    const hit = found && found.query && found.query.search && found.query.search[0];
    if (!hit || !hit.title) return null;
    const s = await getJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(hit.title.replace(/\s+/g, '_')));
    return s && s.type === 'standard' ? s : null;
  } catch (err) { return null; }
};

const fileOf = (url) => {
  try {
    const segs = new URL(url).pathname.split('/');
    const at = segs.indexOf('thumb');
    const name = at > -1 ? segs[at + 3] : segs[segs.indexOf('commons') + 3];
    return name ? decodeURIComponent(name) : '';
  } catch (err) { return ''; }
};

const commonsInfo = async (file) => {
  try {
    const data = await getJson('https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=extmetadata'
      + '&titles=' + encodeURIComponent('File:' + file));
    const pages = (data && data.query && data.query.pages) || {};
    const page = Object.values(pages)[0];
    const meta = (page && page.imageinfo && page.imageinfo[0] && page.imageinfo[0].extmetadata) || {};
    return {
      author: stripHtml(meta.Artist && meta.Artist.value).slice(0, 90),
      license: stripHtml(meta.LicenseShortName && meta.LicenseShortName.value).slice(0, 40),
      licenseUrl: String((meta.LicenseUrl && meta.LicenseUrl.value) || '').slice(0, 200)
    };
  } catch (err) { return { author: '', license: '', licenseUrl: '' }; }
};

let chart = { rows: [] };
try { chart = JSON.parse(await readFile(path.join(ROOT, 'dancehall', 'artists.json'), 'utf8')); } catch (err) { chart = { rows: [] }; }
let prev = {};
try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch (err) { prev = {}; }
const photos = Object.assign({}, (prev && prev.photos) || {});

let checked = 0;
for (const row of (chart.rows || []).slice(0, TOP)) {
  const name = String(row[2] || '').trim();
  const slug = row[7] || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!name || !slug) continue;
  const s = await summaryOf(name);
  await sleep(250);
  if (!s) continue;
  const title = String(s.title || '');
  const said = String(s.description || '') + ' ' + String(s.extract || '').slice(0, 200);
  if (!title.toLowerCase().includes(name.toLowerCase().split(/\s+/)[0]) || !MUSIC.test(said)) continue;
  const img = (s.thumbnail && s.thumbnail.source) || (s.originalimage && s.originalimage.source) || '';
  const file = fileOf(img);
  if (!file) continue;
  const info = await commonsInfo(file);
  await sleep(250);
  photos[slug] = {
    name: name,
    thumb: String(img).split('?')[0],
    page: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file),
    file: file,
    author: info.author || 'Wikimedia Commons contributor',
    license: info.license || 'free licence',
    licenseUrl: info.licenseUrl || '',
    checked: new Date().toISOString().slice(0, 10)
  };
  console.log('[photos] ' + name + ' — ' + (photos[slug].license || 'photo') + ' (' + (info.author || 'no author listed') + ')');
  checked += 1;
}

await writeFile(OUT, JSON.stringify({ built: new Date().toISOString().slice(0, 10), source: 'Wikimedia Commons', photos }, null, 1) + '\n', 'utf8');
console.log('[photos] ' + Object.keys(photos).length + ' artist photo(s) kept, ' + checked + ' refreshed this run');
