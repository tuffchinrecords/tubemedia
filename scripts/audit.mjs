/* Tube Media — site audit. Walks every HTML page and reports what a crawler
   would notice: titles, descriptions, headings, structured data, broken or
   missing internal links, orphan pages, duplicate titles and thin pages.
   No dependencies, read-only. Run by hand with `node scripts/audit.mjs` or in
   the SEO workflow. */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules', 'functions', 'd1', 'scripts', 'css', 'js', 'images', 'scratchpad']);

async function htmlFiles(dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await htmlFiles(full, out);
    else if (/\.html$/i.test(e.name)) out.push(path.relative(ROOT, full).split(path.sep).join('/'));
  }
  return out;
}

const decode = (s) =>
  String(s || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const textOf = (s) => decode(String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const files = await htmlFiles(ROOT);
const pages = new Map();
const inbound = new Map(files.map((f) => [f, 0]));

for (const rel of files) {
  const html = await readFile(path.join(ROOT, rel), 'utf8');
  const title = textOf((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const description = decode((html.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || '');
  const keywords = decode((html.match(/<meta name="keywords" content="([^"]*)"/i) || [])[1] || '');
  const h1s = Array.from(html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi), (m) => textOf(m[1]));
  const canonical = (html.match(/<link rel="canonical" href="([^"]*)"/i) || [])[1] || '';
  const robots = (html.match(/<meta name="robots" content="([^"]*)"/i) || [])[1] || '';
  const noindex = /noindex/i.test(robots);
  const ldBlocks = Array.from(html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi), (m) => m[1]);
  const ldBad = [];
  const ldTypes = [];
  for (const block of ldBlocks) {
    try {
      const data = JSON.parse(block);
      const seen = new Set();
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (n['@type']) {
          for (const t of [].concat(n['@type'])) if (!seen.has(t)) { seen.add(t); ldTypes.push(t); }
        }
        Object.values(n).forEach(walk);
      };
      walk(data);
    } catch (err) {
      ldBad.push(err.message.slice(0, 60));
    }
  }
  const imgs = Array.from(html.matchAll(/<img\b[^>]*>/gi), (m) => m[0]);
  const imgNoAlt = imgs.filter((tag) => !/\balt=/i.test(tag)).length;
  const body = html.replace(/<head[\s\S]*?<\/head>/i, ' ');
  const words = textOf(body).split(' ').filter(Boolean).length;
  const links = Array.from(html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi), (m) => m[1]);
  const internal = [];
  for (const href of links) {
    if (!href || /^(https?:|mailto:|tel:|#|javascript:)/i.test(href)) continue;
    const clean = href.split('#')[0].split('?')[0];
    if (!clean) continue;
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), clean));
    internal.push(target);
  }
  pages.set(rel, { title, description, keywords, h1s, canonical, noindex, ldTypes, ldBad, imgNoAlt, images: imgs.length, words, internal });
}

/* every internal link must land on a file (or a folder with index.html) */
const broken = [];
const linked = new Set();
for (const [rel, page] of pages) {
  for (const target of page.internal) {
    const candidates = [target, target.replace(/\/$/, '') + '/index.html', target + '.html'];
    const hit = candidates.find((c) => pages.has(c));
    if (!hit) {
      if (!/\.[a-z0-9]{2,5}$/i.test(target) || /\.html$/i.test(target)) broken.push([rel, target]);
      continue;
    }
    linked.add(hit);
    if (hit !== rel) inbound.set(hit, (inbound.get(hit) || 0) + 1);
  }
}

const problems = { titles: [], descriptions: [], h1: [], keywords: [], canonical: [], schema: [], alt: [], thin: [], duplicateTitles: [], orphans: [], broken };
const byTitle = new Map();
for (const [rel, p] of pages) {
  const idx = p.noindex || rel === '404.html';
  if (!idx) {
    if (!p.title) problems.titles.push([rel, 'no title']);
    else if (p.title.length < 25 || p.title.length > 70) problems.titles.push([rel, p.title.length + ' chars']);
    if (!p.description) problems.descriptions.push([rel, 'no description']);
    else if (p.description.length < 60 || p.description.length > 165) problems.descriptions.push([rel, p.description.length + ' chars']);
    if (!p.keywords) problems.keywords.push([rel, 'no keywords']);
    if (p.h1s.length !== 1) problems.h1.push([rel, p.h1s.length + ' h1']);
    if (!p.canonical) problems.canonical.push([rel, 'no canonical']);
    if (!p.ldTypes.length) problems.schema.push([rel, 'no structured data']);
    if (p.ldBad.length) problems.schema.push([rel, 'bad JSON-LD: ' + p.ldBad[0]]);
    if (p.words < 220) problems.thin.push([rel, p.words + ' words']);
    const key = p.title.toLowerCase();
    if (byTitle.has(key)) problems.duplicateTitles.push([rel, byTitle.get(key)]); else byTitle.set(key, rel);
  }
  if (p.imgNoAlt) problems.alt.push([rel, p.imgNoAlt + ' of ' + p.images + ' without alt']);
}
for (const [rel, n] of inbound) {
  const p = pages.get(rel);
  if (!p || p.noindex || rel === '404.html') continue;
  if (n === 0) problems.orphans.push([rel, 'no page links here']);
}

const show = (label, rows, limit = 25) => {
  console.log('[' + label + '] ' + rows.length + (rows.length > limit ? ' (showing ' + limit + ')' : ''));
  for (const [rel, note] of rows.slice(0, limit)) console.log('  ' + rel + ' — ' + note);
};
console.log('[audit] ' + pages.size + ' pages scanned');
show('title length', problems.titles);
show('description length', problems.descriptions);
show('missing keywords', problems.keywords);
show('h1 count', problems.h1);
show('canonical', problems.canonical);
show('structured data', problems.schema);
show('image alt', problems.alt);
show('thin pages', problems.thin);
show('duplicate titles', problems.duplicateTitles);
show('orphan pages', problems.orphans, 60);
show('broken internal links', problems.broken, 60);
