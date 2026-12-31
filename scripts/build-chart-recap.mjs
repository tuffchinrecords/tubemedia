/* Tube Media — the weekly chart recap: one page per week of the Artist 100
   that says who leads, who moved and where the streaming numbers went.
   Everything on it is read from the chart and the daily Spotify and iTunes
   rankings this site already keeps — no estimates, no invented figures.

   Runs from the GitHub Action (artists.yml) after the chart is refreshed, or
   by hand: `node scripts/build-chart-recap.mjs` */
import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://youtubemedia.com';
const ROOT = new URL('../', import.meta.url);
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const readJson = async (rel, fallback) => {
  try { return JSON.parse(await readFile(new URL(rel, ROOT), 'utf8')); } catch (err) { return fallback; }
};

const chart = await readJson('dancehall/artists.json', null);
if (!chart || !Array.isArray(chart.rows) || !chart.rows.length) {
  console.warn('[recap] no chart to write a recap from');
  process.exit(0);
}
const rows = chart.rows.map((r) => ({
  rank: r[0], move: r[1], name: r[2], real: r[3] || '', town: r[4] || '',
  peak: r[5], weeks: r[6], slug: r[7] || slugOf(r[2])
}));
const weekLabel = String(chart.week || '');
const iso = (() => {
  const d = new Date(weekLabel.replace(/^Week of\s+/i, ''));
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
})();
const weekText = weekLabel.replace(/^Week of\s+/i, '') || iso;
const file = 'artist-100-recap-' + iso + '.html';
const url = SITE + '/dancehall/posts/' + file;

/* the page sits one folder below the dancehall page, so every shared link and
   asset in the copied header, footer and stylesheet goes up one level more */
