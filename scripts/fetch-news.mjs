#!/usr/bin/env node
/* ============================================================
   Tube Media — news wire refresher.
   Fetches public RSS feeds, keeps headline + short excerpt only,
   and writes news.json at the repo root. No dependencies.
   Runs in GitHub Actions on a schedule (see .github/workflows/news.yml).
   ============================================================ */

import { mkdir, readFile, writeFile } from 'node:fs/promises';

const FEEDS = [
  {
    name: 'Google News — YouTube monetisation',
    url: 'https://news.google.com/rss/search?q=YouTube+creator+monetization+OR+partner+program+when:7d&hl=en-US&gl=US&ceid=US:en',
    category: 'youtube',
    googleNews: true
  },
  {
    name: 'Google News — TikTok Creator Rewards',
    url: 'https://news.google.com/rss/search?q=TikTok+creator+rewards+OR+creativity+program+payments+when:7d&hl=en-US&gl=US&ceid=US:en',
    category: 'tiktok',
    googleNews: true
  },
  {
    name: 'Google News — Instagram creators',
    url: 'https://news.google.com/rss/search?q=Instagram+creators+monetization+OR+branded+content+when:7d&hl=en-US&gl=US&ceid=US:en',
    category: 'instagram',
    googleNews: true
  },
  {
    name: 'Google News — creator economy',
    url: 'https://news.google.com/rss/search?q=creator+economy+payments+OR+sponsorships+when:7d&hl=en-US&gl=US&ceid=US:en',
    category: 'creator',
    googleNews: true
  },
  {
    name: 'Tubefilter',
    url: 'https://www.tubefilter.com/feed/',
    category: 'youtube'
  },
  {
    name: 'Social Media Today',
    url: 'https://www.socialmediatoday.com/feeds/news/',
    category: 'creator'
  },
  {
    name: 'Search Engine Journal',
    url: 'https://www.searchenginejournal.com/feed/',
    category: 'creator'
  },
  {
    name: 'YouTube Official Blog',
    url: 'https://blog.youtube/rss/',
    category: 'youtube'
  },
  {
    name: 'TechCrunch — creator economy',
    url: 'https://techcrunch.com/tag/creator-economy/feed/',
    category: 'creator'
  },
  {
    name: 'Google News — AI for creators',
    url: 'https://news.google.com/rss/search?q=AI+video+generator+OR+AI+tools+creators+when:7d&hl=en-US&gl=US&ceid=US:en',
    category: 'ai',
    googleNews: true
  },
  {
    name: 'Google News — AI on YouTube, TikTok & Instagram',
    url: 'https://news.google.com/rss/search?q=YouTube+AI+OR+TikTok+AI+OR+Instagram+AI+when:7d&hl=en-US&gl=US&ceid=US:en',
    category: 'ai',
    googleNews: true
  },
  {
    name: 'Google News — AI video generation',
    url: 'https://news.google.com/rss/search?q=AI+video+generation+Sora+OR+Veo+OR+Runway+when:7d&hl=en-US&gl=US&ceid=US:en',
    category: 'ai',
    googleNews: true
  },
  {
    name: 'TechCrunch — artificial intelligence',
    url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
    category: 'ai'
  },
  {
    name: 'VentureBeat — AI',
    url: 'https://venturebeat.com/category/ai/feed/',
    category: 'ai'
  },
  {
    name: 'The Verge — AI',
    url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
    category: 'ai'
  }
];

const MAX_ITEMS = 60;
const EXCERPT_LENGTH = 190;

const decode = (s) =>
  String(s || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x0*27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)))
    .replace(/&amp;/g, '&');

const stripHtml = (s) => {
  let out = String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  /* some feeds double-escape their HTML (Google News sends &lt;a href=&quot;…),
     so a single decode is not enough: decode and strip tags until it settles,
     otherwise raw <a href="…"> markup ends up in the excerpts */
  for (let i = 0; i < 4; i += 1) {
    const next = decode(out.replace(/<[^>]+>/g, ' ')).replace(/<[^>]+>/g, ' ');
    if (next === out) break;
    out = next;
  }
  return out.replace(/\s+/g, ' ').trim();
};

