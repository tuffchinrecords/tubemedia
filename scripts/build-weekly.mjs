/* Tube Media — "This week on Tube Media": one shareable page holding what went
   up in the last seven days — the creator news wire, the dancehall wire, the
   Artist 100 top five and the readers' favourite — with the calculators that go
   with them. Every line comes from news.json, dancehall.json,
   dancehall/artists.json and dancehall/vote-winner.json; nothing is written
   that those files do not say. Idempotent, and writes only when the page
   changes. Runs in the SEO workflow (seo.yml), or by hand:
   `node scripts/build-weekly.mjs` */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { weekStartOf, weekLabelOf } from '../functions/api/_lib/week.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://youtubemedia.com';
const OUT = path.join(ROOT, 'this-week.html');
const WEEK_MS = 7 * 24 * 3600 * 1000;

/* the same ?v= hash scripts/minify.mjs gives the script: the bundle is served
   immutable for a year, so the page has to name the build it wants */
let CORE = 'js/app-core.min.js';
try {
  const buf = await readFile(path.join(ROOT, 'js', 'app-core.min.js'));
  CORE += '?v=' + createHash('sha256').update(buf).digest('hex').slice(0, 10);
} catch (err) { /* the page still works without the version */ }

/* the stylesheet is served immutable for a year too, so the page names the
   build it wants: without the hash a returning reader kept the old sheet */
let CSS = 'css/styles.min.css';
try {
  const buf = await readFile(path.join(ROOT, 'css', 'styles.min.css'));
  CSS += '?v=' + createHash('sha256').update(buf).digest('hex').slice(0, 10);
} catch (err) { /* the page still works without the version */ }

const readJson = async (rel, fallback) => {
  try { return JSON.parse(await readFile(path.join(ROOT, rel), 'utf8')); } catch (err) { return fallback; }
};

