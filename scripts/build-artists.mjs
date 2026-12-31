/* Tube Media — one page per Artist 100 name.
   Reads the chart in dancehall/artists.json and the timeline in dancehall.json
   and writes dancehall/artists/<slug>.html plus a hub page listing them.
   No dependencies. Runs from the GitHub Action, or by hand with
   `node scripts/build-artists.mjs`. */
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { weekStartOf, weekLabelOf } from '../functions/api/_lib/week.js';

const SITE = 'https://youtubemedia.com';
const ROOT = new URL('../', import.meta.url);
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const plain = (s) => String(s || '').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim();
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const fmtNum = (n) => (Number.isFinite(n) ? (n >= 100 ? String(Math.round(n)) : String(n)) : '—');

const artists = JSON.parse(await readFile(new URL('dancehall/artists.json', ROOT), 'utf8'));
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

/* this week's reader poll winner, written by scripts/fetch-vote-winner.mjs:
   only used when it belongs to the week we are building, so a stale file from
   last week never crowns anyone */
const voteWeek = weekStartOf(new Date());
let voteWinner = null;
try {
  const w = JSON.parse(await readFile(new URL('dancehall/vote-winner.json', ROOT), 'utf8'));
  if (w && w.slug && Number(w.n) > 0 && w.week === voteWeek) voteWinner = w;
} catch (err) { /* no poll result yet */ }
const voteWeekText = weekLabelOf(voteWeek);
/* the winner's share card is drawn by scripts/build-artist-og.mjs in the SEO
   run; the page points at it only when the file is really there */
let winnerCard = false;
if (voteWinner) {
  try { await readFile(new URL('images/og/fans-favourite-' + voteWinner.week + '-' + slugOf(voteWinner.slug) + '.png', ROOT)); winnerCard = true; } catch (err) { winnerCard = false; }
}

const rows = (artists.rows || []).map((r) => ({
  rank: r[0], move: r[1], name: r[2], real: r[3] || '', town: r[4] || '',
  peak: r[5], weeks: r[6], slug: r[7] || slugOf(r[2])
}));
const wiki = artists.wiki || {};
/* every story page ever written stays on disk, so the artist pages are matched
   against the whole archive rather than the current run of the timeline: a
   story that names the artist is still a story about them a week later */
let storyPosts = [];
try {
  const postsDir = new URL('dancehall/posts/', ROOT);
  const names = (await readdir(postsDir)).filter((n) => /\.html$/.test(n));
  for (const name of names) {
    const html = await readFile(new URL(name, postsDir), 'utf8');
    const head = plain((html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1] || '');
    const when = (html.match(/<time datetime="([^"]+)"/) || [])[1] || '';
    const from = plain((html.match(/<span class="kicker">([\s\S]*?)<\/span>/) || [])[1] || '');
    if (head) storyPosts.push({ file: name, title: head, when, source: from });
  }
  storyPosts.sort((a, b) => String(b.when).localeCompare(String(a.when)) || a.file.localeCompare(b.file));
} catch (err) { /* no story pages yet */ }

/* the daily standings of the two streaming charts: the newest day says where
   the artist stands, and every day kept builds their own history table */
