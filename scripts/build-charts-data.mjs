/* Tube Media — the streaming charts as open data: one page that hands out the
   Spotify and iTunes rankings, and the history kept of them, as CSV and JSON,
   with a citation. Reads the files the two chart builders wrote and adds the
   page to the sitemap. No dependencies.

   Runs from the GitHub Action (artists.yml) after the rankings are written, or
   by hand: `node scripts/build-charts-data.mjs` */
import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://youtubemedia.com';
const ROOT = new URL('../', import.meta.url);
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const readJson = async (rel) => {
  try { return JSON.parse(await readFile(new URL(rel, ROOT), 'utf8')); } catch (err) { return null; }
};
const exists = async (rel) => {
  try { await readFile(new URL(rel, ROOT), 'utf8'); return true; } catch (err) { return false; }
};

const spotify = await readJson('dancehall/spotify-top-100.json');
const itunes = await readJson('dancehall/itunes-top-100.json');
const spotifyDays = (await readJson('dancehall/spotify-history.json', { days: [] })) || { days: [] };
const itunesDays = (await readJson('dancehall/itunes-history.json', { days: [] })) || { days: [] };
if (!spotify && !itunes) {
  console.warn('[charts] no rankings to publish yet');
  process.exit(0);
}

const today = new Date().toISOString().slice(0, 10);
const page = await readFile(new URL('dancehall/index.html', ROOT), 'utf8');
const headerRoot = (page.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0];
const footerRoot = (page.match(/<footer[\s\S]*?<\/footer>/) || [''])[0];
const styleRoot = (page.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n');
const scriptRoot = (page.match(/<script src="[^"]*app[^"]*" defer><\/script>/g) || []).join('\n');
const url = SITE + '/dancehall/charts-data.html';

const fileRows = [];
const add = async (label, rel, note) => {
  if (!(await exists('dancehall/' + rel))) return;
  fileRows.push('          <li><a href="' + esc(rel) + '">' + esc(label) + '</a> — ' + esc(note) + '</li>');
};
await add('spotify-top-100.csv', 'spotify-top-100.csv', 'this week\'s Spotify ranking as a spreadsheet file');
await add('spotify-top-100.json', 'spotify-top-100.json', 'the same ranking as JSON, with its source and the date it was read');
await add('itunes-top-100.csv', 'itunes-top-100.csv', 'this week\'s iTunes and Apple Music chart-points ranking');
await add('itunes-top-100.json', 'itunes-top-100.json', 'the same ranking as JSON');
await add('spotify-history.json', 'spotify-history.json', 'the day-by-day listener and rank history kept (' + spotifyDays.days.length + ' days)');
await add('itunes-history.json', 'itunes-history.json', 'the day-by-day points and rank history kept (' + itunesDays.days.length + ' days)');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dancehall streaming charts as open data — Spotify and iTunes CSV</title>
<meta name="description" content="The dancehall and reggae streaming charts as open data: the Spotify monthly-listener ranking and the iTunes chart-points ranking as CSV and JSON, with their history and a citation for writers.">
<meta name="keywords" content="dancehall chart data, spotify monthly listeners csv, itunes chart points, reggae streaming data, jamaican music data, dancehall rankings dataset">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="Dancehall streaming charts as open data">
<meta property="og:description" content="The Spotify monthly-listener ranking and the iTunes chart-points ranking as CSV and JSON, with a citation.">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/tube-media.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Dancehall streaming charts as open data">
<meta name="twitter:description" content="Spotify monthly listeners and iTunes chart points for the Artist 100, as CSV and JSON.">
<meta name="twitter:image" content="${SITE}/images/og/tube-media.png">
<meta name="theme-color" content="#0a0a0c">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
<script>(function(){var go=function(){var s=document.createElement('script');s.async=true;s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4854876269185064';s.crossOrigin='anonymous';document.head.appendChild(s);};if(window.requestIdleCallback)window.requestIdleCallback(go,{timeout:2500});else setTimeout(go,1200);})();</script>
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<link rel="manifest" href="../manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tube Media">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
${styleRoot}
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Dataset',
  name: 'Dancehall streaming charts — Spotify monthly listeners and iTunes chart points',
  description: 'Daily rankings of the dancehall and reggae artists on the Tube Media Artist 100 chart by Spotify monthly listeners and by iTunes and Apple Music chart points, with the history kept of both.',
  url,
  temporalCoverage: today,
  isAccessibleForFree: true,
  creator: { '@type': 'Organization', name: 'Tube Media', url: SITE + '/' },
  isBasedOn: 'https://kworb.net/',
  distribution: [
    { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: SITE + '/dancehall/spotify-top-100.csv' },
    { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: SITE + '/dancehall/itunes-top-100.csv' },
    { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + '/dancehall/spotify-top-100.json' },
    { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + '/dancehall/itunes-top-100.json' },
    { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + '/dancehall/spotify-history.json' },
    { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + '/dancehall/itunes-history.json' }
  ]
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
    { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
    { '@type': 'ListItem', position: 4, name: 'Streaming data', item: url }
  ]
}).replace(/</g, '\\u003c')}</script>
</head>
<body data-page="dancehall">
<a class="skip-link" href="#main">Skip to content</a>
${headerRoot}
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>Streaming data</span>
      </nav>
      <span class="kicker">Open data</span>
      <h1>Dancehall streaming <span class="hl-lime">data</span></h1>
      <p class="lead">The two streaming rankings Tube Media publishes — Spotify monthly listeners and iTunes and Apple Music chart points, for the artists on the <a href="artist-100.html">Artist 100</a> — as files anyone can open, with the history the site keeps of both.</p>
    </div>
  </section>
  <section class="section">
    <div class="wrap wrap--narrow">
      <div class="article">
        <p>These are the same figures behind the <a href="spotify-top-100.html">Spotify chart</a> and the <a href="itunes-top-100.html">iTunes chart</a>, published daily with nothing added: no estimates, no projections. Where a source does not list an artist, they are absent rather than guessed at.</p>
        <h2>Download</h2>
        <ul>
${fileRows.join('\n')}
        </ul>
        <h2>What each column is</h2>
        <p><strong>Monthly listeners</strong> is Spotify's own public figure for an artist: people who played them in the last 28 days, counted once each. <strong>Daily change</strong> is the move since the day before and <strong>peak</strong> the highest figure the artist has reached. <strong>Points</strong> are Kworb's Global Digital Artist Ranking score, built from an artist's positions in the iTunes and Apple Music charts plus the other music-store charts Kworb tracks; the <strong>Kworb rank</strong> is their place in that global list.</p>
        <h2>How to cite it</h2>
        <p>If you use these numbers in an article, a video or a report, credit them like this:</p>
        <div class="note-box"><strong>Tube Media, “Dancehall streaming charts — Spotify monthly listeners and iTunes chart points” — ${esc(today)}.</strong> Available at <a href="${url}">youtubemedia.com/dancehall/charts-data.html</a>.</div>
        <p class="form-note">Sources: Spotify monthly listeners and Kworb's Global Digital Artist Ranking, read daily. The artists are the 100 on the weekly <a href="artist-100.html">Artist 100</a> — their own chart is on <a href="artist-100-data.html">the Artist 100 data page</a>. Updated ${esc(today)}.</p>
      </div>
    </div>
  </section>
</main>
${footerRoot}
${scriptRoot}
</body>
</html>
`;

const out = new URL('dancehall/charts-data.html', ROOT);
let old = '';
try { old = await readFile(out, 'utf8'); } catch (err) { old = ''; }
if (old !== html) await writeFile(out, html, 'utf8');

/* the page joins the sitemap beside the chart data */
try {
  const smPath = new URL('sitemap.xml', ROOT);
  let sm = await readFile(smPath, 'utf8');
  const clean = sm.replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/charts-data\.html<\/loc>[\s\S]*?<\/url>/g, '');
  const block = '  <url>\n    <loc>' + url + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.7</priority>\n  </url>';
  const anchor = clean.indexOf('<loc>' + SITE + '/dancehall/artist-100-data.html</loc>');
  const anchorEnd = anchor > -1 ? clean.indexOf('</url>', anchor) : -1;
  const next = anchorEnd > -1 ? clean.slice(0, anchorEnd + 6) + '\n' + block + clean.slice(anchorEnd + 6)
    : clean.replace('</urlset>', block + '\n</urlset>');
  if (next !== sm) await writeFile(smPath, next, 'utf8');
} catch (err) {
  console.warn('[charts] sitemap not updated: ' + err.message);
}

console.log('[charts] wrote charts-data.html (' + fileRows.length + ' files offered)');
