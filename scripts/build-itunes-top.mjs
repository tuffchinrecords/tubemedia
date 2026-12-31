/* Tube Media — the dancehall and reggae artists on the Artist 100 chart ranked
   on Apple's stores: their points on Kworb's Global Digital Artist Ranking,
   the Apple Music and iTunes chart score (kworb.net/itunes/ and its full
   15,000-artist list).

   Nothing is estimated: an artist appears only when Kworb lists them by exact
   name and they are on our chart. Refreshed once a day; a run that cannot
   reach Kworb leaves the page as it was. No dependencies.

   Runs from the GitHub Action (artists.yml) or by hand:
   `node scripts/build-itunes-top.mjs` */
import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://youtubemedia.com';
const ROOT = new URL('../', import.meta.url);
const SRC = 'https://kworb.net/itunes/';
const LIMIT = 100;
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ALIAS = {
  'bob marley & the wailers': 'Bob Marley',
  'bob marley and the wailers': 'Bob Marley',
  'bob marley': 'Bob Marley',
  'toots & the maytals': 'Toots & The Maytals',
  'toots and the maytals': 'Toots & The Maytals',
  'ini kamoze': 'Ini Kamoze',
  'i-octane': 'I-Octane',
  'i octane': 'I-Octane',
  'mr vegas': 'Mr. Vegas',
  'lila ike': 'Lila Ike'
};

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const fmtPts = (n) => !Number.isFinite(n) ? '—' : n >= 100 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, '');