const readDays = async (rel) => {
  try {
    const kept = JSON.parse(await readFile(new URL(rel, ROOT), 'utf8'));
    return kept && Array.isArray(kept.days) ? kept.days : [];
  } catch (err) { return []; }
};
const spotifyDays = await readDays('dancehall/spotify-history.json');
const itunesDays = await readDays('dancehall/itunes-history.json');
const latest = (days) => (days.length ? days[days.length - 1] : null);
const spotifyNow = latest(spotifyDays);
const itunesNow = latest(itunesDays);
const streamDates = Array.from(new Set(spotifyDays.concat(itunesDays).map((d) => d && d.date).filter(Boolean))).sort().reverse();
const valOf = (day, slug) => (day && day.values && typeof day.values[slug] === 'number' ? day.values[slug] : null);
const rankOf = (day, slug) => (day && day.ranks && typeof day.ranks[slug] === 'number' ? day.ranks[slug] : null);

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
  const keys = [a.name, a.real].filter(Boolean).map((s) => String(s).trim()).filter((s) => s.length > 3);
  const out = [];
  if (!keys.length) return out;
  const res = keys.map((k) => { try { return new RegExp('(^|[^A-Za-z0-9])' + escRe(k) + '([^A-Za-z0-9]|$)', 'i'); } catch (e) { return null; } }).filter(Boolean);
  for (const post of storyPosts) {
    if (res.some((re) => re.test(post.title))) out.push(post);
    if (out.length >= 8) break;
  }
  return out;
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
    ? '        <h2>In the news</h2>\n        <p class="form-note">Headlines on the Tube Media dancehall timeline that name them.</p>\n        <ul class="link-grid">\n' +
      stories.map((it) => '          <li><a href="../posts/' + esc(it.file) + '">' + esc(it.title) + '</a></li>').join('\n') +
      '\n        </ul>\n'
    : '';
  /* rank week by week, shown once the chart has been kept for two weeks or more */
  const weeks = historyFor(a.slug);
  const historyHtml = weeks.length > 1
    ? '        <h2>Chart history</h2>\n        <div class="table-wrap"><table><thead><tr><th>Week</th><th>Position</th></tr></thead><tbody>\n' +
      weeks.slice(0, 26).map((w) => '          <tr><td>' + esc(w.week) + '</td><td>No. ' + w.rank + '</td></tr>').join('\n') +
      '\n        </tbody></table></div>\n'
    : '';
  /* the streaming standings kept day by day, and this artist's own history there */
  const spNow = valOf(spotifyNow, a.slug);
  const itNow = valOf(itunesNow, a.slug);
  const streamLines =
    (spNow !== null ? '          <li><strong>Spotify monthly listeners:</strong> ' + spNow.toLocaleString('en-US') + (spotifyNow ? ' (as of ' + esc(spotifyNow.date) + ')' : '') + '</li>\n' : '') +
    (itNow !== null ? '          <li><strong>Points on the iTunes chart:</strong> ' + esc(fmtNum(itNow)) + (itunesNow ? ' (as of ' + esc(itunesNow.date) + ')' : '') + '</li>\n' : '');
  const streamRows = streamDates.map((date) => {
    const s = spotifyDays.find((d) => d.date === date);
    const i = itunesDays.find((d) => d.date === date);
    return { date, sv: valOf(s, a.slug), sr: rankOf(s, a.slug), iv: valOf(i, a.slug), ir: rankOf(i, a.slug) };
  }).filter((r) => r.sv !== null || r.iv !== null);
  const streamHtml = streamRows.length > 1
    ? '        <h2>On Spotify and iTunes</h2>\n        <p class="form-note">Day by day, from the same rankings that fill the <a href="../spotify-top-100.html">Spotify</a> and <a href="../itunes-top-100.html">iTunes</a> pages — Spotify\'s monthly-listener figure and the points score that comes with the Apple charts.</p>\n        <div class="table-wrap"><table><thead><tr><th>Day</th><th>Spotify listeners</th><th>Spotify No.</th><th>iTunes points</th><th>iTunes No.</th></tr></thead><tbody>\n' +
      streamRows.slice(0, 14).map((r) => '          <tr><td>' + esc(r.date) + '</td><td>' + (r.sv === null ? '—' : r.sv.toLocaleString('en-US')) + '</td><td>' + (r.sr === null ? '—' : 'No. ' + r.sr) + '</td><td>' + (r.iv === null ? '—' : esc(fmtNum(r.iv))) + '</td><td>' + (r.ir === null ? '—' : 'No. ' + r.ir) + '</td></tr>').join('\n') +
      '\n        </tbody></table></div>\n'
    : '';
  const voteLine = '          <li><strong>Favourite artist?</strong> <button type="button" class="btn btn--sm vote-btn" data-vote="' + esc(a.slug) + '">Vote for ' + esc(a.name) + '</button> <span class="vote-status" data-vote-status></span></li>\n';
  const winLine = voteWinner && voteWinner.slug === a.slug
    ? '          <li><strong>Fans\' favourite:</strong> <span class="vote-winner">Voted the readers\' favourite for the week of ' + esc(voteWeekText) + ' — ' + esc(voteWinner.n) + ' vote' + (Number(voteWinner.n) === 1 ? '' : 's') + ' and counting</span></li>\n'
    : '';
  const ogImage = voteWinner && voteWinner.slug === a.slug && winnerCard
    ? SITE + '/images/og/fans-favourite-' + voteWinner.week + '-' + slugOf(voteWinner.slug) + '.png'
    : SITE + '/images/og/artist-' + a.slug + '.png';
  const ogAlt = voteWinner && voteWinner.slug === a.slug && winnerCard
    ? a.name + ', voted fans\' favourite of the week on Tube Media'
    : a.name + ' on the Artist 100 dancehall and reggae chart';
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
    subjectOf: stories.slice(0, 5).map((it) => ({ '@type': 'NewsArticle', name: it.title, url: SITE + '/dancehall/posts/' + it.file })),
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
<meta name="keywords" content="${esc([a.name, a.name + ' artist 100', a.name + ' chart', a.name + ' dancehall', 'artist 100', 'dancehall chart', 'reggae chart'].join(', ').toLowerCase())}">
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
<meta property="og:image" content="${ogImage}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(ogAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(a.name)} — Artist 100">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${ogImage}">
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
${streamLines}${winLine}${voteLine}        </ul>
      </div>
      <div class="article">
        <h2>Background</h2>
        <p>${esc(background || fallback)}</p>
