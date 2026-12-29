/* Tube Media — the dancehall and reggae artists on the Artist 100 chart with
   the most monthly listeners on Spotify, ranked from No. 1 to No. 100.

   Figures are Spotify's public monthly-listener counts, read from Kworb's
   public aggregate of them (kworb.net/spotify/listeners.html and the pages
   after it). Nothing is estimated: an artist appears only when Kworb lists
   them by exact name and they are on our chart. Refreshed once a day; a run
   that cannot reach Kworb leaves the page as it was. No dependencies.

   Runs from the GitHub Action (artists.yml) or by hand:
   `node scripts/build-spotify-top.mjs` */
import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://youtubemedia.com';
const ROOT = new URL('../', import.meta.url);
const SRC = 'https://kworb.net/spotify/';
const MAX_PAGES = 30;
const LIMIT = 100;
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* matching is by the name as Spotify's data spells it, with only the handful
   of differences below bridged — no fuzzy guessing, which would pull in the
   wrong artist (a Sanchez, a Luciano) */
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
const fmtM = (n) => !Number.isFinite(n) ? '—' : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'
  : n >= 1e3 ? (n / 1e3).toFixed(0) + 'K' : String(n);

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

  /* the peak column is "smaller", or "smaller newp" when it is a new peak, and
     the column before it (a previous peak rank) is sometimes there, sometimes
     classed "newp" and sometimes empty */
  const rowRe = /<tr><td>(\d+)<\/td><td class="text"><div><a href="([^"]+)">([^<]+)<\/a><\/div><\/td><td[^>]*>([\d,]+)<\/td><td[^>]*>(-?[\d,]+)<\/td>(?:<td[^>]*>[\d,]*<\/td>)?<td class="smaller[^"]*">([\d,]*)<\/td><\/tr>/g;
  const found = new Map();
  for (let page = 1; page <= MAX_PAGES && found.size < LIMIT; page += 1) {
    const file = page === 1 ? 'listeners.html' : 'listeners' + page + '.html';
    let html = '';
    try {
      const res = await fetch(SRC + file, {
        headers: { 'user-agent': BROWSER_UA, accept: 'text/html' },
        signal: AbortSignal.timeout(20000)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      html = await res.text();
    } catch (err) {
      if (!found.size) throw err;
      /* the list ends somewhere: keep what was already read */
      console.warn(`[spotify] ${file} skipped: ${err.message}`);
      break;
    }
    let m;
    rowRe.lastIndex = 0;
    while ((m = rowRe.exec(html))) {
      const kwRank = Number(m[1]);
      const rawName = m[3].replace(/&amp;/g, '&').trim();
      const listeners = Number(m[4].replace(/,/g, ''));
      const daily = Number(m[5].replace(/,/g, ''));
      const peak = Number((m[6] || '').replace(/,/g, '')) || 0;
      if (!Number.isFinite(listeners) || listeners <= 0) continue;
      const hit = lookup(rawName);
      if (!hit) continue;
      const prev = found.get(hit.slug);
      if (!prev || listeners > prev.listeners) {
        found.set(hit.slug, {
          artist: hit.name, slug: hit.slug, chartRank: hit.chartRank,
          spotifyName: rawName, listeners, daily, peak, kworbRank: kwRank
        });
      }
    }
  }
  const list = Array.from(found.values()).sort((a, b) => b.listeners - a.listeners).slice(0, LIMIT);
  if (list.length < 10) throw new Error('only ' + list.length + ' chart artists matched on Kworb — leaving the page as it was');

  const today = new Date().toISOString().slice(0, 10);
  const data = {
    updated: today,
    week: chart.week || '',
    source: SRC + 'listeners.html',
    sourceName: 'Kworb — Spotify top artists by monthly listeners',
    note: 'Monthly listeners are Spotify\'s own public figure for an artist, as aggregated by Kworb. Artists are the ones on the Tube Media Artist 100 chart.',
    items: list.map((it, i) => ({
      rank: i + 1, artist: it.artist, slug: it.slug, chartRank: it.chartRank,
      listeners: it.listeners, daily: it.daily, peak: it.peak || null, kworbRank: it.kworbRank
    }))
  };
  await writeFile(new URL('dancehall/spotify-top-100.json', ROOT), JSON.stringify(data, null, 1) + '\n', 'utf8');

  /* the same ranking as a file anyone can open in a spreadsheet */
  const csvCell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const csv = ['rank,artist,monthly_listeners,daily_change,peak,kworb_rank,date']
    .concat(data.items.map((it) => [it.rank, csvCell(it.artist), it.listeners, it.daily, it.peak || '', it.kworbRank, today].join(',')))
    .join('\n') + '\n';
  await writeFile(new URL('dancehall/spotify-top-100.csv', ROOT), csv, 'utf8');

  /* the ranking kept day by day, so the page can say who has climbed since a
     week ago and the artist pages can show a listener history of their own */
  const histPath = new URL('dancehall/spotify-history.json', ROOT);
  let hist = { days: [] };
  try {
    const kept = JSON.parse(await readFile(histPath, 'utf8'));
    if (kept && Array.isArray(kept.days)) hist = kept;
  } catch (err) { /* the first run */ }
  const snap = { date: today, values: {}, ranks: {} };
  for (const it of data.items) { snap.values[it.slug] = it.listeners; snap.ranks[it.slug] = it.rank; }
  hist.days = (hist.days || []).filter((d) => d && d.date && d.date !== today);
  hist.days.push(snap);
  hist.days.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  hist.days = hist.days.slice(-120);
  await writeFile(histPath, JSON.stringify(hist) + '\n', 'utf8');

  /* the newest snapshot at least six days old: the week the page compares with */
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
  const url = SITE + '/dancehall/spotify-top-100.html';
  const full = list.length >= LIMIT;
  const names = full ? 'top 100' : 'top ' + list.length;

  const tableRows = data.items.map((it) => {
    const name = '<a href="artists/' + esc(it.slug) + '.html">' + esc(it.artist) + '</a>';
    const change = it.daily > 0 ? '+' + it.daily.toLocaleString('en-US') : it.daily.toLocaleString('en-US');
    const peak = it.peak ? fmtM(it.peak) : '—';
    const was = moveOf(it.slug);
    const move = !past ? '' : (was === null || was === 0 ? '<td>new</td>' : (was > it.rank ? '<td>▲ ' + (was - it.rank) + '</td>' : was < it.rank ? '<td>▼ ' + (it.rank - was) + '</td>' : '<td>—</td>'));
    return '            <tr><td>' + it.rank + '</td><td>' + name + '</td><td>' + it.listeners.toLocaleString('en-US') + '</td><td>' + esc(change) + '</td><td>' + esc(peak) + '</td>' + move + '</tr>';
  }).join('\n');
  const sinceHead = past ? '<th>Since ' + esc(dayText(past.date)) + '</th>' : '';


  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dancehall ${names} on Spotify — most monthly listeners, ranked</title>
<meta name="description" content="The ${list.length} dancehall and reggae artists on the Artist 100 chart with the most monthly listeners on Spotify, ranked from No. 1 with their listener counts, daily change and peak, updated daily.">
<meta name="keywords" content="dancehall top 100, dancehall spotify, dancehall artists spotify listeners, reggae spotify monthly listeners, most streamed dancehall artists, dancehall chart, spotify dancehall 2026">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:title" content="Dancehall ${names} on Spotify — most monthly listeners">
<meta property="og:description" content="The dancehall and reggae artists on our Artist 100 chart with the most monthly listeners on Spotify, ranked from No. 1 and updated daily.">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/tube-media.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Dancehall ${names} on Spotify">
<meta name="twitter:description" content="Most monthly listeners on Spotify among the dancehall and reggae artists on the Artist 100, ranked from No. 1 and updated daily.">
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
  name: 'Dancehall ' + names + ' on Spotify by monthly listeners',
  description: 'The dancehall and reggae artists on the Tube Media Artist 100 chart with the most monthly listeners on Spotify, ranked with listener counts, daily change and peak.',
  url: url,
  temporalCoverage: today,
  isAccessibleForFree: true,
  creator: { '@type': 'Organization', name: 'Tube Media', url: SITE + '/' },
  isBasedOn: SRC + 'listeners.html',
  distribution: [
    { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + '/dancehall/spotify-top-100.json' }
  ]
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
    { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
    { '@type': 'ListItem', position: 4, name: 'Spotify ' + names, item: url }
  ]
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Dancehall ' + names + ' on Spotify — ranked by monthly listeners',
  description: 'The dancehall and reggae artists on the Tube Media Artist 100 chart with the most monthly listeners on Spotify, in order.',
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
        <a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>Spotify ${names}</span>
      </nav>
      <span class="kicker">Spotify · monthly listeners</span>
      <h1>Dancehall ${names} <span class="hl-lime">on Spotify</span></h1>
      <p class="lead">The ${list.length} dancehall and reggae artists on our Artist 100 chart that Spotify lists, ranked by monthly listeners — ${full ? 'all one hundred' : 'every chart artist with a published figure today'}. Monthly listeners are Spotify's own public figure for an artist: how many people listened to them in the last 28 days, counted once per person. The numbers below are read from Kworb's public aggregate of that data, updated ${esc(today)}.</p>
    </div>
  </section>
  <section class="section" style="padding-top:.6rem">
    <div class="wrap post-layout">
      <div>
      <div class="table-wrap"><table>
        <thead><tr><th>No.</th><th>Artist</th><th>Monthly listeners</th><th>Today</th><th>Peak</th>${sinceHead}</tr></thead>
        <tbody>
${tableRows}
        </tbody>
      </table></div>
      <p class="form-note">Updated ${esc(today)}. Monthly listeners come from Spotify, aggregated by <a href="${SRC}listeners.html" target="_blank" rel="noopener noreferrer">Kworb</a>; an artist is listed only when they are on the <a href="artist-100.html">Artist 100 chart</a> and Spotify's figure for them is published. "Today" is the change in listeners since the day before, and "Peak" is the highest monthly-listener figure the artist has reached. Their name links to the artist's chart page; for the chart itself see <a href="artist-100.html">the Artist 100</a>, <a href="artist-100-movers.html">this week's movers</a>, <a href="artist-100-history.html">the week-by-week history</a> and <a href="charts-data.html">these rankings as CSV</a>.</p>
      <div class="article">
${moversHtml}        <h2>What the numbers mean</h2>
        <p><strong>Monthly listeners</strong> is not the same as streams. A listener counts once however many times they played the artist in the last 28 days, so an artist with a single huge song and an artist with a deep catalogue can show very different streams at a similar listener count. It is the figure Spotify prints on every artist page, which makes it the one Spotify number that can be compared across artists.</p>
        <p><strong>Daily change</strong> moves with releases, playlists and tours — a new single or a festival run shows up in the next day's number. <strong>Peak</strong> is the highest figure the artist has reached since Kworb began keeping the record.</p>
        <h2>Why this list and not a chart of songs</h2>
        <p>Spotify does not publish per-song stream counts in a feed, and the country charts it does publish are not split by genre. Monthly listeners is the one public artist figure that is the same for everyone, so this page ranks on that and says so. It covers the 100 dancehall and reggae artists on the <a href="artist-100.html">Artist 100</a> — the same chart that decides who has a page on this site — so a new name on the chart can appear here, and an artist who falls off it leaves. For the Apple side of the chart, see <a href="itunes-top-100.html">Dancehall on iTunes and Apple Music</a>.</p>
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
  const htmlUrl = new URL('dancehall/spotify-top-100.html', ROOT);
  let old = '';
  try { old = await readFile(htmlUrl, 'utf8'); } catch (err) { old = ''; }
  if (old !== html) await writeFile(htmlUrl, html, 'utf8');

  /* the old top-20 address sends readers on to this one */
  try {
    const stub = new URL('dancehall/spotify-top-20.html', ROOT);
    let exists = '';
    try { exists = await readFile(stub, 'utf8'); } catch (err) { exists = ''; }
    if (!/http-equiv="refresh"/.test(exists)) {
      await writeFile(stub, '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="refresh" content="0; url=spotify-top-100.html">\n<link rel="canonical" href="' + url + '">\n<meta name="robots" content="noindex,follow">\n<title>Dancehall top 100 on Spotify — moved</title>\n</head>\n<body>\n<p>This page has moved to <a href="spotify-top-100.html">Dancehall top 100 on Spotify</a>.</p>\n</body>\n</html>\n', 'utf8');
    }
  } catch (err) { /* the old address is optional */ }

  /* the sitemap lists the page beside the other chart pages, and drops the
     retired top-20 address */
  try {
    const smPath = new URL('sitemap.xml', ROOT);
    let sm = await readFile(smPath, 'utf8');
    const clean = sm
      .replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/spotify-top-(?:20|100)\.html<\/loc>[\s\S]*?<\/url>/g, '');
    const block = '  <url>\n    <loc>' + url + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>';
    const anchor = clean.indexOf('<loc>' + SITE + '/dancehall/artist-100-movers.html</loc>');
    const anchorEnd = anchor > -1 ? clean.indexOf('</url>', anchor) : -1;
    const next = anchorEnd > -1 ? clean.slice(0, anchorEnd + 6) + '\n' + block + clean.slice(anchorEnd + 6)
      : clean.replace('</urlset>', block + '\n</urlset>');
    if (next !== sm) await writeFile(smPath, next, 'utf8');
  } catch (err) {
    console.warn('[spotify] sitemap not updated: ' + err.message);
  }

  console.log('[spotify] wrote the top ' + list.length + ' page (' + list[0].artist + ' ' + fmtM(list[0].listeners) + ' listeners at No. 1, ' + list.length + ' of 100 chart artists matched)');
  const hitSlugs = new Set(list.map((it) => it.slug));
  const missed = rows.map((r) => ({ name: String(r[2] || '').trim(), slug: r[7] || String(r[2] || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') }))
    .filter((r) => r.name && !hitSlugs.has(r.slug)).map((r) => r.name);
  if (missed.length) console.log('[spotify] no listener figure published: ' + missed.join(', '));
};

main().catch((err) => {
  console.warn('[spotify] ' + err.message);
  process.exitCode = 0;
});