const pick = (xml, tag) => {
  const re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'i');
  const m = xml.match(re);
  return m ? m[1] : '';
};

const pickAttrTag = (xml, tag) => {
  const re = new RegExp('<' + tag + '\\s[^>]*>([\\s\\S]*?)<\\/' + tag + '>', 'i');
  const m = xml.match(re);
  return m ? m[1] : '';
};

const normalizeTitle = (raw, feed) => {
  let title = stripHtml(raw);
  if (feed.googleNews) {
    // Google News appends " - Source name" to each headline.
    title = title.replace(/\s+-\s+[^\-]+$/, '').trim();
  }
  // Search Engine Journal and others append "via @sejournal, @handle"
  title = title.replace(/\s+via\s+@[\w.,\s@]+$/i, '').trim();
  return title.replace(/\s+/g, ' ').trim();
};

/* a clean excerpt: no markup, no "The post … appeared first on …" promo, and for
   Google News — who only repeat the headline and the publisher — nothing at all */
const cleanExcerpt = (raw, title, source, feed) => {
  let s = stripHtml(raw)
    .replace(/\s*The post\s+[\s\S]*appeared first on[^.]*\.?\s*$/i, '')
    .trim();
  if (feed.googleNews) {
    const t = String(title || '').toLowerCase();
    const so = String(source || '').toLowerCase();
    if (t && s.toLowerCase().indexOf(t) === 0) s = s.slice(title.length).trim();
    s = s.replace(/^[\s\-–—|·:]+/, '').trim();
    if (!s || (so && s.toLowerCase() === so)) return '';
  }
  return truncate(s, EXCERPT_LENGTH);
};

const truncate = (s, len) => {
  if (s.length <= len) return s;
  const cut = s.slice(0, len);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > len * 0.6 ? cut.slice(0, lastSpace) : cut).trim() + '…';
};

const isHttp = (url) => /^https?:\/\//i.test(url || '');

const fetchFeed = async (feed) => {
  const res = await fetch(feed.url, {
    headers: {
      'user-agent': 'TubeMediaNewsBot/1.0 (+https://youtubemedia.com/news.html)',
      accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
    },
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const xml = await res.text();
  const blocks = Array.from(xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)).map((m) => m[0]);
  const entries = blocks.length
    ? blocks
    : Array.from(xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi)).map((m) => m[0]);

  return entries
    .map((block) => {
      const rawTitle = pick(block, 'title');
      const title = normalizeTitle(rawTitle, feed);
      let link = stripHtml(pick(block, 'link'));
      if (!link) {
        const m = block.match(/<link[^>]*href=["']([^"']+)["']/i);
        if (m) link = m[1];
      }
      const date = stripHtml(pick(block, 'pubDate') || pick(block, 'updated') || pick(block, 'published'));
      /* every feed says who published the story (Google News too): keep it */
      const source = stripHtml(pickAttrTag(block, 'source')) || feed.name;
      const excerpt = cleanExcerpt(pick(block, 'description') || pick(block, 'summary'), title, source, feed);
      return { title, link, source, category: feed.category, date, excerpt };
    })
    .filter((item) => item.title && isHttp(item.link));
};

