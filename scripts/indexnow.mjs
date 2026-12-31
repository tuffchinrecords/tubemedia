/* Tell IndexNow (Bing, Yandex and the engines that follow it) which pages changed,
   so a new guide or a fresh snapshot is crawled the same day instead of waiting
   for the next visit. Runs from the GitHub Action after a push.

   Usage:
     node scripts/indexnow.mjs          the pages this commit really changed
     node scripts/indexnow.mjs --all    every address in sitemap.xml (run once by hand)

   The key below is public by design: it is also served at
   https://youtubemedia.com/7f3c9a1d5b8e4a62c0d9f1e2b6a4c8d3.txt */
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const HOST = 'youtubemedia.com';
const KEY = '7f3c9a1d5b8e4a62c0d9f1e2b6a4c8d3';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

/* a file in the repository to the page it belongs to */
const pageOf = (file) => {
  if (/\.html$/.test(file)) {
    if (file === 'index.html') return 'https://' + HOST + '/';
    if (/\/index\.html$/.test(file)) return 'https://' + HOST + '/' + file.replace(/index\.html$/, '');
    return 'https://' + HOST + '/' + file.replace(/\.html$/, '');
  }
  if (file === 'market/snapshot.json') return 'https://' + HOST + '/market/';
  if (file === 'forex/snapshot.json') return 'https://' + HOST + '/forex/';
  if (/^(news\.json|feed\.xml|ai-news\.json|ai-feed\.xml)$/.test(file)) return 'https://' + HOST + '/news';
  return '';
};

const git = (args) => {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    console.error('git ' + args.join(' ') + ': ' + String((e && e.message) || e).split('\n')[0]);
    return '';
  }
};

/* a page whose only change is the rewritten stylesheet or script hash (?v=…) has
   not changed for a reader, so it is not sent */
const reallyChanged = (base, file) => {
  if (!/\.html$/.test(file)) return true;
  const diff = git(['diff', '-U0', base, 'HEAD', '--', file]);
  const lines = diff.split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
  return lines.some((l) => !/\?v=[0-9a-f]+/.test(l));
};

/* what this push brought that the remote did not have: the commit before the push
   when GitHub says what it was, else the branch that was already on the remote —
   the second parent of a merge — and only then the first parent */
const baseOf = () => {
  const tries = [];
  const before = String(process.env.BEFORE || '').trim();
  if (/^[0-9a-f]{40}$/.test(before) && !/^0+$/.test(before)) tries.push(before);
  const parents = git(['rev-list', '--parents', '-n', '1', 'HEAD']).trim().split(/\s+/).slice(1);
  if (parents.length > 1) tries.push(parents[1]);
  if (parents.length) tries.push(parents[0]);
  for (let i = 0; i < tries.length; i += 1) {
    const files = git(['diff', '--name-only', tries[i], 'HEAD']).split('\n').map((s) => s.trim()).filter(Boolean);
    if (files.length) return { base: tries[i], files: files };
  }
  return { base: '', files: [] };
};

const changedPages = () => {
  const from = baseOf();
  const out = [];
  from.files.forEach((f) => {
    const url = pageOf(f);
    if (url && from.base && reallyChanged(from.base, f)) out.push(url);
  });
  return out;
};

const sitemapPages = async () => {
  const xml = await readFile('sitemap.xml', 'utf8');
  return Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1].trim()).filter(Boolean);
};

const send = async (urls) => {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: HOST,
      key: KEY,
      keyLocation: 'https://' + HOST + '/' + KEY + '.txt',
      urlList: urls
    })
  });
  const text = await res.text().catch(() => '');
  console.log('IndexNow: ' + urls.length + ' page(s) -> HTTP ' + res.status + (text ? ' ' + text.slice(0, 200) : ''));
  return res.ok;
};

const all = process.argv.includes('--all');
let urls = all ? await sitemapPages() : changedPages();
urls = Array.from(new Set(urls)).slice(0, 10000);
if (!urls.length) {
  console.log('IndexNow: no pages changed in this commit.');
} else {
  console.log(urls.slice(0, 12).join('\n') + (urls.length > 12 ? '\n… and ' + (urls.length - 12) + ' more' : ''));
  const ok = await send(urls);
  if (!ok) process.exitCode = 1;
}