${historyHtml}${streamHtml}${storyHtml}${aroundHtml}        <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly; the background line is from Wikipedia (CC BY-SA). <a href="../artist-100.html">See all 100 artists</a> · <a href="../spotify-top-100.html">Spotify chart</a> · <a href="../itunes-top-100.html">iTunes chart</a> · <a href="../index.html">Dancehall timeline</a>.</p>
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
<meta name="keywords" content="artist 100 artists, dancehall artists list, reggae artists list, dancehall chart artists, dancehall artists 2026">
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
<meta property="og:image" content="${SITE}/images/og/artist-100.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Artist 100 artists">
<meta name="twitter:description" content="Every artist on the weekly Artist 100 chart with a page of their own.">
<meta name="twitter:image" content="${SITE}/images/og/artist-100.png">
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
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Artist 100 artists — the weekly dancehall and reggae chart in order',
  description: 'Every artist on the weekly Artist 100 chart, in chart order, each with a page of their own.',
  itemListOrder: 'https://schema.org/ItemListOrderAscending',
  numberOfItems: listed.length,
  itemListElement: listed.map((a) => ({ '@type': 'ListItem', position: a.rank, name: a.name, url: SITE + '/dancehall/artists/' + a.slug + '.html' }))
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
  <section class="section" style="padding-top:.6rem" id="vote">
    <div class="wrap">
      <div class="card vote-panel">
        <span class="guide-tag">Reader poll</span>
        <h2>Who is your favourite artist this week?</h2>
        <p>Pick one name from the chart below. One vote per visitor a day, no sign-up, and the tally shows live. Each week starts fresh on Monday, and the week's leader is named on their page and in the weekly recap.</p>
${voteWinner ? '        <p class="vote-winner">This week\'s fans\' favourite so far: <a href="' + esc(voteWinner.slug) + '.html">' + esc(voteWinner.name) + '</a> — ' + esc(voteWinner.n) + ' vote' + (Number(voteWinner.n) === 1 ? '' : 's') + '.</p>\n' : ''}        <div class="vote-tally" data-vote-tally>
          <p class="form-note">Reading the votes…</p>
        </div>
      </div>
    </div>
  </section>
  <section class="section" style="padding-top:.6rem">
    <div class="wrap">
      <ul class="link-grid">