const main = async () => {
  const chart = JSON.parse(await readFile(new URL('dancehall/artists.json', ROOT), 'utf8'));
  const rows = chart.rows || [];
  const byName = new Map();
  for (const r of rows) {
    const name = String(r[2] || '').trim();
    const slug = r[7] || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (name) byName.set(norm(name), { name, slug, chartRank: r[0] });
  }
  const lookup = (raw) => {
    const key = norm(raw);
    const alias = ALIAS[key];
    if (alias && byName.has(norm(alias))) return byName.get(norm(alias));
    return byName.get(key) || null;
  };

  const res = await fetch(SRC + 'extended.html', {
    headers: { 'user-agent': BROWSER_UA, accept: 'text/html' },
    signal: AbortSignal.timeout(25000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const doc = await res.text();

  const rowRe = /<tr><td>(\d+)<\/td><td class="mp text"><div><a href="([^"]+)">([^<]+)<\/a><\/div><\/td><td><b>([\d.]+)<\/b><\/td><\/tr>/g;
  const found = [];
  let m;
  while ((m = rowRe.exec(doc))) {
    const kwRank = Number(m[1]);
    const rawName = m[3].replace(/&amp;/g, '&').trim();
    const points = Number(m[4]);
    if (!Number.isFinite(points) || points <= 0) continue;
    const hit = lookup(rawName);
    if (!hit) continue;
    found.push({
      artist: hit.name, slug: hit.slug, chartRank: hit.chartRank,
      points: points, kworbRank: kwRank, kworbPage: 'https://kworb.net/itunes/' + m[2]
    });
  }
  const list = found.sort((a, b) => b.points - a.points || a.kworbRank - b.kworbRank).slice(0, LIMIT);
  if (list.length < 10) throw new Error('only ' + list.length + ' chart artists matched on Kworb — leaving the page as it was');

  const today = new Date().toISOString().slice(0, 10);
  const data = {
    updated: today,
    week: chart.week || '',
    source: SRC + 'extended.html',
    sourceName: 'Kworb — Global Digital Artist Ranking',
    note: 'Points are Kworb\'s Global Digital Artist Ranking score for an artist, built from their positions in the iTunes and Apple Music charts (and the other music-store charts Kworb tracks). Artists are the ones on the Tube Media Artist 100 chart.',
    items: list.map((it, i) => ({
      rank: i + 1, artist: it.artist, slug: it.slug, chartRank: it.chartRank,
      points: it.points, kworbRank: it.kworbRank
    }))
  };
  await writeFile(new URL('dancehall/itunes-top-100.json', ROOT), JSON.stringify(data, null, 1) + '\n', 'utf8');

  /* the same ranking as a file anyone can open in a spreadsheet */
  const csvCell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const csv = ['rank,artist,points,kworb_rank,date']
    .concat(data.items.map((it) => [it.rank, csvCell(it.artist), it.points, it.kworbRank, today].join(',')))
    .join('\n') + '\n';
  await writeFile(new URL('dancehall/itunes-top-100.csv', ROOT), csv, 'utf8');

  /* the ranking kept day by day, the same way the Spotify page keeps its own */
  const histPath = new URL('dancehall/itunes-history.json', ROOT);
  let hist = { days: [] };
  try {
    const kept = JSON.parse(await readFile(histPath, 'utf8'));
    if (kept && Array.isArray(kept.days)) hist = kept;
  } catch (err) { /* the first run */ }
  const snap = { date: today, values: {}, ranks: {} };
  for (const it of data.items) { snap.values[it.slug] = it.points; snap.ranks[it.slug] = it.rank; }
  hist.days = (hist.days || []).filter((d) => d && d.date && d.date !== today);
  hist.days.push(snap);
  hist.days.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  hist.days = hist.days.slice(-120);
  await writeFile(histPath, JSON.stringify(hist) + '\n', 'utf8');

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayText = (iso) => {
    const d = new Date(iso + 'T00:00:00Z');
    return Number.isFinite(d.getTime()) ? d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] : iso;
  };
  const dayMs = 24 * 3600 * 1000;
  const past = hist.days.filter((d) => Date.parse(d.date) <= Date.parse(today) - 6 * dayMs).pop() || null;
  const moveOf = (slug) => {
    if (!past || !past.ranks) return null;
    const was = past.ranks[slug];
    return typeof was === 'number' ? was : 0;
  };
  const risers = [];
  const fallers = [];
  if (past) {
    for (const it of data.items) {
      const was = moveOf(it.slug);
      if (!was) continue;
      const diff = was - it.rank;
      if (diff > 0) risers.push({ it, diff, was });
      else if (diff < 0) fallers.push({ it, diff: -diff, was });
    }
    risers.sort((a, b) => b.diff - a.diff || a.it.rank - b.it.rank);
    fallers.sort((a, b) => b.diff - a.diff || a.it.rank - b.it.rank);
  }
  const moverHtml = (rowsIn) => '<ul class="link-grid">\n' + rowsIn.slice(0, 8).map((r) =>
    '          <li><a href="artists/' + esc(r.it.slug) + '.html">' + esc(r.it.artist) + '</a> — No. ' + r.it.rank +
    ' <span>(was No. ' + r.was + ')</span></li>').join('\n') + '\n        </ul>';
  const moversHtml = past && (risers.length || fallers.length)
    ? '        <h2>Moved since ' + esc(dayText(past.date)) + '</h2>\n' +
      (risers.length ? '        <p><strong>Climbed:</strong></p>\n        ' + moverHtml(risers) + '\n' : '') +
      (fallers.length ? '        <p><strong>Slipped:</strong></p>\n        ' + moverHtml(fallers) + '\n' : '') +
      '        <p class="form-note">Positions are compared with this page as it stood on ' + esc(past.date) +
      ', the last time it was at least six days old. An artist new to the list since then has no earlier position.</p>\n'
    : '';

  /* the page reuses the dancehall timeline's header, footer and styles */
  const page = await readFile(new URL('dancehall/index.html', ROOT), 'utf8');
  const headerRoot = (page.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0];
  const footerRoot = (page.match(/<footer[\s\S]*?<\/footer>/) || [''])[0];
  const styleRoot = (page.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n');
  const scriptRoot = (page.match(/<script src="[^"]*app[^"]*" defer><\/script>/g) || []).join('\n');
  const url = SITE + '/dancehall/itunes-top-100.html';
  const full = list.length >= LIMIT;
  const names = full ? 'top 100' : 'top ' + list.length;

  const tableRows = data.items.map((it) => {
    const name = '<a href="artists/' + esc(it.slug) + '.html">' + esc(it.artist) + '</a>';
    const was = moveOf(it.slug);
    const move = !past ? '' : (was === null || was === 0 ? '<td>new</td>' : (was > it.rank ? '<td>▲ ' + (was - it.rank) + '</td>' : was < it.rank ? '<td>▼ ' + (it.rank - was) + '</td>' : '<td>—</td>'));
    return '            <tr><td>' + it.rank + '</td><td>' + name + '</td><td>' + esc(fmtPts(it.points)) + '</td><td>#' + it.kworbRank + '</td>' + move + '</tr>';
  }).join('\n');
  const sinceHead = past ? '<th>Since ' + esc(dayText(past.date)) + '</th>' : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dancehall ${names} on iTunes & Apple Music — ranked</title>
<meta name="description" content="The dancehall and reggae artists on the Artist 100 chart ranked by their iTunes and Apple Music chart points, updated daily with the source of every figure.">
<meta name="keywords" content="dancehall itunes, dancehall apple music, dancehall top 100 itunes, reggae itunes chart, apple music dancehall chart, dancehall artists ranking 2026">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="Dancehall ${names} on iTunes and Apple Music">
<meta property="og:description" content="The dancehall and reggae artists on our Artist 100 chart ranked by their iTunes and Apple Music chart points, updated daily.">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/itunes-top-100.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Dancehall ${names} on iTunes">
<meta name="twitter:description" content="The dancehall and reggae artists on the Artist 100 ranked by their iTunes and Apple Music chart points, updated daily.">
<meta name="twitter:image" content="${SITE}/images/og/itunes-top-100.png">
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
  name: 'Dancehall on iTunes and Apple Music — Artist 100 ranked by chart points',
  description: 'The dancehall and reggae artists on the Tube Media Artist 100 chart ranked by their points in Kworb\'s Global Digital Artist Ranking, built from iTunes and Apple Music chart positions.',
  url: url,
  temporalCoverage: today,
  isAccessibleForFree: true,
  creator: { '@type': 'Organization', name: 'Tube Media', url: SITE + '/' },
  isBasedOn: SRC,
  distribution: [
    { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + '/dancehall/itunes-top-100.json' }
  ]
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
    { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
    { '@type': 'ListItem', position: 4, name: 'iTunes ' + names, item: url }
  ]
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Dancehall ' + names + ' on iTunes and Apple Music — ranked by chart points',
  description: 'The dancehall and reggae artists on the Tube Media Artist 100 chart ranked by their points in Kworb\'s Global Digital Artist Ranking, in order.',
  itemListOrder: 'https://schema.org/ItemListOrderAscending',
  numberOfItems: data.items.length,
  itemListElement: data.items.map((it) => ({
    '@type': 'ListItem', position: it.rank, name: it.artist, url: SITE + '/dancehall/artists/' + it.slug + '.html'
  }))
}).replace(/</g, '\\u003c')}</script>
</head>
<body data-page="dancehall">
<a class="skip-link" href="#main">Skip to content</a>
${headerRoot}
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>iTunes ${names}</span>
      </nav>
      <span class="kicker">iTunes &amp; Apple Music · chart points</span>
      <h1>Dancehall ${names} <span class="hl-lime">on iTunes</span></h1>
      <p class="lead">The ${list.length} dancehall and reggae artists on our Artist 100 chart that appear in Kworb's Global Digital Artist Ranking, ranked by their chart points. The score is built from an artist's positions on the iTunes and Apple Music charts, plus the other music-store charts Kworb tracks (Spotify, YouTube, Shazam and Deezer). Updated ${esc(today)}.</p>
    </div>
  </section>
  <section class="section" style="padding-top:.6rem">
    <div class="wrap post-layout">
      <div>
      <div class="table-wrap"><table>
        <thead><tr><th>No.</th><th>Artist</th><th>Points</th><th>Worldwide</th>${sinceHead}</tr></thead>
        <tbody>
