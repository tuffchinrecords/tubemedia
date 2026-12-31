/* Tube Media — outbound link check. Walks every HTML page, collects the
   external addresses its links point at, asks each one once and writes
   link-report.md with the ones that no longer answer. Internal links are
   covered by scripts/audit.mjs. No dependencies. Runs weekly in the Links
   workflow (links.yml), and whenever this file or that workflow changes:
   `node scripts/check-links.mjs` by hand too. */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'link-report.md');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SKIP = new Set(['.git', 'node_modules', 'data', 'functions', 'd1', 'scripts', 'css', 'js', 'images', 'scratchpad']);
const OWN = /(^|\.)youtubemedia\.com$|^tubemedia\.pages\.dev$/i;
const CONCURRENCY = 16;
const TIMEOUT_MS = 10000;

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

/* every external address a page links to, and the first page that does */
const links = new Map();
const files = await htmlFiles(ROOT);
let pages = 0;
for (const rel of files) {
  let html = '';
  try { html = await readFile(path.join(ROOT, rel), 'utf8'); } catch (e) { continue; }
  pages += 1;
  for (const m of html.matchAll(/<a\b[^>]*\bhref="(https?:\/\/[^"]+)"/gi)) {
    let url = m[1].replace(/&amp;/g, '&').split('#')[0];
    try {
      const u = new URL(url);
      if (OWN.test(u.hostname)) continue;
      url = u.toString();
    } catch (e) { continue; }
    if (!links.has(url)) links.set(url, rel);
  }
}

const ask = async (url) => {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, {
        method,
        redirect: 'follow',
        headers: {
          'user-agent': UA,
          accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'accept-language': 'en-US,en;q=0.9'
        },
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (e) { /* nothing to drain */ }
      /* a site that refuses HEAD or bot-checks the request gets one plain GET;
         a 404 on HEAD is asked again with GET before it is called gone */
      if (method === 'HEAD' && [400, 401, 403, 404, 405, 410, 429, 501, 503].includes(res.status)) continue;
      return { status: res.status };
    } catch (err) {
      if (method === 'HEAD') continue;
      return { status: 0, error: String((err && err.message) || err).slice(0, 80) };
    }
  }
  return { status: 0, error: 'no answer' };
};

/* only 404, 410 and a dead host are reported as gone: 400, 401, 403, 429 and
   503 are login walls and bot checks as often as they are outages (Facebook
   answers a plain request with 400 and opens fine in a browser) */
const unfixable = [400, 401, 403, 429, 503, 999];
const results = [];
const queue = Array.from(links.keys());
let next = 0;
const worker = async () => {
  for (;;) {
    const i = next;
    next += 1;
    if (i >= queue.length) return;
    const url = queue[i];
    const r = await ask(url);
    results.push({ url, from: links.get(url), ...r });
  }
};
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const ok = results.filter((r) => r.status >= 200 && r.status < 400).length;
const blocked = results.filter((r) => unfixable.includes(r.status)).length;
const broken = results
  .filter((r) => !(r.status >= 200 && r.status < 400) && !unfixable.includes(r.status))
  .sort((a, b) => (a.status - b.status) || a.url.localeCompare(b.url));

const today = new Date().toISOString().slice(0, 10);
const row = (r) => '| ' + (r.status || r.error || 'no answer') + ' | <' + r.url + '> | ' + r.from + ' |';
const report = '# Outbound link check — ' + today + '\n\n' +
  'Checked ' + results.length + ' external links across ' + pages + ' pages: ' + ok + ' answered, ' +
  blocked + ' refused an automated check (login wall or bot check) and ' + broken.length +
  ' did not answer.\n\n' +
  (broken.length
    ? '## Links that did not answer\n\n| Status | Link | Linked from |\n| --- | --- | --- |\n' +
      broken.slice(0, 200).map(row).join('\n') + '\n' +
      (broken.length > 200 ? '\nAnd ' + (broken.length - 200) + ' more.\n' : '')
    : 'Every external link asked answered.\n') +
  '\nChecked by `scripts/check-links.mjs` in the weekly Links workflow. Internal links are covered by `scripts/audit.mjs`.\n';

let before = '';
try { before = await readFile(OUT, 'utf8'); } catch (e) { before = ''; }
if (before !== report) await writeFile(OUT, report, 'utf8');
console.log('[links] ' + results.length + ' links checked: ' + ok + ' ok, ' + blocked + ' refused, ' + broken.length + ' broken');
broken.slice(0, 20).forEach((r) => console.log('[links] ' + (r.status || r.error) + ' ' + r.url + ' (' + r.from + ')'));