${listed.map((a) => '        <li><a href="' + esc(a.slug) + '.html">' + esc(a.name) + ' — No. ' + a.rank + '</a> <button type="button" class="vote-mini" data-vote="' + esc(a.slug) + '" aria-label="Vote for ' + esc(a.name) + ' as your favourite artist">Vote</button></li>').join('\n')}
      </ul>
      <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly. <a href="../artist-100.html">The full Artist 100 chart</a> · <a href="../artist-100-movers.html">This week's movers</a> · <a href="../spotify-top-100.html">Spotify chart</a> · <a href="../itunes-top-100.html">iTunes chart</a> · <a href="../artist-100-data.html">Chart data (CSV)</a> · <a href="../index.html">Dancehall timeline</a>.</p>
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
        <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly. <a href="artist-100.html">The full Artist 100 page</a> · <a href="artist-100-movers.html">This week's movers</a> · <a href="spotify-top-100.html">Spotify chart</a> · <a href="itunes-top-100.html">iTunes chart</a> · <a href="artists/index.html">Every artist</a> · <a href="index.html">Dancehall timeline</a>.</p>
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
<meta name="keywords" content="artist 100 movers, dancehall chart risers, reggae chart new entries, dancehall chart this week, artist 100, dancehall chart">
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
        <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly. <a href="artist-100.html">The full Artist 100 chart</a> · <a href="spotify-top-100.html">Spotify chart</a> · <a href="itunes-top-100.html">iTunes chart</a> · <a href="artist-100-data.html">Chart data (CSV)</a> · <a href="artists/index.html">Every artist</a> · <a href="index.html">Dancehall timeline</a>.</p>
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

/* the chart page carries the same ranked list, so a search engine reading it
   sees the order and the artist pages it points at */
try {
  const chartPage = new URL('dancehall/artist-100.html', ROOT);
  const before = await readFile(chartPage, 'utf8');
  const list = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Artist 100 — the weekly dancehall and reggae chart',
    description: 'The Artist 100 chart in order, every artist linking to their own chart page.',
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    numberOfItems: rows.length,
    itemListElement: rows.map((r) => ({ '@type': 'ListItem', position: r.rank, name: r.name, url: SITE + '/dancehall/artists/' + r.slug + '.html' }))
  };
  const block = '<script type="application/ld+json" data-a100-list>' + JSON.stringify(list).replace(/</g, '\\u003c') + '</script>\n';
  const clean = before.replace(/<script type="application\/ld\+json" data-a100-list>[\s\S]*?<\/script>\n?/g, '');
  const next = clean.replace('</head>', () => block + '</head>');
  if (next !== before) await writeFile(chartPage, next, 'utf8');
} catch (err) {
  console.warn('[artists] chart page list not updated: ' + err.message);
}

/* the chart week by week: every week kept in the history file becomes part of
   one page, so a reader can see how the chart has moved since it was first
   kept and the archive grows on its own each week */
const histPageUrl = SITE + '/dancehall/artist-100-history.html';
const nameOf = new Map(rows.map((r) => [r.slug, r.name]));
const weeksHtml = history.weeks.map((w) => {
  const pairs = Object.entries(w.ranks || {})
    .map(([slug, rank]) => ({ slug, rank: Number(rank), name: nameOf.get(slug) || slug.replace(/-/g, ' ') }))
    .filter((p) => Number.isFinite(p.rank))
    .sort((a, b) => a.rank - b.rank);
  if (!pairs.length) return '';
  const linkOf = (p) => (hasPage.has(p.slug) || written.has(p.slug + '.html')
    ? '<a href="artists/' + esc(p.slug) + '.html">' + esc(p.name) + '</a>'
    : esc(p.name));
  const top = pairs.filter((p) => p.rank <= 10);
  const all = pairs.slice(0, 100);
  return '        <h2>' + esc(w.week) + '</h2>\n' +
    '        <ol class="link-grid">\n' + top.map((p) => '          <li>' + linkOf(p) + ' — No. ' + p.rank + '</li>').join('\n') + '\n        </ol>\n' +
    '        <details><summary>All ' + all.length + ' positions</summary>\n        <div class="table-wrap"><table><thead><tr><th>No.</th><th>Artist</th></tr></thead><tbody>\n' +
    all.map((p) => '          <tr><td>' + p.rank + '</td><td>' + linkOf(p) + '</td></tr>').join('\n') +
    '\n        </tbody></table></div>\n        </details>\n';
}).join('\n');
if (weeksHtml.trim()) {
  const histHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Artist 100 history — every week of the dancehall chart</title>
<meta name="description" content="The Artist 100 dancehall and reggae chart week by week: the top ten and every position from each week Tube Media has kept, linked to each artist's chart page.">
<meta name="keywords" content="artist 100 history, dancehall chart history, reggae chart history, dancehall chart archive, weekly dancehall chart, artist 100">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${histPageUrl}">
<meta property="og:type" content="website">
<meta property="og:title" content="Artist 100 history — every week of the dancehall chart">
<meta property="og:description" content="The Artist 100 chart week by week, with every position from each week kept.">
<meta property="og:url" content="${histPageUrl}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${SITE}/images/og/tube-media.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Artist 100 history">
<meta name="twitter:description" content="The weekly Artist 100 dancehall and reggae chart, week by week.">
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
  '@type': 'CollectionPage',
  name: 'Artist 100 history',
  url: histPageUrl,
  description: 'The Artist 100 dancehall and reggae chart week by week, as Tube Media has kept it.',
  isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: SITE + '/' }
}).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
    { '@type': 'ListItem', position: 2, name: 'Dancehall', item: SITE + '/dancehall/index.html' },
    { '@type': 'ListItem', position: 3, name: 'Artist 100', item: SITE + '/dancehall/artist-100.html' },
    { '@type': 'ListItem', position: 4, name: 'History', item: histPageUrl }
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
        <a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="index.html">Dancehall</a> <span aria-hidden="true">/</span> <a href="artist-100.html">Artist 100</a> <span aria-hidden="true">/</span> <span>History</span>
      </nav>
      <span class="kicker">Week by week</span>
      <h1>Artist 100 <span class="hl-lime">history</span></h1>
      <p class="lead">The weekly dancehall and reggae chart as Tube Media has kept it: the top ten of every week on record, with all 100 positions a tap away. Each name links to that artist's own chart page.</p>
    </div>
  </section>
  <section class="section" style="padding-top:.6rem">
    <div class="wrap wrap--narrow">
      <div class="article">
        <p class="form-note">${history.weeks.length} week${history.weeks.length === 1 ? '' : 's'} on record, newest first. The archive grows by one week every time the chart is refreshed.</p>