${tableRows}
        </tbody>
      </table></div>
      <p class="form-note">Updated ${esc(today)}. Points and worldwide positions come from <a href="${SRC}" target="_blank" rel="noopener noreferrer">Kworb's Global Digital Artist Ranking</a>, which scores every artist from their chart positions each day; an artist is listed only when they are on the <a href="artist-100.html">Artist 100 chart</a> and appear in that ranking. "Worldwide" is their position in the full global list. Their name links to the artist's chart page on this site; for the chart itself see <a href="artist-100.html">the Artist 100</a>, <a href="artist-100-movers.html">this week's movers</a>, <a href="artist-100-history.html">the week-by-week history</a> and <a href="charts-data.html">these rankings as CSV</a>.</p>
      <div class="article">
${moversHtml}        <h2>What the points mean</h2>
        <p><strong>Points</strong> are Kworb's own score, not streams and not sales: each day it adds up where an artist's songs and albums sit on the iTunes and Apple Music charts around the world, and how they do on the other stores it follows. A No. 1 in a big market is worth more than a No. 40 in a small one, so a score in the hundreds usually means charting in many countries at once.</p>
        <p><strong>Worldwide</strong> is where the artist stands in the full global ranking that day — out of the 15,000 artists Kworb lists. It moves quickly: a new single or a playlist push shows up within a day, and a quiet week drops back.</p>
        <h2>Why this list and not a chart of songs</h2>
        <p>Apple does not publish an artist-level stream count, and the iTunes charts it runs are per country and per song. The Kworb ranking is the one public artist-level number for Apple's stores, so this page ranks on that and says so. It covers the 100 dancehall and reggae artists on the <a href="artist-100.html">Artist 100</a>. For the streaming side, see <a href="spotify-top-100.html">Dancehall on Spotify</a>.</p>
      </div>
      </div>
      <aside class="post-side" aria-label="Advertisement">
        <div class="ad-slot post-side-ad"><span>Advertisement</span></div>
      </aside>
    </div>
  </section>