const page = await readFile(new URL('dancehall/index.html', ROOT), 'utf8');
const up = (s) => String(s || '').replace(/(href|src)="\.\.\//g, '$1="../../');
const headerHtml = up((page.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0]);
const footerHtml = up((page.match(/<footer[\s\S]*?<\/footer>/) || [''])[0]);
const styleHtml = (page.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n').replace(/\.\.\//g, '../../');
const scriptHtml = up((page.match(/<script src="[^"]*app[^"]*" defer><\/script>/g) || []).join('\n'));

const link = (r) => '<a href="../artists/' + esc(r.slug) + '.html">' + esc(r.name) + '</a>';
const topTen = rows.slice(0, 10);
const risers = rows.filter((r) => typeof r.move === 'number' && r.move > 0).sort((a, b) => b.move - a.move).slice(0, 5);
const newOnes = rows.filter((r) => r.move === 'N' || r.move === undefined).slice(0, 5);
const drops = rows.filter((r) => typeof r.move === 'number' && r.move < 0).sort((a, b) => a.move - b.move).slice(0, 5);

/* where the streaming numbers went since the last snapshot at least six days
   old: only shown when the site has kept at least a week of history */
const dayMs = 24 * 3600 * 1000;
const snapshotBefore = (days) => {
  const list = (days || []).filter((d) => d && d.date);
  const past = list.filter((d) => Date.parse(d.date) <= Date.parse(iso) - 6 * dayMs).pop() || null;
  return { now: list.length ? list[list.length - 1] : null, past };
};
const streamMovers = (data, days, key, label) => {
  if (!data || !Array.isArray(data.items)) return '';
  const { now, past } = snapshotBefore(days);
  if (!now || !past || !past.values) return '';
  const moves = [];
  for (const it of data.items) {
    const was = past.values[it.slug];
    const has = now.values && now.values[it.slug];
    if (typeof was !== 'number' || typeof has !== 'number' || was <= 0) continue;
    const diff = has - was;
    if (diff !== 0) moves.push({ it, diff, pct: (diff / was) * 100 });
  }
  if (!moves.length) return '';
  const gained = moves.filter((m) => m.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 5);
  const lost = moves.filter((m) => m.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 5);
  const line = (m) => '          <li>' + link(m.it) + ' — ' + (m.diff > 0 ? '+' : '-') + esc(Math.abs(m.diff).toLocaleString('en-US')) +
    ' (' + (m.pct > 0 ? '+' : '') + m.pct.toFixed(1) + '%)</li>';
  return '        <h2>' + esc(label) + '</h2>\n' +
    (gained.length ? '        <p><strong>Gained since ' + esc(past.date) + ':</strong></p>\n        <ul class="link-grid">\n' + gained.map(line).join('\n') + '\n        </ul>\n' : '') +
    (lost.length ? '        <p><strong>Lost since ' + esc(past.date) + ':</strong></p>\n        <ul class="link-grid">\n' + lost.map(line).join('\n') + '\n        </ul>\n' : '');
};
const spotifyData = await readJson('dancehall/spotify-top-100.json', null);
const spotifyDays = (await readJson('dancehall/spotify-history.json', { days: [] })).days;
const itunesData = await readJson('dancehall/itunes-top-100.json', null);
const itunesDays = (await readJson('dancehall/itunes-history.json', { days: [] })).days;
const spotifyHtml = streamMovers(spotifyData, spotifyDays, 'listeners', 'On Spotify this week');
const itunesHtml = streamMovers(itunesData, itunesDays, 'points', 'On the iTunes chart this week');
/* the readers' favourite from the weekly poll, when the site has a result */
const voteWinner = await readJson('dancehall/vote-winner.json', null);
const voteHtml = (() => {
  if (!voteWinner || !voteWinner.slug || !voteWinner.week) return '';
  const start = new Date(String(voteWinner.week) + 'T00:00:00Z');
  const sameWeek = Number.isFinite(start.getTime()) && Math.abs(Date.now() - start.getTime()) < 8 * 24 * 3600 * 1000;
  if (!sameWeek) return '';
  const who = '<a href="../artists/' + esc(voteWinner.slug) + '.html">' + esc(voteWinner.name) + '</a>';
  const n = Number(voteWinner.n) || 0;
  return '        <h2>Fans\' favourite of the week</h2>\n' +
    '        <p>In the reader poll on the artist pages, ' + who + ' took the most votes this week — ' + esc(n) + ' vote' + (n === 1 ? '' : 's') + '. ' +
    'The poll is open again: <a href="../artists/index.html#vote">vote for your favourite artist</a>.</p>\n';
})();
const listHtml = (list, render) => (list.length
  ? '        <ul class="link-grid">\n' + list.map((r) => '          <li>' + render(r) + '</li>').join('\n') + '\n        </ul>\n'
  : '');

const headline = 'Artist 100 recap — week of ' + weekText;
const summary = 'Who leads the Artist 100 dancehall and reggae chart for the week of ' + weekText +
  ', who moved up, who is new and where the streaming numbers went.' +
  (voteHtml ? ' Plus the fans\' favourite from the reader poll.' : '');
const ld = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  headline,
  name: headline,
  description: summary,
  datePublished: iso,
  url,
  mainEntityOfPage: url,
  articleSection: 'Dancehall',
  author: { '@type': 'Organization', name: 'Tube Media', url: SITE + '/' },
  publisher: { '@type': 'Organization', name: 'Tube Media', url: SITE + '/' },
  isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: SITE + '/' }
};
const ldCrumbs = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
    { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
    { '@type': 'ListItem', position: 4, name: 'Recap', item: url }
  ]
};

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(headline)}</title>
<meta name="description" content="${esc(summary)}">
<meta name="keywords" content="artist 100 recap, dancehall chart this week, dancehall chart news, reggae chart, artist 100, dancehall streaming numbers">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(headline)}">
<meta property="og:description" content="${esc(summary)}">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/tube-media.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(headline)}">
<meta name="twitter:description" content="${esc(summary)}">
<meta name="twitter:image" content="${SITE}/images/og/tube-media.png">
<meta name="theme-color" content="#0a0a0c">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
<script>(function(){var go=function(){var s=document.createElement('script');s.async=true;s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4854876269185064';s.crossOrigin='anonymous';document.head.appendChild(s);};if(window.requestIdleCallback)window.requestIdleCallback(go,{timeout:2500});else setTimeout(go,1200);})();</script>
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../../apple-touch-icon.png">
<link rel="manifest" href="../../manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tube Media">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
${styleHtml}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify(ldCrumbs).replace(/</g, '\\u003c')}</script>
</head>
<body data-page="dancehall">
<a class="skip-link" href="#main">Skip to content</a>
${headerHtml}
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="../../index.html">Home</a> <span aria-hidden="true">/</span> <a href="../index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="../artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>Recap</span>
      </nav>
      <span class="kicker">Artist 100 · weekly recap</span>
      <h1>${esc(headline)}</h1>
      <p class="article-meta"><time datetime="${esc(iso)}">${esc(weekText)}</time> · <span>By Tube Media</span></p>
      <p class="lead">${esc(summary)}</p>
    </div>
  </section>
  <section class="section" style="padding-top:.6rem">
    <div class="wrap wrap--narrow">
      <div class="article">
        <h2>This week's top ten</h2>
        <ol class="link-grid">
${topTen.map((r) => '          <li>' + link(r) + ' — No. ' + r.rank + (r.town ? ', ' + esc(r.town) : '') + '</li>').join('\n')}
        </ol>
        <p class="form-note">Positions are the Artist 100's own weekly scoring. <a href="../artist-100.html">The full chart</a> lists all 100 artists with their peak and weeks on the chart.</p>
${risers.length ? '        <h2>Biggest risers</h2>\n' + listHtml(risers, (r) => link(r) + ' — up ' + r.move + ' to No. ' + r.rank) : ''}${newOnes.length ? '        <h2>New this week</h2>\n' + listHtml(newOnes, (r) => link(r) + ' — No. ' + r.rank) : ''}${drops.length ? '        <h2>Artists who slipped</h2>\n' + listHtml(drops, (r) => link(r) + ' — down ' + Math.abs(r.move) + ' to No. ' + r.rank) : ''}${voteHtml}${spotifyHtml}${itunesHtml}        <h2>Where the numbers come from</h2>
        <p>The chart positions are the Artist 100's own weekly scoring, the same figures on <a href="../artist-100.html">the Artist 100 page</a> and in <a href="../artist-100-data.html">the chart data</a>. The streaming lines compare this week's numbers with the figures this site recorded at least six days earlier, from Spotify's public monthly-listener counts and the Apple chart points that come with Kworb's global ranking — the same sources behind the <a href="../spotify-top-100.html">Spotify</a> and <a href="../itunes-top-100.html">iTunes</a> pages. Nothing on this page is estimated: where an artist has no figure published, they are left out.</p>
        <p class="form-note">Tube Media writes this recap every week from the chart and the rankings above. <a href="../index.html">The dancehall timeline</a> has the day's news, and <a href="../artist-100-movers.html">this week's movers</a> lists every rise and fall.</p>
      </div>
    </div>
  </section>
</main>
${footerHtml}
${scriptHtml}
</body>
</html>
`;

const out = new URL('dancehall/posts/' + file, ROOT);
let old = '';
try { old = await readFile(out, 'utf8'); } catch (err) { old = ''; }
if (old !== html) await writeFile(out, html, 'utf8');

/* the recap joins the sitemap beside the other story pages */
try {
  const smPath = new URL('sitemap.xml', ROOT);
  let sm = await readFile(smPath, 'utf8');
  const slug = file.replace(/\.html$/, '');
  const clean = sm.replace(new RegExp('\\s*<url>\\s*<loc>https://youtubemedia\\.com/dancehall/posts/' + slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\.html)?</loc>[\\s\\S]*?</url>', 'g'), '');
  const block = '  <url>\n    <loc>' + url.replace(/\.html$/, '') + '</loc>\n    <lastmod>' + iso + '</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>';
  const anchor = clean.indexOf('<loc>' + SITE + '/dancehall/</loc>');
  const anchorEnd = anchor > -1 ? clean.indexOf('</url>', anchor) : -1;
  const next = anchorEnd > -1 ? clean.slice(0, anchorEnd + 6) + '\n' + block + clean.slice(anchorEnd + 6)
    : clean.replace('</urlset>', block + '\n</urlset>');
  if (next !== sm) await writeFile(smPath, next, 'utf8');
} catch (err) {
  console.warn('[recap] sitemap not updated: ' + err.message);
}

/* the movers page points at this week's recap */
try {
  const moversPath = new URL('dancehall/artist-100-movers.html', ROOT);
  let movers = await readFile(moversPath, 'utf8');
  const linkLine = '        <p class="form-note"><a href="posts/' + file + '">Read the week in full: the Artist 100 recap</a></p>\n';
  const cleaned = movers.replace(/\s*<p class="form-note"><a href="posts\/artist-100-recap-[^"]*">[^<]*<\/a><\/p>\n?/g, '');
  const next = cleaned.replace(/(        <p class="form-note">Chart positions are the Artist 100)/, (m) => linkLine + m);
  if (next !== movers) await writeFile(moversPath, next, 'utf8');
} catch (err) {
  console.warn('[recap] movers page not updated: ' + err.message);
}

console.log('[recap] wrote ' + file + ' (No. 1 ' + rows[0].name + ', ' + risers.length + ' risers, ' +
  newOnes.length + ' new, ' + drops.length + ' down)');