${weeksHtml}        <p class="form-note">Chart positions are the Artist 100's own scoring, refreshed weekly. <a href="artist-100.html">This week's chart in full</a> · <a href="artist-100-movers.html">This week's movers</a> · <a href="artist-100-data.html">Chart data (CSV)</a> · <a href="spotify-top-100.html">Spotify chart</a> · <a href="itunes-top-100.html">iTunes chart</a> · <a href="index.html">Dancehall timeline</a>.</p>
      </div>
    </div>
  </section>
</main>
${footerRoot}
${scriptRoot}
</body>
</html>
`;
  const histPath = new URL('dancehall/artist-100-history.html', ROOT);
  let oldH = '';
  try { oldH = await readFile(histPath, 'utf8'); } catch (err) { oldH = ''; }
  if (oldH !== histHtml) await writeFile(histPath, histHtml, 'utf8');
}

/* an embeddable top ten for other sites: a standalone page with no header, no
   footer, no ads and no script, so a blog or an artist's page can iframe it */
try {
  const ten = rows.slice(0, 10).map((r) =>
    '      <tr><td>' + r.rank + '</td><td><a href="https://youtubemedia.com/dancehall/artists/' + esc(r.slug) +
    '.html" target="_blank" rel="noopener">' + esc(r.name) + '</a></td><td>' + esc(r.town || '—') + '</td></tr>').join('\n');
  const embedHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Artist 100 — top ten</title>
<meta name="robots" content="noindex,follow">
<style>
  :root{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;padding:14px;background:#0a0a0c;color:#f6f3ec;font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  .k{font-size:.66rem;letter-spacing:.16em;text-transform:uppercase;color:#c8ff2e;font-weight:700}
  h1{margin:.25rem 0 .1rem;font-size:1.05rem;letter-spacing:.02em;text-transform:uppercase}
  p{margin:0 0 10px;font-size:.76rem;color:#9a9aa8}
  table{width:100%;border-collapse:collapse;font-size:.9rem}
  th,td{text-align:left;padding:.4rem .45rem;border-bottom:1px solid #2a2a35}
  th{font-size:.66rem;letter-spacing:.12em;text-transform:uppercase;color:#9a9aa8}
  td:first-child{width:2.2rem;font-weight:700;color:#c8ff2e}
  a{color:#4da6ff;text-decoration:none}
  a:hover{text-decoration:underline}
  .f{margin-top:10px;font-size:.72rem;color:#9a9aa8}
  .f a{color:#ff2e88}
</style>
</head>
<body>
  <span class="k">${esc(artists.week || 'Artist 100')}</span>
  <h1>Artist 100 — top ten</h1>
  <p>The weekly dancehall and reggae chart.</p>
  <table>
    <thead><tr><th>No.</th><th>Artist</th><th>From</th></tr></thead>
    <tbody>
${ten}
    </tbody>
  </table>
  <p class="f">Chart: <a href="https://youtubemedia.com/dancehall/artist-100.html" target="_blank" rel="noopener">Tube Media Artist 100</a></p>
</body>
</html>
`;
  const embPath = new URL('dancehall/artist-100-embed.html', ROOT);
  let oldE = '';
  try { oldE = await readFile(embPath, 'utf8'); } catch (err) { oldE = ''; }
  if (oldE !== embedHtml) await writeFile(embPath, embedHtml, 'utf8');
} catch (err) {
  console.warn('[artists] embed page not written: ' + err.message);
}