</main>
${footerRoot}
${scriptRoot}
</body>
</html>
`;
  const htmlUrl = new URL('dancehall/itunes-top-100.html', ROOT);
  let old = '';
  try { old = await readFile(htmlUrl, 'utf8'); } catch (err) { old = ''; }
  if (old !== html) await writeFile(htmlUrl, html, 'utf8');

  /* the sitemap lists the page beside the other chart pages */
  try {
    const smPath = new URL('sitemap.xml', ROOT);
    let sm = await readFile(smPath, 'utf8');
    const clean = sm.replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/itunes-top-100(?:\.html)?<\/loc>[\s\S]*?<\/url>/g, '');
    const block = '  <url>\n    <loc>' + url.replace(/\.html$/, '') + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>';
    const anchor = clean.indexOf('<loc>' + SITE + '/dancehall/artist-100-movers</loc>');
    const anchorEnd = anchor > -1 ? clean.indexOf('</url>', anchor) : -1;
    const next = anchorEnd > -1 ? clean.slice(0, anchorEnd + 6) + '\n' + block + clean.slice(anchorEnd + 6)
      : clean.replace('</urlset>', block + '\n</urlset>');
    if (next !== sm) await writeFile(smPath, next, 'utf8');
  } catch (err) {
    console.warn('[itunes] sitemap not updated: ' + err.message);
  }

  console.log('[itunes] wrote the top ' + list.length + ' page (' + list[0].artist + ' ' + fmtPts(list[0].points) + ' points at No. 1, ' + list.length + ' of 100 chart artists matched)');
  const hitSlugs = new Set(list.map((it) => it.slug));
  const missed = rows.map((r) => ({ name: String(r[2] || '').trim(), slug: r[7] || String(r[2] || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') }))
    .filter((r) => r.name && !hitSlugs.has(r.slug)).map((r) => r.name);
  if (missed.length) console.log('[itunes] not in the ranking: ' + missed.join(', '));
};

main().catch((err) => {
  console.warn('[itunes] ' + err.message);
  process.exitCode = 0;
});