const decode = (s) => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&apos;|&#0?39;|&rsquo;|&lsquo;/g, "'")
  .replace(/&ldquo;|&rdquo;/g, '"').replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const esc = (s) => decode(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const now = new Date();
const nowMs = now.getTime();
const week = weekStartOf(now);
const fresh = (items) => (Array.isArray(items) ? items : [])
  .map((it) => ({ it, at: new Date(it.date).getTime() }))
  .filter((row) => Number.isFinite(row.at) && row.at >= nowMs - WEEK_MS && row.at <= nowMs + 6 * 3600 * 1000)
  .sort((a, b) => b.at - a.at)
  .map((row) => row.it);

const news = fresh((await readJson('news.json', { items: [] })).items).slice(0, 6);
const dancehall = fresh((await readJson('dancehall.json', { items: [] })).items).slice(0, 6);
const chart = (await readJson('dancehall/artists.json', { rows: [] })).rows || [];
const vote = await readJson('dancehall/vote-winner.json', null);

const template = await readFile(path.join(ROOT, 'guides.html'), 'utf8');
const header = (template.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0];
const footer = (template.match(/<footer[\s\S]*?<\/footer>/) || [''])[0];

const card = (it, folder) => {
  const href = it.post ? folder + '/' + String(it.post).replace(/^\/+/, '').replace(/\.html$/, '') : (it.link || '#');
  const ext = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
  const ms = new Date(it.date).getTime();
  return '        <article class="news-card">\n' +
    '          <div class="news-meta"><span class="news-source">' + esc(it.source || 'Wire') + '</span>' +
    (Number.isFinite(ms) ? ' <time datetime="' + new Date(ms).toISOString().slice(0, 10) + '">' + fmtDate(ms) + '</time>' : '') + '</div>\n' +
    '          <h3><a href="' + esc(href) + '"' + ext + '>' + esc(it.title || 'Story') + '</a></h3>\n' +
    (it.excerpt ? '          <p class="news-excerpt">' + esc(String(it.excerpt).slice(0, 220)) + '</p>\n' : '') +
    '        </article>';
};
const cards = (items, folder, empty) => (items.length
  ? items.map((it) => card(it, folder)).join('\n')
  : '        <p class="form-note">' + empty + '</p>');

const top5 = chart.slice(0, 5).map((r) =>
  '          <li><a href="dancehall/artists/' + esc(r[7]) + '">' + esc(r[2]) + '</a> — No. ' + esc(r[0]) + '</li>').join('\n');
const winner = vote && vote.slug && !vote.none && Number(vote.n) > 0 && vote.week === week ? vote : null;
const minVotes = vote && Number(vote.min) ? Number(vote.min) : 3;

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>This Week on Tube Media — Creator News, Dancehall and the Chart</title>
<meta name="description" content="The week on Tube Media in one page: the newest creator money news, dancehall stories, the Artist 100 top five and the calculators to go with them.">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${SITE}/this-week">
<meta name="theme-color" content="#0a0a0c">
<meta property="og:type" content="website">
<meta property="og:title" content="This week on Tube Media">
<meta property="og:description" content="The week on Tube Media in one page: creator news, dancehall stories, the chart and the calculators.">
<meta property="og:url" content="${SITE}/this-week">
<meta property="og:image" content="${SITE}/images/og/this-week.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="This week on Tube Media">
<meta name="twitter:image" content="${SITE}/images/og/this-week.png">
<meta name="twitter:image:alt" content="This week on Tube Media">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="This week on Tube Media">
<meta name="twitter:description" content="The week on Tube Media in one page: creator news, dancehall stories, the chart and the calculators.">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="manifest.json">
<link rel="stylesheet" href="${CSS}">
</head>
<body data-page="weekly">
<a class="skip-link" href="#main">Skip to content</a>

${header}

<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span aria-hidden="true">/</span> <span>This week</span>
      </nav>
      <span class="kicker">Week of ${esc(weekLabelOf(week))}</span>
      <h1>This week on <span class="hl-lime">Tube Media</span></h1>
      <p class="lead">What went up in the last seven days: the creator money stories, the dancehall wire, this week's Artist 100 top five and the readers' favourite, with the calculators that go with them.</p>
    </div>
  </section>

  <section class="section" id="money">
    <div class="wrap">
      <div class="section-head">
        <span class="kicker">The money</span>
        <h2>Work out your <span class="hl-lime">own number</span></h2>
        <p>Three calculators that answer most questions in under a minute. Each runs in your browser, asks for the smallest set of inputs and shows a realistic range.</p>
      </div>
      <div class="grid grid--3">
        <a class="card guide-card" href="tools/earnings-calculator">
          <span class="guide-tag">YouTube · TikTok</span>
          <h3>Earnings calculator</h3>
          <p>What your views pay on YouTube long-form, Shorts and TikTok Creator Rewards, by niche and country.</p>
          <span class="card-link">Open calculator →</span>
        </a>
        <a class="card guide-card" href="tools/sponsorship-calculator">
          <span class="guide-tag">Brand deals</span>
          <h3>Brand deal calculator</h3>
          <p>What to charge for a dedicated video, an integration, a Short, a TikTok or an Instagram post.</p>
          <span class="card-link">Open calculator →</span>
        </a>
        <a class="card guide-card" href="tools/tax-set-aside-calculator">
          <span class="guide-tag">Tax</span>
          <h3>Tax set-aside calculator</h3>
          <p>How much of each payout to put aside for tax, by country and by how much you expect to earn this year.</p>
          <span class="card-link">Open calculator →</span>
        </a>
      </div>
    </div>
  </section>

  <section class="section" id="news">
    <div class="wrap">
      <div class="section-head">
        <span class="kicker">The wire</span>
        <h2>The week in <span class="hl-lime">creator news</span></h2>
        <p>The newest creator economy stories on the <a href="news">news wire</a>, from the last seven days.</p>
      </div>
      <div class="news-list">
${cards(news, 'news', 'Nothing has come over the wire in the last seven days — the feed is on the <a href="news">news page</a>.')}
      </div>
      <div class="section-foot">
        <a class="btn btn--ghost" href="news">All creator news</a>
      </div>
    </div>
  </section>

  <section class="section" id="dancehall">
    <div class="wrap">
      <div class="section-head">
        <span class="kicker">Dancehall</span>
        <h2>The week in <span class="hl-lime">dancehall</span></h2>
        <p>The Artist 100 top five, who readers are voting for, and the newest stories on the <a href="dancehall/">dancehall timeline</a>.</p>
      </div>
      <div class="grid grid--2">
        <article class="card">
          <h3>Artist 100 — top five</h3>
          <ol class="link-grid">
${top5}
          </ol>
          <p class="form-note">Chart positions are the Artist 100's own scoring. <a href="dancehall/artist-100">The full chart</a> · <a href="dancehall/artists/">Every artist page</a></p>
        </article>
        <article class="card">
          <h3>Readers' favourite this week</h3>
${winner
    ? '          <p class="vote-winner">This week\'s fans\' favourite so far: <a href="dancehall/artists/' + esc(winner.slug) + '">' + esc(winner.name) + '</a> — ' + esc(winner.n) + ' vote' + (Number(winner.n) === 1 ? '' : 's') + '.</p>\n'
    : '          <p>No winner yet this week: the poll names an artist once they reach ' + esc(minVotes) + ' votes.</p>\n'}
          <p class="form-note"><a href="dancehall/artists/">Vote for your favourite artist</a> — one vote a visitor a day, no sign-up, and each week starts fresh.</p>
        </article>
      </div>
      <div class="news-list" style="margin-top:1.6rem">
${cards(dancehall, 'dancehall', 'No dancehall stories in the last seven days — the timeline is on the <a href="dancehall/">dancehall page</a>.')}
      </div>
      <div class="section-foot">
        <a class="btn btn--ghost" href="dancehall/">The dancehall timeline</a>
      </div>
    </div>
  </section>

  <section class="section" id="more">
    <div class="wrap">
      <div class="article">
        <h2>Find anything on the site</h2>
        <p>Every calculator, guide, answer and story is free, runs without an account and is listed in one search. If you came here from a link and want something specific, start with one of these.</p>
        <ul class="link-grid">
          <li><a href="search">Search every page on Tube Media</a></li>
          <li><a href="guides">Every creator money guide</a></li>
          <li><a href="answers">Straight answers to common questions</a></li>
          <li><a href="web">Search the web</a></li>
        </ul>
      </div>
    </div>
  </section>
</main>

${footer}

<script src="${CORE}" defer></script>
</body>
</html>
`;

let before = '';
try { before = await readFile(OUT, 'utf8'); } catch (err) { before = ''; }
if (before === page) {
  console.log('[weekly] this-week.html is already up to date');
} else {
  await writeFile(OUT, page, 'utf8');
  console.log('[weekly] this-week.html written — week of ' + weekLabelOf(week) + ' (' + news.length + ' news, ' + dancehall.length + ' dancehall)');
}
