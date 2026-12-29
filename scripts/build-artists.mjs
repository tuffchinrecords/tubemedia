/* Tube Media — one page per Artist 100 name.
   Reads the chart in dancehall/artists.json and the timeline in dancehall.json
   and writes dancehall/artists/<slug>.html plus a hub page listing them.
   No dependencies. Runs from the GitHub Action, or by hand with
   `node scripts/build-artists.mjs`. */
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';

const SITE = 'https://youtubemedia.com';
const ROOT = new URL('../', import.meta.url);
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const artists = JSON.parse(await readFile(new URL('dancehall/artists.json', ROOT), 'utf8'));
const timeline = JSON.parse(await readFile(new URL('dancehall.json', ROOT), 'utf8'));
const page = await readFile(new URL('dancehall/index.html', ROOT), 'utf8');
const up = (s) => String(s || '').replace(/(href|src)="\.\.\//g, '$1="../../');
const headerHtml = up((page.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0]);
const footerHtml = up((page.match(/<footer[\s\S]*?<\/footer>/) || [''])[0]);
const styleHtml = (page.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n').replace(/\.\.\//g, '../../');
const scriptHtml = up((page.match(/<script src="[^"]*app[^"]*" defer><\/script>/g) || []).join('\n'));
/* the data page sits beside the timeline, one folder up from an artist page */
const headerRoot = (page.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0];
const footerRoot = (page.match(/<footer[\s\S]*?<\/footer>/) || [''])[0];
const styleRoot = (page.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n');
const scriptRoot = (page.match(/<script src="[^"]*app[^"]*" defer><\/script>/g) || []).join('\n');

const rows = (artists.rows || []).map((r) => ({
  rank: r[0], move: r[1], name: r[2], real: r[3] || '', town: r[4] || '',
  peak: r[5], weeks: r[6], slug: r[7] || slugOf(r[2])
}));
const wiki = artists.wiki || {};
/* a story is linked only when its page is really there: the timeline is
   rewritten every hour and older posts drop off it */
let postFiles = new Set();
try { postFiles = new Set(await readdir(new URL('dancehall/posts/', ROOT))); } catch (err) { /* no pages yet */ }
const items = (timeline.items || []).filter((it) => it && it.post && !it.promo
  && (!postFiles.size || postFiles.has(String(it.post).replace(/^posts\//, ''))));

/* the chart kept week by week: every run adds this week's positions, so the
   artist pages can show a real rank history once a few weeks have stacked up */
const historyUrl = new URL('dancehall/artist-history.json', ROOT);
let history = { weeks: [] };
try {
  const kept = JSON.parse(await readFile(historyUrl, 'utf8'));
  if (kept && Array.isArray(kept.weeks)) history = kept;
} catch (err) { /* the first run */ }
const weekLabel = artists.week || new Date().toISOString().slice(0, 10);
const ranksNow = {};
for (const r of rows) ranksNow[r.slug] = r.rank;
history.weeks = history.weeks.filter((w) => w && w.week !== weekLabel);
history.weeks.unshift({ week: weekLabel, ranks: ranksNow });
history.weeks = history.weeks.slice(0, 52);
await writeFile(historyUrl, JSON.stringify(history, null, 1) + '\n', 'utf8');

const historyFor = (slug) => history.weeks
  .map((w) => ({ week: w.week, rank: w.ranks ? w.ranks[slug] : undefined }))
  .filter((w) => typeof w.rank === 'number');

const storiesFor = (a) => {
  const keys = [a.name, a.real].filter(Boolean).map((s) => String(s).toLowerCase());
  return items.filter((it) => {
    const t = String(it.title || '').toLowerCase();
    return keys.some((k) => k.length > 3 && t.includes(k));
  }).slice(0, 8);
};

const dir = new URL('dancehall/artists/', ROOT);
await mkdir(dir, { recursive: true });
const written = new Set();
let built = 0;

/* which artists will have a page: only those link to each other */
const entryOf = (a) => {
  const e = wiki[a.name] || wiki[a.slug] || wiki[slugOf(a.name)];
  return (Array.isArray(e) ? String(e[1] || '') : String(e || '')).trim();
};
/* every artist on the chart gets a page, so the chart page, its data table and
   the CSV all point at a page that is really there */
const hasPage = new Set(rows.map((a) => a.slug));

for (const a of rows) {
  /* the chart file keeps each Wikipedia note under the artist's name, as
     [article title, extract] */
  const background = entryOf(a);
  const stories = storiesFor(a);

  const rankWord = a.rank === 1 ? 'No. 1' : 'No. ' + a.rank;
  const moveText = a.move === 'N' || a.move === undefined ? 'New this week'
    : a.move > 0 ? 'Up ' + a.move + ' this week'
    : a.move < 0 ? 'Down ' + Math.abs(a.move) + ' this week'
    : 'Holding steady this week';
  const fallback = a.name + ' is ' + rankWord + ' on the Artist 100, the weekly dancehall and reggae chart, ' +
    moveText.toLowerCase() + (a.town ? ', from ' + a.town : '') + '.';
  const lead = background || fallback;
  const desc = (lead.length > 60 ? lead : fallback).slice(0, 155);
  const url = SITE + '/dancehall/artists/' + a.slug + '.html';
  const neighbours = rows
    .filter((o) => o.slug !== a.slug && hasPage.has(o.slug) && Math.abs(o.rank - a.rank) <= 3)
    .sort((x, y) => Math.abs(x.rank - a.rank) - Math.abs(y.rank - a.rank))
    .slice(0, 4);

  const storyHtml = stories.length
    ? '        <h2>On the dancehall timeline</h2>\n        <ul class="link-grid">\n' +
      stories.map((it) => '          <li><a href="../' + esc(it.post) + '">' + esc(it.title) + '</a></li>').join('\n') +
      '\n        </ul>\n'
    : '';
  /* rank week by week, shown once the chart has been kept for two weeks or more */
  const weeks = historyFor(a.slug);
  const historyHtml = weeks.length > 1
    ? '        <h2>Chart history</h2>\n        <div class="table-wrap"><table><thead><tr><th>Week</th><th>Position</th></tr></thead><tbody>\n' +
      weeks.slice(0, 26).map((w) => '          <tr><td>' + esc(w.week) + '</td><td>No. ' + w.rank + '</td></tr>').join('\n') +
      '\n        </tbody></table></div>\n'
    : '';
  const aroundHtml = neighbours.length
    ? '        <h2>Around them on the chart</h2>\n        <ul class="link-grid">\n' +
      neighbours.map((o) => '          <li><a href="' + esc(o.slug) + '.html">' + esc(o.name) + ' — No. ' + o.rank + '</a></li>').join('\n') +
      '\n        </ul>\n'
    : '';

  const ldPerson = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: a.name,
    alternateName: a.real || undefined,
    description: desc,
    url,
    jobTitle: 'Dancehall and reggae artist',
    homeLocation: a.town ? { '@type': 'Place', name: a.town } : undefined,
    subjectOf: stories.slice(0, 5).map((it) => ({ '@type': 'NewsArticle', name: it.title, url: SITE + '/dancehall/' + it.post })),
    isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: SITE + '/' }
  };
  const ldBread = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
      { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
      { '@type': 'ListItem', position: 4, name: a.name, item: url }
    ]
  };

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(a.name)} — Artist 100 chart ${rankWord} | Tube Media</title>
<meta name="description" content="${esc(desc)}">
<meta name="keywords" content="${esc([a.name, a.name + ' artist 100', a.name + ' chart', a.name + ' dancehall', 'artist 100', 'dancehall chart', 'reggae chart', 'tube media'].join(', ').toLowerCase())}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
<script>(function(){var go=function(){var s=document.createElement('script');s.async=true;s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4854876269185064';s.crossOrigin='anonymous';document.head.appendChild(s);};if(window.requestIdleCallback)window.requestIdleCallback(go,{timeout:2500});else setTimeout(go,1200);})();</script>
<meta property="og:type" content="profile">
<meta property="og:title" content="${esc(a.name)} — Artist 100">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/tube-media.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Tube Media — Artist 100">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(a.name)} — Artist 100">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}/images/og/tube-media.png">
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../../apple-touch-icon.png">
<link rel="manifest" href="../../manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tube Media">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="theme-color" content="#0a0a0c">
${styleHtml}
<script type="application/ld+json">${JSON.stringify(ldPerson).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify(ldBread).replace(/</g, '\\u003c')}</script>
</head>
<body data-page="dancehall">
<a class="skip-link" href="#main">Skip to content</a>
${headerHtml}
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="../../index.html">Home</a> <span aria-hidden="true">/</span> <a href="../index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="../artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>${esc(a.name)}</span>
      </nav>
      <span class="kicker">${esc(artists.week || 'Artist 100')}</span>
      <h1>${esc(a.name)}</h1>
      <p class="lead">${esc(lead)}</p>
    </div>
  </section>
  <section class="section" style="padding-top:.6rem">
    <div class="wrap wrap--narrow">
      <div class="card">
        <span class="guide-tag">Artist 100 · this week</span>
        <h2>Chart record</h2>
        <ul>
          <li><strong>This week:</strong> ${rankWord} (${esc(moveText.toLowerCase())})</li>
          <li><strong>Peak:</strong> No. ${a.peak}</li>
          <li><strong>Weeks on chart:</strong> ${a.weeks}</li>
          ${a.real ? '<li><strong>Real name:</strong> ' + esc(a.real) + '</li>' : ''}
          ${a.town ? '<li><strong>From:</strong> ' + esc(a.town) + '</li>' : ''}
        </ul>
      </div>
      <div class="article">
        <h2>Background</h2>
        <p>${esc(background || fallback)}</p>
${historyHtml}${storyHtml}${aroundHtml}        <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly; the background line is from Wikipedia (CC BY-SA). <a href="../artist-100.html">See all 100 artists</a> · <a href="../index.html">Dancehall timeline</a>.</p>
      </div>
    </div>
  </section>
</main>
${footerHtml}
${scriptHtml}
</body>
</html>
`;
  await writeFile(new URL(a.slug + '.html', dir), html, 'utf8');
  written.add(a.slug + '.html');
  built += 1;
}

/* the hub page listing every artist that has one */
const listed = rows.filter((a) => written.has(a.slug + '.html'));
const hubUrl = SITE + '/dancehall/artists/index.html';
const hubHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Artist 100 artists — chart position, hometown and story | Tube Media</title>
<meta name="description" content="Every artist on the weekly Artist 100 chart with a page of their own: chart record, real name, hometown and the dancehall stories about them.">
<meta name="keywords" content="artist 100 artists, dancehall artists list, reggae artists list, dancehall chart artists, dancehall artists 2026, tube media">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${hubUrl}">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
<script>(function(){var go=function(){var s=document.createElement('script');s.async=true;s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4854876269185064';s.crossOrigin='anonymous';document.head.appendChild(s);};if(window.requestIdleCallback)window.requestIdleCallback(go,{timeout:2500});else setTimeout(go,1200);})();</script>
<meta property="og:type" content="website">
<meta property="og:title" content="Artist 100 artists — chart position, hometown and story">
<meta property="og:description" content="Every artist on the weekly Artist 100 chart with a page of their own.">
<meta property="og:url" content="${hubUrl}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/tube-media.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Artist 100 artists">
<meta name="twitter:description" content="Every artist on the weekly Artist 100 chart with a page of their own.">
<meta name="twitter:image" content="${SITE}/images/og/tube-media.png">
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../../apple-touch-icon.png">
<link rel="manifest" href="../../manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tube Media">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="theme-color" content="#0a0a0c">
${styleHtml}
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name: 'Artist 100 artists',
  url: hubUrl,
  description: 'Every artist on the weekly Artist 100 chart with a page of their own.',
  isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: SITE + '/' }
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
    { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
    { '@type': 'ListItem', position: 4, name: 'Artists', item: hubUrl }
  ]
}).replace(/</g, '\\u003c')}</script>
</head>
<body data-page="dancehall">
<a class="skip-link" href="#main">Skip to content</a>
${headerHtml}
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="../../index.html">Home</a> <span aria-hidden="true">/</span> <a href="../index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="../artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>Artists</span>
      </nav>
      <span class="kicker">${esc(artists.week || 'Artist 100')}</span>
      <h1>Artist 100 <span class="hl-lime">artists</span></h1>
      <p class="lead">Every artist on the weekly chart that has a page here: their chart record, where they are from, and the dancehall stories about them.</p>
    </div>
  </section>
  <section class="section" style="padding-top:.6rem">
    <div class="wrap">
      <ul class="link-grid">
${listed.map((a) => '        <li><a href="' + esc(a.slug) + '.html">' + esc(a.name) + ' — No. ' + a.rank + '</a></li>').join('\n')}
      </ul>
      <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly. <a href="../artist-100.html">The full Artist 100 chart</a> · <a href="../artist-100-movers.html">This week's movers</a> · <a href="../spotify-top-100.html">Top 100 on Spotify</a> · <a href="../itunes-top-100.html">Top 100 on iTunes</a> · <a href="../artist-100-data.html">Chart data (CSV)</a> · <a href="../index.html">Dancehall timeline</a>.</p>
    </div>
  </section>
</main>
${footerHtml}
${scriptHtml}
</body>
</html>
`;
await writeFile(new URL('index.html', dir), hubHtml, 'utf8');

/* the chart as data: a CSV anyone can open and a page that says how to cite
   it, so a writer or a blog can use the numbers with a link back here */
const weekSlug = (() => {
  const d = new Date(String(weekLabel || '').replace(/^Week of\s+/i, ''));
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : String(weekLabel || '').replace(/[^0-9-]/g, '');
})();
const csvCell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
const csvRows = ['rank,artist,real_name,hometown,peak,weeks_on_chart,page,week'];
rows.forEach((r) => {
  csvRows.push([
    r.rank,
    csvCell(r.name),
    csvCell(r.real),
    csvCell(r.town),
    r.peak,
    r.weeks,
    'https://youtubemedia.com/dancehall/artists/' + r.slug + '.html',
    weekSlug || weekLabel
  ].join(','));
});
await writeFile(new URL('artist-100.csv', new URL('../dancehall/', import.meta.url)), csvRows.join('\n') + '\n', 'utf8');
const dataUrl = SITE + '/dancehall/artist-100-data.html';
const dataRows = rows.map((r) =>
  '        <tr><td>' + r.rank + '</td><td><a href="artists/' + esc(r.slug) + '.html">' + esc(r.name) + '</a></td>'
  + '<td>' + esc(r.town || '—') + '</td><td>' + r.peak + '</td><td>' + r.weeks + '</td></tr>').join('\n');
const dataHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Artist 100 data — weekly dancehall and reggae chart as CSV</title>
<meta name="description" content="The weekly Artist 100 dancehall and reggae chart as open data: a CSV download, the full table and a ready-to-use citation for writers and researchers.">
<meta name="keywords" content="artist 100 data, dancehall chart data, reggae chart csv, jamaican music chart dataset, dancehall chart rankings, artist 100 csv">
<link rel="canonical" href="${dataUrl}">
<meta property="og:title" content="Artist 100 data — weekly dancehall and reggae chart">
<meta property="og:description" content="The weekly Artist 100 chart as open data: CSV download, full table and a citation.">
<meta property="og:type" content="website">
<meta property="og:url" content="${dataUrl}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/tube-media.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Artist 100 data">
<meta name="twitter:description" content="The weekly dancehall and reggae chart as open data: CSV, table and citation.">
<meta name="twitter:image" content="${SITE}/images/og/tube-media.png">
<meta name="robots" content="index,follow,max-image-preview:large">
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
  name: 'Artist 100 weekly dancehall and reggae chart',
  description: 'Weekly rankings of the Artist 100 dancehall and reggae chart: rank, artist, hometown, peak position and weeks on chart.',
  url: dataUrl,
  temporalCoverage: weekSlug || weekLabel,
  isAccessibleForFree: true,
  creator: { '@type': 'Organization', name: 'Tube Media', url: SITE + '/' },
  distribution: [
    { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: SITE + '/dancehall/artist-100.csv' },
    { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + '/dancehall/artists.json' }
  ]
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/index.html' },
    { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
    { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
    { '@type': 'ListItem', position: 4, name: 'Data', item: dataUrl }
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
        <a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>Data</span>
      </nav>
      <span class="kicker">Open data</span>
      <h1>Artist 100 <span class="hl-lime">data</span></h1>
      <p class="lead">The weekly dancehall and reggae Artist 100 chart as a file you can open: rank, artist, hometown, peak position and weeks on chart for all 100 places, refreshed every week.</p>
    </div>
  </section>
  <section class="section">
    <div class="wrap wrap--narrow">
      <div class="article">
        <p>This is the same chart shown on the <a href="artist-100.html">Artist 100 page</a>, as data. It is published every week with the chart's own scoring and nothing else added — no estimates, no streams, no invented figures.</p>
        <h2>Download</h2>
        <ul>
          <li><a href="artist-100.csv">artist-100.csv</a> — every row of this week's chart (${esc(weekLabel || 'current week')}).</li>
          <li><a href="artists.json">artists.json</a> — the same rows as JSON, with the one-line background notes.</li>
        </ul>
        <h2>How to cite it</h2>
        <p>If you use the numbers in an article, a video or a report, credit them like this:</p>
        <div class="note-box"><strong>Tube Media, “Artist 100 weekly dancehall and reggae chart” — ${esc(weekLabel || 'this week')}.</strong> Available at <a href="${dataUrl}">youtubemedia.com/dancehall/artist-100-data.html</a>.</div>
        <h2>This week's chart</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>No.</th><th>Artist</th><th>Hometown</th><th>Peak</th><th>Weeks</th></tr></thead>
          <tbody>
${dataRows}
          </tbody>
        </table></div>
        <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly. <a href="artist-100.html">The full Artist 100 page</a> · <a href="artist-100-movers.html">This week's movers</a> · <a href="spotify-top-100.html">Top 100 on Spotify</a> · <a href="itunes-top-100.html">Top 100 on iTunes</a> · <a href="artists/index.html">Every artist</a> · <a href="index.html">Dancehall timeline</a>.</p>
      </div>
    </div>
  </section>
</main>
${footerRoot}
${scriptRoot}
</body>
</html>`;
await writeFile(new URL('artist-100-data.html', new URL('../dancehall/', import.meta.url)), dataHtml, 'utf8');

/* the week's movement: who rose, who is new and who slipped, straight from the
   chart's own move column — no invented claims, no streams, just the ranking */
const moversUrl = SITE + '/dancehall/artist-100-movers.html';
const risers = rows.filter((r) => typeof r.move === 'number' && r.move > 0).sort((a, b) => b.move - a.move).slice(0, 20);
const newOnes = rows.filter((r) => r.move === 'N' || r.move === undefined).slice(0, 20);
const drops = rows.filter((r) => typeof r.move === 'number' && r.move < 0).sort((a, b) => a.move - b.move).slice(0, 20);
const steady = rows.filter((r) => r.move === 0).length;
const moverLink = (r) => '<li><a href="artists/' + esc(r.slug) + '.html">' + esc(r.name) + '</a> — No. ' + r.rank + '</li>';
const moverList = (list, note) => (list.length
  ? '        <ul class="link-grid">\n' + list.map((r) => '          ' + moverLink(r)).join('\n') + '\n        </ul>\n'
  : '        <p>' + note + '</p>\n');
const moversHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Artist 100 movers — this week's risers, new entries and drops</title>
<meta name="description" content="Who moved on this week's Artist 100 dancehall and reggae chart: the biggest risers, the new entries and the artists who slipped, with each artist's chart record.">
<meta name="keywords" content="artist 100 movers, dancehall chart risers, reggae chart new entries, dancehall chart this week, artist 100, dancehall chart, tube media">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${moversUrl}">
<meta property="og:type" content="website">
<meta property="og:title" content="Artist 100 movers — this week's risers, new entries and drops">
<meta property="og:description" content="The biggest risers, the new entries and the drops on this week's Artist 100 dancehall and reggae chart.">
<meta property="og:url" content="${moversUrl}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/tube-media.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Artist 100 movers">
<meta name="twitter:description" content="Risers, new entries and drops on this week's Artist 100 dancehall and reggae chart.">
<meta name="twitter:image" content="${SITE}/images/og/tube-media.png">
<meta name="theme-color" content="#0a0a0c">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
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
  '@type': 'WebPage',
  name: 'Artist 100 movers',
  url: moversUrl,
  description: 'The biggest risers, new entries and drops on the weekly Artist 100 dancehall and reggae chart.',
  isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: SITE + '/' }
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
    { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
    { '@type': 'ListItem', position: 4, name: 'Movers', item: moversUrl }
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
        <a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>Movers</span>
      </nav>
      <span class="kicker">${esc(weekLabel || 'Artist 100')}</span>
      <h1>Artist 100 <span class="hl-lime">movers</span></h1>
      <p class="lead">Who moved on this week's chart for the week of ${esc(String(weekLabel || '').replace(/^Week of\s+/i, ''))} — the biggest risers, the new entries and the artists who slipped. Positions are the Artist 100's own scoring; every name links to its chart page.</p>
    </div>
  </section>
  <section class="section">
    <div class="wrap wrap--narrow">
      <div class="article">
        <h2>Biggest risers</h2>
${moverList(risers, 'No artist moved up this week.')}        <h2>New this week</h2>
${moverList(newOnes, 'No new entries this week.')}        <h2>Artists who slipped</h2>
${moverList(drops, 'No artist moved down this week.')}        <h2>Holding steady</h2>
        <p>${steady} artist${steady === 1 ? '' : 's'} stayed at the same position as last week.</p>
        <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly. <a href="artist-100.html">The full Artist 100 chart</a> · <a href="spotify-top-100.html">Top 100 on Spotify</a> · <a href="itunes-top-100.html">Top 100 on iTunes</a> · <a href="artist-100-data.html">Chart data (CSV)</a> · <a href="artists/index.html">Every artist</a> · <a href="index.html">Dancehall timeline</a>.</p>
      </div>
    </div>
  </section>
</main>
${footerRoot}
${scriptRoot}
</body>
</html>
`;
await writeFile(new URL('artist-100-movers.html', new URL('../dancehall/', import.meta.url)), moversHtml, 'utf8');

/* tidy away pages for artists who fell off the chart */
try {
  const existing = await readdir(dir);
  for (const name of existing) {
    if (/\.html$/.test(name) && name !== 'index.html' && !written.has(name)) await unlink(new URL(name, dir));
  }
} catch (err) { /* nothing to tidy */ }

/* the sitemap lists the hub and every artist page */
try {
  const smPath = new URL('sitemap.xml', ROOT);
  let sm = await readFile(smPath, 'utf8');
  const today = new Date().toISOString().slice(0, 10);
  const clean = sm.replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/artists\/[^<]+<\/loc>[\s\S]*?<\/url>/g, '')
    .replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/artist-100-data\.html<\/loc>[\s\S]*?<\/url>/g, '')
    .replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/artist-100-movers\.html<\/loc>[\s\S]*?<\/url>/g, '');
  const urls = [hubUrl, SITE + '/dancehall/artist-100-data.html', moversUrl].concat(Array.from(written).sort().map((f) => SITE + '/dancehall/artists/' + f));
  const blocks = urls.map((u) =>
    '  <url>\n    <loc>' + u + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.5</priority>\n  </url>'
  ).join('\n');
  const anchor = clean.indexOf('<loc>' + SITE + '/dancehall/artist-100.html</loc>');
  const anchorEnd = anchor > -1 ? clean.indexOf('</url>', anchor) : -1;
  let next = clean;
  if (anchorEnd > -1) next = clean.slice(0, anchorEnd + 6) + '\n' + blocks + clean.slice(anchorEnd + 6);
  if (next !== sm) {
    await writeFile(smPath, next, 'utf8');
    console.log('[artists] sitemap: ' + urls.length + ' artist addresses listed');
  }
} catch (err) {
  console.warn('[artists] sitemap not updated: ' + err.message);
}

console.log('[artists] wrote ' + built + ' artist pages and the hub');