const main = async () => {
  const collected = [];
  for (const feed of FEEDS) {
    try {
      const items = await fetchFeed(feed);
      console.log(`[news] ${feed.name}: ${items.length} items`);
      collected.push(...items);
    } catch (err) {
      console.warn(`[news] skipped ${feed.name}: ${err.message}`);
    }
  }

  const seen = new Set();
  const titles = new Set();
  const titleKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const items = collected
    .filter((item) => {
      const key = item.link.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      /* the same story from two feeds: keep the first, drop the copy */
      const tk = titleKey(item.title);
      if (tk && titles.has(tk)) return false;
      if (tk) titles.add(tk);
      return true;
    })
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
    .slice(0, MAX_ITEMS);

  if (!items.length) {
    console.warn('[news] no items fetched — leaving news.json untouched');
    return;
  }

  const out = {
    generatedAt: new Date().toISOString(),
    items
  };

  await writeFile(new URL('../news.json', import.meta.url), JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`[news] wrote ${items.length} items to news.json`);

  const aiItems = items.filter((it) => it.category === 'ai');
  if (aiItems.length) {
    const aiOut = { generatedAt: out.generatedAt, items: aiItems };
    await writeFile(new URL('../ai-news.json', import.meta.url), JSON.stringify(aiOut, null, 2) + '\n', 'utf8');
    console.log(`[news] wrote ${aiItems.length} items to ai-news.json`);
  }

  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const rssDate = (d) => {
    const t = Date.parse(d);
    return Number.isFinite(t) ? new Date(t).toUTCString() : new Date().toUTCString();
  };
  const buildFeed = (list, title, pageUrl, selfUrl, description) => {
    const itemXml = (it) => {
      const rows = [
        '    <item>',
        '      <title>' + esc(it.title) + '</title>',
        '      <link>' + esc(it.link) + '</link>',
        '      <guid isPermaLink="true">' + esc(it.link) + '</guid>',
        '      <pubDate>' + rssDate(it.date) + '</pubDate>'
      ];
      /* no description when the feed only repeated the headline and publisher */
      if (it.excerpt) rows.push('      <description>' + esc(it.excerpt) + '</description>');
      rows.push('    </item>');
      return rows.join('\n');
    };
    const feedItems = list.slice(0, 40).map(itemXml).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${title}</title>
    <link>${pageUrl}</link>
    <atom:link href="${selfUrl}" rel="self" type="application/rss+xml"/>
    <description>${description}</description>
    <language>en-us</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${feedItems}
  </channel>
</rss>
`;
  };

  await writeFile(new URL('../feed.xml', import.meta.url), buildFeed(
    items,
    'Tube Media — Creator News Wire',
    'https://youtubemedia.com/news.html',
    'https://youtubemedia.com/feed.xml',
    'YouTube, TikTok and Instagram creator monetisation headlines, refreshed automatically.'
  ), 'utf8');
  console.log('[news] wrote feed.xml');

  if (aiItems.length) {
    await writeFile(new URL('../ai-feed.xml', import.meta.url), buildFeed(
      aiItems,
      'Tube Media — AI News Wire',
      'https://youtubemedia.com/tools/ai-analyzer.html#ai-news',
      'https://youtubemedia.com/ai-feed.xml',
      'AI tools, AI video generation and AI features on YouTube, TikTok and Instagram, refreshed automatically.'
    ), 'utf8');
    console.log('[news] wrote ai-feed.xml');
  }

  /* ---- static copies: the wire stays readable (and indexable) without JavaScript.
     The latest cards go into news.html between markers, and one page is written
     per category under news/ with its own title, description and ItemList. ---- */
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad2 = (x) => String(x).padStart(2, '0');
  const stampUtc = (d) => {
    const t = Date.parse(d);
    if (!Number.isFinite(t)) return '';
    const dt = new Date(t);
    return pad2(dt.getUTCDate()) + ' ' + monthNames[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear() + ', ' + pad2(dt.getUTCHours()) + ':' + pad2(dt.getUTCMinutes()) + ' UTC';
  };
  const isoOf = (d) => {
    const t = Date.parse(d);
    return Number.isFinite(t) ? new Date(t).toISOString() : '';
  };
  const cardHtml = (it) => {
    const link = esc(it.link || '#');
    const title = esc(it.title || 'Untitled story');
    const src = esc(it.source || 'Wire');
    const when = stampUtc(it.date);
    const iso = isoOf(it.date);
    const excerpt = it.excerpt ? '<p class="news-excerpt">' + esc(it.excerpt) + '</p>' : '';
    return '<article class="news-card"><div class="news-meta"><span class="news-source">' + src + '</span>' +
      (when ? '<time datetime="' + iso + '">' + esc(when) + '</time>' : '') +
      '</div><h3><a href="' + link + '" target="_blank" rel="noopener noreferrer">' + title + '</a></h3>' +
      excerpt + '<a class="news-more" href="' + link + '" target="_blank" rel="noopener noreferrer">Read at source ↗</a></article>';
  };

  const newsHtmlPath = new URL('../news.html', import.meta.url);
  const newsHtml = await readFile(newsHtmlPath, 'utf8');
  const cssVer = (newsHtml.match(/styles\.min\.css\?v=([0-9a-f]+)/) || [])[1] || '';
  const jsVer = (newsHtml.match(/app-news\.min\.js\?v=([0-9a-f]+)/) || [])[1] || '';
  const cssHref = '../css/styles.min.css' + (cssVer ? '?v=' + cssVer : '');
  const jsHref = '../js/app-news.min.js' + (jsVer ? '?v=' + jsVer : '');

  if (newsHtml.indexOf('<!-- news:start -->') > -1 && newsHtml.indexOf('<!-- news:end -->') > -1) {
    const cards = items.slice(0, 48).map(cardHtml).join('\n');
    const nextHtml = newsHtml.replace(/<!-- news:start -->[\s\S]*?<!-- news:end -->/,
      '<!-- news:start -->\n' + cards + '\n<!-- news:end -->');
    if (nextHtml !== newsHtml) {
      await writeFile(newsHtmlPath, nextHtml, 'utf8');
      console.log(`[news] wrote ${Math.min(48, items.length)} static cards into news.html`);
    }
  }

  const CATS = [
    { slug: 'youtube', key: 'youtube', name: 'YouTube', title: 'YouTube Creator News — Payouts, Partner Program & Shorts | Tube Media', desc: 'YouTube creator news: payouts, the Partner Program, Shorts and ad revenue headlines, pulled from public feeds several times a day.', h1: 'YouTube <span class="hl-lime">creator news</span>', lead: 'Headlines about YouTube monetisation — payouts, the Partner Program, Shorts, mid-rolls and ad revenue — pulled fresh from public feeds.' },
    { slug: 'tiktok', key: 'tiktok', name: 'TikTok', title: 'TikTok Creator News — Creator Rewards, Shop & Payouts | Tube Media', desc: 'TikTok creator news: Creator Rewards, qualified views, TikTok Shop and payout rules, pulled from public feeds several times a day.', h1: 'TikTok <span class="hl-lime">creator news</span>', lead: 'Headlines about TikTok money — Creator Rewards, qualified views, TikTok Shop, LIVE gifts and payout rules — pulled fresh from public feeds.' },
    { slug: 'instagram', key: 'instagram', name: 'Instagram', title: 'Instagram Creator News — Reels, Brand Deals & Features | Tube Media', desc: 'Instagram creator news: Reels, brand deals, monetisation features and policy changes, pulled from public feeds several times a day.', h1: 'Instagram <span class="hl-lime">creator news</span>', lead: 'Headlines about Instagram for creators — Reels, brand deals, bonuses and feature changes — pulled fresh from public feeds.' },
    { slug: 'creator-economy', key: 'creator', name: 'Creator economy', title: 'Creator Economy News — Brand Deals, Platforms & Payouts | Tube Media', desc: 'Creator economy news: brand deals, platform payouts and creator funds, pulled from public feeds several times a day.', h1: 'Creator economy <span class="hl-lime">news</span>', lead: 'Headlines about the creator economy — brand deals, platform payouts, creator funds and the business of making content — pulled fresh from public feeds.' },
    { slug: 'ai', key: 'ai', name: 'AI', title: 'AI Creator News — AI Video, Tools & Platform Features | Tube Media', desc: 'AI creator news: AI video tools and AI features on YouTube, TikTok and Instagram, pulled from public feeds several times a day.', h1: 'AI <span class="hl-lime">creator news</span>', lead: 'Headlines about AI for creators — AI video tools, platform features and the rules around them — pulled fresh from public feeds.' }
  ];
  const TOOLS = [
    ['tools/earnings-calculator.html', 'Earnings calculator'],
    ['tools/sponsorship-calculator.html', 'Brand deal calculator'],
    ['tools/engagement-calculator.html', 'Engagement rate'],
    ['tools/forex-risk-calculator.html', 'Forex risk calculator'],
    ['tools/tax-set-aside-calculator.html', 'Tax set-aside calculator'],
    ['tools/brand-deal-invoice.html', 'Brand deal invoice generator'],
    ['tools/rate-card.html', 'Creator rate card generator'],
    ['tools/media-kit.html', 'Creator media kit generator'],
    ['tools/pitch-email.html', 'Creator pitch email generator'],
    ['tools/pitch-tracker.html', 'Creator pitch tracker'],
    ['tools/contract-checklist.html', 'Brand deal checklist'],
    ['tools/content-calendar.html', 'Creator content calendar']
  ];
  const GUIDES = [
    ['guides/creator-money-guide.html', 'Complete creator money guide'],
    ['guides/youtube-earnings-by-subscribers.html', 'Earnings by subscribers'],
    ['guides/youtube-rpm-by-niche.html', 'YouTube RPM by niche'],
    ['guides/tiktok-creator-rewards-payout.html', 'TikTok Creator Rewards'],
    ['guides/instagram-brand-deal-rates.html', 'Instagram brand deal rates'],
    ['guides/youtube-earnings-by-country.html', 'YouTube earnings by country']
  ];
  const catPage = (c) => {
    const list = items.filter((it) => (it.category || 'creator') === c.key).slice(0, 48);
    const cards = list.length
      ? list.map(cardHtml).join('\n')
      : '<p class="news-note">No ' + esc(c.name) + ' stories on the feed right now — check back in a few hours.</p>';
    const tabs = CATS.map((x) => '<a class="chip" href="' + x.slug + '.html">' + esc(x.name) + '</a>').join('\n          ');
    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          name: c.name + ' creator news',
          url: 'https://youtubemedia.com/news/' + c.slug + '.html',
          description: c.desc,
          isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: 'https://youtubemedia.com/' }
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://youtubemedia.com/' },
            { '@type': 'ListItem', position: 2, name: 'News', item: 'https://youtubemedia.com/news.html' },
            { '@type': 'ListItem', position: 3, name: c.name, item: 'https://youtubemedia.com/news/' + c.slug + '.html' }
          ]
        }
      ]
    });
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.desc)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="theme-color" content="#0a0a0c">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
<link rel="canonical" href="https://youtubemedia.com/news/${c.slug}.html">
<meta property="og:title" content="${esc(c.title)}">
<meta property="og:description" content="${esc(c.desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="https://youtubemedia.com/news/${c.slug}.html">
<meta property="og:image" content="https://youtubemedia.com/images/og/tube-media.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Tube Media — free creator money tools">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(c.title)}">
<meta name="twitter:description" content="${esc(c.desc)}">
<meta name="twitter:image" content="https://youtubemedia.com/images/og/tube-media.png">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<link rel="manifest" href="../manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tube Media">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="theme-color" content="#0a0a0c">
<link rel="stylesheet" href="${cssHref}">
</head>
<body data-page="news-category">
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="../index.html"><span class="brand-mark" aria-hidden="true">TM</span><span class="brand-text">Tube<em>Media</em></span></a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav"><span class="nav-toggle-bars" aria-hidden="true"></span><span class="sr-only">Menu</span></button>
    <nav class="site-nav" id="site-nav" aria-label="Main">
      <a href="../tools/earnings-calculator.html">Earnings</a>
      <a href="../tools/sponsorship-calculator.html">Brand deals</a>
      <a href="../tools/engagement-calculator.html">Engagement</a>
      <a href="../guides.html">Guides</a>
      <a href="../news.html">News</a>
      <a href="../about.html">About</a>
    </nav>
  </div>
  <div class="ticker" aria-hidden="true"><div class="ticker-track"><span>Creator news ✦ YouTube ✦ TikTok ✦ Instagram ✦ Creator economy ✦ AI ✦ Pulled fresh several times a day ✦</span><span>Creator news ✦ YouTube ✦ TikTok ✦ Instagram ✦ Creator economy ✦ AI ✦ Pulled fresh several times a day ✦</span></div></div>
</header>
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="../news.html">News</a> <span aria-hidden="true">/</span> <span>${esc(c.name)}</span></nav>
      <span class="kicker">The wire</span>
      <h1>${c.h1}</h1>
      <p class="lead">${esc(c.lead)}</p>
    </div>
  </section>
  <section class="section">
    <div class="wrap">
      <div class="news-filters" role="group" aria-label="News categories">
          <a class="chip" href="../news.html">All</a>
          ${tabs}
      </div>
      <div class="news-list" id="news-list">
${cards}
      </div>
      <p class="news-note">${list.length} ${esc(c.name)} ${list.length === 1 ? 'story' : 'stories'} in the latest pull · last updated ${esc(stampUtc(out.generatedAt))}. Headlines belong to their publishers; Tube Media republishes the title and a short excerpt with a link back to the source.</p>
      <p><a class="card-link" href="../news.html">All creator news →</a></p>
    </div>
  </section>
  <aside class="ad-slot wrap" aria-label="Advertisement">
    <span>Advertisement</span>
  </aside>
  <section class="section">
    <div class="wrap">
      <div class="article">
        <h2>What's on the ${esc(c.name)} wire</h2>
        <p>This page collects the ${esc(c.name)} headlines the Tube Media news wire pulled from public RSS feeds. The feed is refreshed several times a day by a scheduled job, and every card links to the original story at its publisher.</p>
        <p>For the whole wire, see <a href="../news.html">creator news</a>. For the numbers behind creator pay, use the <a href="../tools/earnings-calculator.html">earnings calculator</a> and the <a href="../tools/sponsorship-calculator.html">brand deal calculator</a>.</p>
      </div>
    </div>
  </section>
</main>
<footer class="site-footer">
  <div class="wrap footer-grid">
    <div>
      <a class="brand brand--footer" href="../index.html"><span class="brand-mark" aria-hidden="true">TM</span><span class="brand-text">Tube<em>Media</em></span></a>
      <p class="footer-blurb">Free creator money tools and plain-English guides for YouTube, TikTok and Instagram.</p>
    </div>
    <nav class="footer-col" aria-label="Tools">
      <h2 class="footer-title">Tools</h2>
      ${TOOLS.map((r) => '<a href="../' + r[0] + '">' + r[1] + '</a>').join('\n      ')}
    </nav>
    <nav class="footer-col" aria-label="Guides">
      <h2 class="footer-title">Guides</h2>
      ${GUIDES.map((r) => '<a href="../' + r[0] + '">' + r[1] + '</a>').join('\n      ')}
    </nav>
    <nav class="footer-col" aria-label="Site">
      <h2 class="footer-title">Site</h2>
      <a href="../about.html">About</a>
      <a href="../contact.html">Contact</a>
      <a href="../answers.html">Answers</a>
      <a href="../resources.html">Resources</a>
      <a href="../sky/index.html">Sky</a>
      <a href="../love/index.html">Love</a>
      <a href="../market/index.html">Market</a>
      <a href="../forex/index.html">Forex</a>
      <a href="../world-university/index.html">World University</a>
      <a href="../privacy.html">Privacy</a>
      <a href="../terms.html">Terms</a>
    </nav>
  </div>
  <div class="wrap footer-legal">
    <p>© ${new Date().getUTCFullYear()} Tube Media. Headlines belong to their publishers. Estimates only, not financial advice. Tube Media is independent and is not affiliated with, endorsed by, or sponsored by YouTube, Google, TikTok or Instagram. All names are trademarks of their owners.</p>
  </div>
</footer>
<script type="application/ld+json">
${jsonLd}
</script>
<script src="${jsHref}" defer></script>
</body>
</html>
`;
  };
  await mkdir(new URL('../news/', import.meta.url), { recursive: true });
  for (const c of CATS) {
    const page = catPage(c);
    const file = new URL('../news/' + c.slug + '.html', import.meta.url);
    let old = '';
    try { old = await readFile(file, 'utf8'); } catch (e) { old = ''; }
    if (old !== page) {
      await writeFile(file, page, 'utf8');
      console.log(`[news] wrote news/${c.slug}.html`);
    }
  }
};

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
