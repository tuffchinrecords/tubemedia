/* Splits the one stylesheet and the one app script per page type, so a page
   only downloads what it uses.

   css/styles.css keeps the shared styles; the blocks for a page that only
   exists once (forex, market, love, the tools) move to css/<name>.css, and a
   page links the block files that hold the classes its HTML uses. js/app.js
   stays the source: each page gets js/app-<page>.js holding the shared
   helpers, its own init(s) and the same boot block, so a calculator page no
   longer parses every other calculator's code. Every bundle is syntax-checked
   and every page's classes are checked against what it loads before anything
   is written.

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
const classTokens = (html) => {
  const out = new Set();
  for (const m of html.matchAll(/class="([^"]+)"/g)) {
    for (const t of m[1].split(/\s+/)) if (t) out.add(t);
  }
  return out;
};

/* ---------------- CSS: move the page-only blocks out ---------------- */
const cssPath = path.join(ROOT, 'css/styles.css');
const css = await readFile(cssPath, 'utf8');
const cl = css.split('\n');
const sections = [];
let from = 0;
for (let i = 0; i < cl.length; i += 1) {
  if (/^\/\* /.test(cl[i]) && i > from) { sections.push({ from, to: i }); from = i; }
}
sections.push({ from, to: cl.length });

/* ((a block moves only when its classes are the page's own; everything else
   stays in styles.css — the sky buttons, for one, are injected on many
   pages by the share row and the embed box)) */