/* pages for artists who fell off the chart are removed, and a redirect is left
   in _redirects so an old link or a search result that still names the address
   lands on the artists hub instead of a 404 */
const removed = [];
try {
  const existing = await readdir(dir);
  for (const name of existing) {
    if (/\.html$/.test(name) && name !== 'index.html' && !written.has(name)) {
      await unlink(new URL(name, dir));
      removed.push(name.replace(/\.html$/, ''));
    }
  }
} catch (err) { /* nothing to tidy */ }
if (removed.length) {
  try {
    const rPath = new URL('_redirects', ROOT);
    let txt = '';
    try { txt = await readFile(rPath, 'utf8'); } catch (err) { txt = ''; }
    const OPEN = '# artist pages that left the chart — managed by scripts/build-artists.mjs';
    const CLOSE = '# end artist redirects';
    const blockRe = new RegExp('\\n?' + escRe(OPEN) + '[\\s\\S]*?' + escRe(CLOSE) + '\\n?');
    const prev = (txt.match(new RegExp(escRe(OPEN) + '([\\s\\S]*?)' + escRe(CLOSE))) || [])[1] || '';
    const lines = prev.split('\n').map((s) => s.trim()).filter(Boolean);
    for (const slug of removed) {
      const plain = '/dancehall/artists/' + slug;
      if (!lines.some((l) => l.startsWith(plain + ' ') || l.startsWith(plain + '.html '))) {
        lines.push(plain + '.html  /dancehall/artists/  301');
        lines.push(plain + '  /dancehall/artists/  301');
      }
    }
    while (lines.length > 300) lines.shift();
    const base = txt.replace(blockRe, '').replace(/\s+$/, '');
    const next = base + '\n\n' + OPEN + '\n' + lines.join('\n') + '\n' + CLOSE + '\n';
    if (next !== txt) await writeFile(rPath, next, 'utf8');
    console.log('[artists] ' + removed.length + ' artist page(s) removed, redirects kept in _redirects');
  } catch (err) {
    console.warn('[artists] redirects not updated: ' + err.message);
  }
}

/* the sitemap lists the hub and every artist page */
try {
  const smPath = new URL('sitemap.xml', ROOT);
  let sm = await readFile(smPath, 'utf8');
  const today = new Date().toISOString().slice(0, 10);
  const clean = sm.replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/artists\/[^<]*<\/loc>[\s\S]*?<\/url>/g, '')
    .replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/artist-100-data(?:\.html)?<\/loc>[\s\S]*?<\/url>/g, '')
    .replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/artist-100-movers(?:\.html)?<\/loc>[\s\S]*?<\/url>/g, '')
    .replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/dancehall\/artist-100-history(?:\.html)?<\/loc>[\s\S]*?<\/url>/g, '');
  /* the sitemap names the clean address of every page */
  const cleanLoc = (u) => String(u).replace(/index\.html$/, '').replace(/\.html$/, '');
  const urls = [cleanLoc(hubUrl), SITE + '/dancehall/artist-100-data', cleanLoc(moversUrl), cleanLoc(histPageUrl)]
    .concat(Array.from(written).sort().map((f) => SITE + '/dancehall/artists/' + f.replace(/\.html$/, '')));
  const blocks = urls.map((u) =>
    '  <url>\n    <loc>' + u + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.5</priority>\n  </url>'
  ).join('\n');
  const anchor = clean.indexOf('<loc>' + SITE + '/dancehall/artist-100</loc>');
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
