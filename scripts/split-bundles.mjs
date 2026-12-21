/* Splits the one stylesheet and the one app script per page type, so a page
   only downloads what it uses.

   css/styles.css keeps the shared styles; the blocks for a page that only
   exists once (forex, market, love, the tools) move to css/<name>.css and
   those pages get one extra <link>. js/app.js stays the source: each page
   gets js/app-<page>.js holding the shared helpers, its own init(s) and the
   same boot block, so a calculator page no longer parses every other
   calculator's code. Every bundle is syntax-checked before anything is
   written, and a block is only moved when no other page uses its classes.

   Runs in GitHub Actions (.github/workflows/split-bundles.yml). The .min
   files and the ?v= hashes in the HTML are written by scripts/minify.mjs
   afterwards, as for the rest of the site.

   Usage: node scripts/split-bundles.mjs */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GEN = '/* Generated from js/app.js by scripts/split-bundles.mjs — edit js/app.js, not this file. */\n';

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

const pages = [];
for (const file of await htmlFiles(ROOT)) {
  const text = await readFile(file, 'utf8');
  const m = text.match(/<body[^>]*data-page="([^"]+)"/);
  pages.push({ file, rel: path.relative(ROOT, file), page: m ? m[1] : '', text });
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tokensOf = (txt) => new Set(Array.from(txt.matchAll(/\.([a-zA-Z][\w-]*)/g), (m) => m[1]));
const usesClass = (html, tok) => new RegExp('class="[^"]*(?:^|\\s)' + escapeRe(tok) + '(?:\\s|")').test(html);

/* ---------------- CSS: pull out the page-only blocks ---------------- */
const cssPath = path.join(ROOT, 'css/styles.css');
const css = await readFile(cssPath, 'utf8');
const cl = css.split('\n');
const sections = [];
let from = 0;
for (let i = 0; i < cl.length; i += 1) {
  if (/^\/\* /.test(cl[i]) && i > from) { sections.push({ from, to: i }); from = i; }
}
sections.push({ from, to: cl.length });