const CSS_GROUPS = [
  { name: 'fxrisk', head: /^\/\* forex risk calculator \*\// },
  { name: 'invoice', head: /^\/\* brand deal invoice generator \*\// },
  { name: 'ratecard', head: /^\/\* creator rate card generator \*\// },
  { name: 'mediakit', head: /^\/\* creator media kit generator \*\// },
  { name: 'pitch', head: /^\/\* creator pitch email generator \*\// },
  { name: 'pitchtracker', head: /^\/\* creator pitch tracker \*\// },
  { name: 'calendar', head: /^\/\* creator content calendar \*\// },
  { name: 'checklist', head: /^\/\* creator brand deal checklist \*\// },
  { name: 'tax', head: /^\/\* creator tax set-aside calculator \*\// },
  { name: 'downloader', head: /^\/\* media downloader \*\// },
  { name: 'love', head: /^\/\* (love:|the cards:|the Discover card:|the avatar:|the score,|the tabs and the chips|the buttons:|the fields:|the chat:)/ },
  { name: 'market', head: /^\/\* market: / },
  /* links and the dancehall-only blocks leave the shared sheet: only the
     link-in-bio page and the chart pages that use them ever download them */
  { name: 'links', head: /^\/\* links page: / },
  { name: 'vote', head: /^\/\* the reader poll: / },
  { name: 'dancehall', head: /^\/\* (dancehall Artist 100 chart|the dancehall banner:|the faces of the Artist 100|TuffChin Records releases)/ },
  { name: 'forex', head: /^\/\* (forex chart|forex indicators|forex trade setup|forex market sessions|forex session alerts|forex trade journal|trade journal results|forex pre-trade checklist|forex price alerts|forex currency converter|forex heat map|forex pinned pairs|forex compare view|short screens: the Trader view|chart markup toolbar|trader view:|on a phone the drawing tools)/ }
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

const blockText = (secs) => secs.map((s) => cl.slice(s.from, s.to).join('\n')).join('\n');
const restSecs = rest.slice();
const restNow = () => restSecs.map((s) => cl.slice(s.from, s.to).join('\n')).join('\n').replace(/\s+$/, '') + '\n';
const restTokens = tokensOf(restNow());

const cssOut = new Map();
const blockTokens = new Map();
for (const [name, info] of groups) {
  const body = blockText(info.secs).replace(/\s+$/, '') + '\n';
  const toks = tokensOf(body);
  const novel = Array.from(toks).filter((t) => !restTokens.has(t));
  if (!novel.length) {
    console.log('css: ' + name + ' adds nothing that styles.css does not already have — left in styles.css');
    restSecs.push(...info.secs);
    continue;
  }
  cssOut.set(name, body);
  blockTokens.set(name, new Set(novel));
}
const mainText = restNow();

/* which block files each page needs: the ones holding classes its HTML uses */
const pageCss = new Map();
for (const p of pages) {
  const used = classTokens(p.text);
  const load = [];
  for (const [name, toks] of blockTokens) {
    if (Array.from(used).some((t) => toks.has(t))) load.push(name);
  }
  pageCss.set(p.rel, load);
}

/* every class a page uses that a moved block defines must come with it */
for (const p of pages) {
  const used = classTokens(p.text);
  const loaded = new Set(pageCss.get(p.rel));
  const missing = [];
  for (const [name, toks] of blockTokens) {
    if (loaded.has(name)) continue;
    for (const t of toks) if (used.has(t)) missing.push(name + ':' + t);
  }
  if (missing.length) throw new Error('css: ' + p.rel + ' needs ' + missing.slice(0, 4).join(', '));
}

/* ---------------- JS: one bundle per page type ---------------- */
const jsPath = path.join(ROOT, 'js/app.js');
const js = await readFile(jsPath, 'utf8');
const jl = js.split('\n');

const INIT_NAMES = ['initEarnings', 'initSponsorship', 'initEngagement', 'initTikTokRewards', 'initAi', 'initAiNews', 'initNews', 'initHomeNews', 'initHot', 'initSince', 'initChannel', 'initCopy', 'initSiteLinks', 'initWorkflow', 'initAds', 'initTranslate', 'initAlerts', 'initLinks', 'initDownloader', 'initForexRisk', 'initTaxSetAside', 'initInvoice', 'initRateCard', 'initMediaKit', 'initPitch', 'initPitchTracker', 'initContentCalendar', 'initChecklist', 'initSpeedTest', 'initSearch', 'initWebSearch', 'initVote', 'initHeroArt', 'initSlider', 'initArtistChart', 'initVideoEmbed', 'initMotion', 'initEmbed', 'initGuideShare', 'initAnalytics', 'initSharePage'];
const units = {};
for (const name of INIT_NAMES) {
  const s = jl.findIndex((l) => l.startsWith('  const ' + name + ' = '));
  if (s < 0) throw new Error('app.js: ' + name + ' not found');
  let e = -1;
  for (let i = s + 1; i < jl.length; i += 1) if (jl[i] === '  };') { e = i; break; }
  if (e < 0) throw new Error('app.js: end of ' + name + ' not found');
  let top = s;
  if (top > 0 && /^  \/\* -+/.test(jl[top - 1])) top -= 1;
  units[name] = { name, s: top, e };
}

const runLine = jl.findIndex((l) => l.trim() === '/* ---------------- run ---------------- */');
if (runLine < 0) throw new Error('app.js: run block not found');
const tail = jl.slice(runLine).join('\n');

/* everything that is not an init function — the helpers, constants, the settings
   and the news loaders — goes into every bundle, so nothing a page needs can be
   left behind */
const gone = new Array(runLine).fill(false);
for (const u of Object.values(units)) for (let i = u.s; i <= u.e && i < runLine; i += 1) gone[i] = true;
const skeleton = jl.slice(0, runLine).filter((_, i) => !gone[i]).join('\n').replace(/\n+$/, '');
const helperNames = Array.from(skeleton.matchAll(/^  const ([A-Za-z_$][\w$]*) = /gm), (m) => m[1]);

const ALWAYS = ['initVideoEmbed', 'initEmbed', 'initGuideShare', 'initCopy', 'initMotion', 'initSiteLinks', 'initAds', 'initTranslate', 'initAlerts', 'initWorkflow', 'initChannel', 'initAnalytics', 'initSharePage'];
const BUNDLES = [
  { file: 'app-core', pages: [], inits: ['initSlider', 'initArtistChart', 'initLinks', 'initVote'] },
  { file: 'app-home', pages: ['home'], inits: ['initHomeNews', 'initHeroArt', 'initHot', 'initSince'] },
  { file: 'app-news', pages: ['news', 'news-category'], inits: ['initNews'] },
  { file: 'app-ai', pages: ['ai'], inits: ['initAi', 'initAiNews'] },
  { file: 'app-earnings', pages: ['earnings'], inits: ['initEarnings'] },
  { file: 'app-sponsorship', pages: ['sponsorship'], inits: ['initSponsorship'] },
  { file: 'app-engagement', pages: ['engagement'], inits: ['initEngagement'] },
  { file: 'app-tiktokcr', pages: ['tiktokcr'], inits: ['initTikTokRewards'] },
  { file: 'app-forexrisk', pages: ['forexrisk'], inits: ['initForexRisk'] },
  { file: 'app-tax', pages: ['tax'], inits: ['initTaxSetAside'] },
  { file: 'app-invoice', pages: ['invoice'], inits: ['initInvoice'] },
  { file: 'app-ratecard', pages: ['ratecard'], inits: ['initRateCard'] },
  { file: 'app-mediakit', pages: ['mediakit'], inits: ['initMediaKit'] },
  { file: 'app-pitch', pages: ['pitch'], inits: ['initPitch'] },
  { file: 'app-pitchtracker', pages: ['pitchtracker'], inits: ['initPitchTracker'] },
  { file: 'app-calendar', pages: ['calendar'], inits: ['initContentCalendar'] },
  { file: 'app-checklist', pages: ['checklist'], inits: ['initChecklist'] },
  { file: 'app-downloader', pages: ['downloader'], inits: ['initDownloader'] },
  { file: 'app-speed', pages: ['speed'], inits: ['initSpeedTest'] },
  { file: 'app-search', pages: ['search'], inits: ['initSearch'] },
  { file: 'app-web', pages: ['web'], inits: ['initWebSearch'] }
];

const jsOut = new Map();
for (const b of BUNDLES) {
  const picked = ALWAYS.concat(b.inits).map((n) => units[n]).sort((a, c) => a.s - c.s);
  const body = GEN + skeleton + '\n\n' + picked.map((u) => jl.slice(u.s, u.e + 1).join('\n')).join('\n\n') + '\n\n' + tail;
  try { new Function(body); } catch (e) { throw new Error('bundle ' + b.file + ' does not parse: ' + e.message); }
  const missing = helperNames.filter((n) => !new RegExp('^  const ' + escapeRe(n) + ' = ', 'm').test(body));
  if (missing.length) throw new Error('bundle ' + b.file + ' is missing ' + missing.join(', '));
  jsOut.set(b.file, body);
}
const bundleOf = (page) => (BUNDLES.find((b) => b.pages.includes(page)) || BUNDLES[0]).file;

/* ---------------- write the HTML changes last, once everything is built ---------------- */
const writes = [];
for (const p of pages) {
  const prefix = p.rel.includes('/') ? '../'.repeat(p.rel.split('/').length - 1) : '';
  let html = p.text;
  const before = html;
  const bundle = bundleOf(p.page);
  const scriptRe = /<script src="([^"]*\/)?app(?:-[a-z0-9-]+)?(?:\.min)?\.js(?:\?[^"]*)?" defer><\/script>/;
  if (!scriptRe.test(html)) {
    /* an old address that only redirects, and the standalone embed table other
       sites iframe, carry no app script of their own */
    if (/http-equiv="refresh"/i.test(html) || p.rel === 'dancehall/artist-100-embed.html' || !/<script\b/i.test(html)) continue;
    throw new Error('no app script in ' + p.rel);
  }
  html = html.replace(scriptRe, '<script src="' + prefix + 'js/' + bundle + '.js" defer></script>');
  for (const name of pageCss.get(p.rel)) {
    const link = '<link rel="stylesheet" href="' + prefix + 'css/' + name + '.css">';
    const tagRe = new RegExp('<link rel="stylesheet" href="[^"]*css/' + escapeRe(name) + '(?:\\.min)?\\.css(?:\\?[^"]*)?"');
    if (tagRe.test(html)) continue;
    /* after the page's main stylesheet link (or the preload that swaps it in,
       since the SEO pass makes it non-blocking) and never inside its noscript */
    const styleAnchor = /(<link rel="preload" as="style" href="[^"]*styles(?:\.min)?\.css[^"]*"[^>]*>|<link rel="stylesheet" href="[^"]*styles(?:\.min)?\.css(?:\?[^"]*)?"[^>]*>)/;
    html = html.replace(styleAnchor, '$1\n' + link);
  }
  if (html !== before) writes.push({ file: p.file, html });
}

for (const [name, body] of cssOut) writes.push({ file: path.join(ROOT, 'css', name + '.css'), text: body });
for (const [name, body] of jsOut) writes.push({ file: path.join(ROOT, 'js', name + '.js'), text: body });
writes.push({ file: cssPath, text: mainText });

for (const w of writes) await writeFile(w.file, w.html !== undefined ? w.html : w.text);
console.log('Split: ' + cssOut.size + ' stylesheet block(s), ' + jsOut.size + ' JS bundle(s), ' + writes.length + ' files written.');
console.log('styles.css: ' + Math.round(css.length / 1024) + ' KB → ' + Math.round(mainText.length / 1024) + ' KB; app.js: ' + Math.round(js.length / 1024) + ' KB → ' + Math.round(Array.from(jsOut.values()).reduce((n, s) => n + s.length, 0) / jsOut.size / 1024) + ' KB per bundle on average.');
