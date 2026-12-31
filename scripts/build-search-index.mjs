/* Tube Media — the index behind the site search. Walks every page, keeps its
   title, description and one-line heading, and writes search-index.json, which
   search.html reads in the browser. No dependencies, read-only for the pages.

   Runs in the SEO workflow (seo.yml) after the pages are rebuilt, and by hand:
   `node scripts/build-search-index.mjs` */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules', 'data', 'functions', 'd1', 'scripts', 'css', 'js', 'images', 'scratchpad']);

const decode = (s) => String(s || '')
  .replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const textOf = (s) => decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

async function htmlFiles(dir, out = []) {
  let entries = [];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await htmlFiles(full, out);
    else if (/\.html$/i.test(e.name)) out.push(path.relative(ROOT, full).split(path.sep).join('/'));
  }
  return out;
}

/* what kind of page a path is: the label the result shows under its title */
const sectionOf = (rel) => {
  if (/^tools\//.test(rel)) return 'Tool';
  if (/^guides\//.test(rel)) return 'Guide';
  if (/^academy\//.test(rel)) return 'Academy';
  if (/^reports\//.test(rel)) return 'Report';
  if (/^news\/posts\//.test(rel) || /^dancehall\/posts\//.test(rel)) return 'Story';
  if (/^news\//.test(rel)) return 'News';
  if (/^dancehall\/artists\//.test(rel)) return 'Artist';
  if (/^dancehall\//.test(rel)) return 'Dancehall';
  if (/^world-university\//.test(rel)) return 'Course';
  if (/^(sky|love|market|forex)\//.test(rel)) return 'App';
  return 'Page';
};

const cleanTitle = (t) => String(t || '').replace(/\s*[—|]\s*Tube Media.*$/i, '').trim();
const ONLY = new Set(['404.html', 'embed.html', 'dancehall/spotify-top-20.html']);

const files = await htmlFiles(ROOT);
const pages = [];
for (const rel of files) {
  if (ONLY.has(rel)) continue;
  let html = '';
  try { html = await readFile(path.join(ROOT, rel), 'utf8'); } catch (e) { continue; }
  if (/name="robots"[^>]*noindex/i.test(html) || /http-equiv="refresh"/i.test(html)) continue;
  const title = cleanTitle(textOf((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ''));
  if (!title) continue;
  const heading = textOf((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');
  const description = textOf((html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '');
  /* the opening of the page's own text, so a search finds a story that names
     someone in its body and not only in the headline: the first few real
     paragraphs together, up to 420 characters */
  const paras = [];
  for (const m of html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
    const t = textOf(m[1]);
    if (t.length >= 60) paras.push(t);
    if (paras.length >= 3) break;
  }
  if (!paras.length) {
    const one = textOf((html.match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || '');
    if (one) paras.push(one);
  }
  const excerpt = paras.join(' ').slice(0, 420);
  /* the clean address Cloudflare Pages serves the page at, so a click from
     the search results lands on it without a redirect */
  const clean = (p) => (/index\.html$/.test(p) ? '/' + p.replace(/index\.html$/, '') : '/' + p.replace(/\.html$/, ''));
  pages.push({
    u: clean(rel),
    t: title,
    h: heading,
    d: description.slice(0, 190),
    x: excerpt,
    s: sectionOf(rel)
  });
}

/* the home page is the bare address, and the sections keep a steady order */
const ORDER = ['Tool', 'Guide', 'Academy', 'Report', 'Page', 'Dancehall', 'Artist', 'News', 'Story', 'Course', 'App'];
pages.sort((a, b) => (ORDER.indexOf(a.s) - ORDER.indexOf(b.s)) || a.u.localeCompare(b.u));
await writeFile(path.join(ROOT, 'search-index.json'),
  JSON.stringify({ built: new Date().toISOString().slice(0, 10), pages }) + '\n', 'utf8');
console.log('[search] index: ' + pages.length + ' pages');