const CSS_GROUPS = [
  { name: 'fxrisk', pages: ['forexrisk'], head: /^\/\* forex risk calculator \*\// },
  { name: 'invoice', pages: ['invoice'], head: /^\/\* brand deal invoice generator \*\// },
  { name: 'ratecard', pages: ['ratecard'], head: /^\/\* creator rate card generator \*\// },
  { name: 'mediakit', pages: ['mediakit'], head: /^\/\* creator media kit generator \*\// },
  { name: 'pitch', pages: ['pitch'], head: /^\/\* creator pitch email generator \*\// },
  { name: 'pitchtracker', pages: ['pitchtracker'], head: /^\/\* creator pitch tracker \*\// },
  { name: 'calendar', pages: ['calendar'], head: /^\/\* creator content calendar \*\// },
  { name: 'checklist', pages: ['checklist'], head: /^\/\* creator brand deal checklist \*\// },
  { name: 'tax', pages: ['tax'], head: /^\/\* creator tax set-aside calculator \*\// },
  { name: 'downloader', pages: ['downloader'], head: /^\/\* media downloader \*\// },
  { name: 'sky', pages: ['sky', 'sky-solar', 'sky-radar'], head: /^\/\* sky: / },
  { name: 'love', pages: ['love', 'love-hub'], head: /^\/\* (love:|the cards:|the Discover card:|the avatar:|the score,|the tabs and the chips|the buttons:|the fields:|the chat:)/ },
  { name: 'market', pages: ['market'], head: /^\/\* market: / },
  { name: 'forex', pages: ['forex'], head: /^\/\* (forex chart|forex indicators|forex trade setup|forex market sessions|forex session alerts|forex trade journal|trade journal results|forex pre-trade checklist|forex price alerts|forex currency converter|forex heat map|forex pinned pairs|forex compare view|short screens: the Trader view|chart markup toolbar|trader view:|on a phone the drawing tools)/ }
];

const groups = new Map();
const rest = [];
for (const sec of sections) {
  const head = cl[sec.from];
  const g = CSS_GROUPS.find((x) => x.head.test(head));
  if (g) {
    if (!groups.has(g.name)) groups.set(g.name, { def: g, secs: [] });
    groups.get(g.name).secs.push(sec);
  } else {
    rest.push(sec);
  }
}

const textOf = (secs) => secs.map((s) => cl.slice(s.from, s.to).join('\n')).join('\n');
const kept = new Set();
let again = true;
while (again) {
  again = false;
  const keptText = rest.concat(Array.from(kept, (n) => groups.get(n).secs)).map(textOf).join('\n');
  const known = tokensOf(keptText);
  for (const [name, info] of groups) {
    if (kept.has(name)) continue;
    const body = textOf(info.secs);
    const novel = Array.from(tokensOf(body)).filter((t) => !known.has(t));
    const others = pages.filter((p) => !info.def.pages.includes(p.page));
    const usedElsewhere = novel.find((tok) => others.some((p) => usesClass(p.text, tok)));
    if (usedElsewhere) {
      kept.add(name);
      again = true;
      console.log('css: keeping ' + name + ' in styles.css (' + usedElsewhere + ' is used on another page)');
      break;
    }
  }
}

const cssOut = new Map();
for (const [name, info] of groups) {
  if (kept.has(name)) continue;
  cssOut.set(name, textOf(info.secs).replace(/\s+$/, '') + '\n');
}
const extracted = new Set(Array.from(groups.keys()).filter((n) => !kept.has(n)));
const restText = rest.concat(Array.from(kept, (n) => groups.get(n).secs)).map(textOf).join('\n').replace(/\s+$/, '') + '\n';

/* ---------------- JS: one bundle per page type ---------------- */
const jsPath = path.join(ROOT, 'js/app.js');
const js = await readFile(jsPath, 'utf8');
const jl = js.split('\n');

const unitAt = (startTest, single) => {
  const s = jl.findIndex(startTest);
  if (s < 0) throw new Error('app.js: unit not found');
  let e = s;
  if (!single) {
    e = -1;
    for (let i = s + 1; i < jl.length; i += 1) if (jl[i] === '  };') { e = i; break; }
    if (e < 0) throw new Error('app.js: unit end not found at line ' + (s + 1));
  }
  let top = s;
  if (top > 0 && /^  \/\* -+/.test(jl[top - 1])) top -= 1;
  return { name: '', s: top, e };
};
const units = {};
for (const name of ['initEarnings', 'initSponsorship', 'initEngagement', 'initAi', 'initAiNews', 'initNews', 'initHomeNews', 'initChannel', 'initCopy', 'initSiteLinks', 'initWorkflow', 'initAds', 'initTranslate', 'initDownloader', 'initForexRisk', 'initTaxSetAside', 'initInvoice', 'initRateCard', 'initMediaKit', 'initPitch', 'initPitchTracker', 'initContentCalendar', 'initChecklist', 'initHeroArt', 'initEmbed', 'initGuideShare', 'initAnalytics']) {
  const u = unitAt((l) => l.startsWith('  const ' + name + ' = '), false);
  units[name] = Object.assign(u, { name });
}
const toolsLine = jl.findIndex((l) => l.startsWith('  const TOOLS = '));
if (toolsLine < 0) throw new Error('app.js: TOOLS not found');
units.TOOLS = { name: 'TOOLS', s: toolsLine, e: toolsLine };
const newsFrom = jl.findIndex((l) => l.startsWith('  const FALLBACK_NEWS = '));
const newsTo = jl.findIndex((l) => l.startsWith('  const loadAiNews = '));
if (newsFrom < 0 || newsTo < 0) throw new Error('app.js: news helpers not found');
units.newsLib = { name: 'newsLib', s: newsFrom, e: newsTo };

const runLine = jl.findIndex((l) => l.trim() === '/* ---------------- run ---------------- */');
if (runLine < 0) throw new Error('app.js: run block not found');
const headEnd = Math.min(...Object.values(units).map((u) => u.s));
const head = jl.slice(0, headEnd).join('\n');
const tail = jl.slice(runLine).join('\n');

const ALWAYS = ['initEmbed', 'initGuideShare', 'initCopy', 'initSiteLinks', 'initAds', 'initTranslate', 'initWorkflow', 'initChannel', 'initAnalytics'];
const BUNDLES = [
  { file: 'app-core', pages: [], inits: [], news: false },
  { file: 'app-home', pages: ['home'], inits: ['initHomeNews', 'initHeroArt'], news: true },
  { file: 'app-news', pages: ['news', 'news-category'], inits: ['initNews'], news: true },
  { file: 'app-ai', pages: ['ai'], inits: ['initAi', 'initAiNews'], news: true },
  { file: 'app-earnings', pages: ['earnings'], inits: ['initEarnings'], news: false },
  { file: 'app-sponsorship', pages: ['sponsorship'], inits: ['initSponsorship'], news: false },
  { file: 'app-engagement', pages: ['engagement'], inits: ['initEngagement'], news: false },
  { file: 'app-forexrisk', pages: ['forexrisk'], inits: ['initForexRisk'], news: false },
  { file: 'app-tax', pages: ['tax'], inits: ['initTaxSetAside'], news: false },
  { file: 'app-invoice', pages: ['invoice'], inits: ['initInvoice'], news: false },
  { file: 'app-ratecard', pages: ['ratecard'], inits: ['initRateCard'], news: false },
  { file: 'app-mediakit', pages: ['mediakit'], inits: ['initMediaKit'], news: false },
  { file: 'app-pitch', pages: ['pitch'], inits: ['initPitch'], news: false },
  { file: 'app-pitchtracker', pages: ['pitchtracker'], inits: ['initPitchTracker'], news: false },
  { file: 'app-calendar', pages: ['calendar'], inits: ['initContentCalendar'], news: false },
  { file: 'app-checklist', pages: ['checklist'], inits: ['initChecklist'], news: false },
  { file: 'app-downloader', pages: ['downloader'], inits: ['initDownloader'], news: false }
];

const jsOut = new Map();
for (const b of BUNDLES) {
  const names = ALWAYS.concat(b.inits, b.news ? ['newsLib'] : [], ['TOOLS']);
  const picked = names.map((n) => units[n]).sort((a, c) => a.s - c.s);
  const body = GEN + head + '\n' + picked.map((u) => jl.slice(u.s, u.e + 1).join('\n')).join('\n\n') + '\n\n' + tail;
  try { new Function(body); } catch (e) { throw new Error('bundle ' + b.file + ' does not parse: ' + e.message); }
  jsOut.set(b.file, body);
}
const bundleOf = (page) => (BUNDLES.find((b) => b.pages.includes(page)) || BUNDLES[0]).file;

/* ---------------- write the HTML changes last, once everything is built ---------------- */
const writes = [];
const cssLink = (rel, name) => {
  const prefix = rel.includes('/') ? '../'.repeat(rel.split('/').length - 1) : '';
  return '<link rel="stylesheet" href="' + prefix + 'css/' + name + '.css">';
};
for (const p of pages) {
  let html = p.text;
  const before = html;
  const bundle = bundleOf(p.page);
  html = html.replace(/<script src="([^"]*\/)?app(?:\.min)?\.js(?:\?[^"]*)?" defer><\/script>/, (m, pre) => {
    return '<script src="' + (pre || '') + 'js/' + bundle + '.js" defer></script>';
  });
  const cssNames = Array.from(cssOut.keys()).filter((name) => {
    const g = groups.get(name).def;
    return g.pages.includes(p.page);
  });
  for (const name of cssNames) {
    const link = cssLink(p.rel, name);
    const tagRe = new RegExp('<link rel="stylesheet" href="[^"]*css/' + escapeRe(name) + '(?:\\.min)?\\.css(?:\\?[^"]*)?"');
    if (tagRe.test(html)) continue;
    html = html.replace(/(<link rel="stylesheet" href="[^"]*styles(?:\.min)?\.css(?:\?[^"]*)?"[^>]*>)/, '$1\n' + link);
  }
  if (html !== before) writes.push({ file: p.file, html });
}

for (const [name, body] of cssOut) writes.push({ file: path.join(ROOT, 'css', name + '.css'), text: body });
for (const [name, body] of jsOut) writes.push({ file: path.join(ROOT, 'js', name + '.js'), text: body });
writes.push({ file: cssPath, text: restText });

for (const w of writes) await writeFile(w.file, w.html !== undefined ? w.html : w.text);
console.log('Split: ' + cssOut.size + ' stylesheet block(s), ' + jsOut.size + ' JS bundle(s), ' + writes.length + ' files written.');
console.log('Styles.css now ' + Math.round(restText.length / 1024) + ' KB (was ' + Math.round(css.length / 1024) + ' KB).');
