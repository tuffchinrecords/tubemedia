// Minifies the site's CSS and JS with esbuild and points every HTML page at the
// minified files, with a content hash in the address (?v=…) so a new build is
// fetched at once and old cached files are never shown. Runs in GitHub Actions
// (.github/workflows/minify.yml) after any change to js/ or css/, and at the end
// of the page-split workflow, where a merge during a push could otherwise leave
// the pages pointing at the readable files again. The readable
// files in css/ and js/ stay the source of truth; the .min files and the HTML
// references are written back by the workflow.
//
// Usage: node scripts/minify.mjs   (needs network the first time, for npx esbuild)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ESBUILD = ['--yes', 'esbuild@0.24.0'];

const AD_SCRIPT = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4854876269185064" crossorigin="anonymous"></script>';
/* the AdSense loader loads when the page is idle (at most 2.5 s later), like GA4:
   it no longer competes with the first paint. The meta verification tag and ads.txt stay. */
const AD_LAZY = '<script>(function(){var go=function(){var s=document.createElement(\'script\');s.async=true;s.src=\'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4854876269185064\';s.crossOrigin=\'anonymous\';document.head.appendChild(s);};if(window.requestIdleCallback)window.requestIdleCallback(go,{timeout:2500});else setTimeout(go,1200);})();</script>';

const run = (args) => execFileSync('npx', ESBUILD.concat(args), { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });

const pairs = [];
for (const dir of ['css', 'js']) {
  let names = [];
  try { names = await readdir(path.join(ROOT, dir)); } catch (e) { continue; }
  for (const name of names.sort()) {
    if (!/\.(css|js)$/.test(name) || /\.min\.(css|js)$/.test(name)) continue;
    pairs.push({ src: dir + '/' + name, out: dir + '/' + name.replace(/\.(css|js)$/, '.min.$1') });
  }
}

for (const p of pairs) {
  run([p.src, '--minify', '--legal-comments=none', '--outfile=' + p.out]);
  const a = (await stat(path.join(ROOT, p.src))).size;
  const b = (await stat(path.join(ROOT, p.out))).size;
  console.log(p.src + ' → ' + p.out + ': ' + Math.round(a / 1024) + ' KB → ' + Math.round(b / 1024) + ' KB');
}

/* one short content hash per minified file: the HTML reference gets ?v=<hash>, so
   the browser caches it for a year and a new build is a new address at once */
const versions = new Map();
for (const p of pairs) {
  const buf = await readFile(path.join(ROOT, p.out));
  versions.set(p, createHash('sha256').update(buf).digest('hex').slice(0, 10));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function htmlFiles(dir) {
  const out = [];
  let entries = [];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const ent of entries) {
    if (ent.name === '.git' || ent.name === 'node_modules' || ent.name === 'data') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...await htmlFiles(full));
    else if (/\.html$/.test(ent.name)) out.push(full);
  }
  return out;
}

function rewrite(html) {
  let out = html;
  if (out.indexOf(AD_SCRIPT) > -1) out = out.split(AD_SCRIPT).join(AD_LAZY);
  for (const p of pairs) {
    const ext = path.extname(p.src);
    const base = path.basename(p.src).replace(/\.(css|js)$/, '');
    const minName = path.basename(p.out);
    const ver = versions.get(p);
    /* one reference only: its opening quote, an optional path ending in /, the
       file name (with or without .min), an optional ?v=… query and the same
       closing quote (backreference \1). Nothing may cross a line break, a > or
       the other kind of quote, and the closing quote is always kept — dropping
       it was the bug that mangled the pages. */
    const re = new RegExp('(["\'])([^"\'\\s<>]*/)?' + escapeRe(base) + '(\\.min)?' + escapeRe(ext) + '(?:\\?[^"\'\\s<>]*)?\\1', 'g');
    out = out.replace(re, (m, q1, pre, min) => q1 + (pre || '') + minName + '?v=' + ver + q1);
  }
  return out;
}

/* the rewrite must never damage a page: every ?v=… must be followed by its
   closing quote, and the number of <script> tags and line breaks must not change */
function safeHtml(before, after, file) {
  const bad = /\?v=[0-9a-f]{10}(?!["'])/.test(after)
    || (after.match(/<script/g) || []).length !== (before.match(/<script/g) || []).length
    || (after.match(/\n/g) || []).length !== (before.match(/\n/g) || []).length;
  if (bad) throw new Error('Refusing to write ' + path.relative(ROOT, file) + ': the HTML rewrite broke a link or a tag.');
  return after;
}

const updates = [];
const files = await htmlFiles(ROOT);
for (const file of files) {
  const before = await readFile(file, 'utf8');
  const after = rewrite(before);
  if (after !== before) updates.push({ file, after: safeHtml(before, after, file) });
}
for (const u of updates) await writeFile(u.file, u.after);
console.log('Updated ' + updates.length + ' of ' + files.length + ' HTML pages.');
