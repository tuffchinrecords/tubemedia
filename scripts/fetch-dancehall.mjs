#!/usr/bin/env node
/* ============================================================
   Tube Media — dancehall timeline refresher.
   Fetches public RSS feeds about dancehall artists and music, keeps
   the headline, a short excerpt and the publisher it came from, and
   writes dancehall.json, dancehall-feed.xml and the static timeline
   in dancehall/index.html. Every entry credits and links its source.
   No dependencies. Runs in GitHub Actions (.github/workflows/dancehall.yml).
   ============================================================ */

import { readFile, writeFile } from 'node:fs/promises';

const FEEDS = [
  {
    name: 'Google News — dancehall',
    url: 'https://news.google.com/rss/search?q=dancehall+when:7d&hl=en-US&gl=US&ceid=US:en',
    googleNews: true
  },
  {
    name: 'Google News — dancehall artists',
    url: 'https://news.google.com/rss/search?q=dancehall+artist+OR+deejay+OR+riddim+OR+mixtape+OR+album+when:7d&hl=en-US&gl=US&ceid=US:en',
    googleNews: true
  },
  {
    name: 'Google News — dancehall artists to watch',
    url: 'https://news.google.com/rss/search?q=Vybz+Kartel+OR+Popcaan+OR+Shenseea+OR+Masicka+OR+Alkaline+OR+Skillibeng+OR+Chronic+Lawson+when:7d&hl=en-US&gl=US&ceid=US:en',
    googleNews: true
  },
  {
    name: 'Google News — dancehall music',
    url: 'https://news.google.com/rss/search?q=dancehall+music+OR+song+OR+concert+OR+festival+when:7d&hl=en-US&gl=US&ceid=US:en',
    googleNews: true
  },
  {
    name: 'Google News — reggae and dancehall',
    url: 'https://news.google.com/rss/search?q=reggae+dancehall+Jamaica+music+when:7d&hl=en-US&gl=US&ceid=US:en',
    googleNews: true
  },
  { name: 'DancehallMag', url: 'https://www.dancehallmag.com/feed/' }
];

const MAX_ITEMS = 60;
const EXCERPT_LENGTH = 190;

/* an item only joins the timeline when its own headline or excerpt is about the music and the scene */
const RELEVANT = /\b(dancehall|reggae|riddim|jamaica|jamaican|vybz|kartel|popcaan|shenseea|masicka|alkaline|skillibeng|chronic lawson|teejay|jahshii|deejay|selector|sound system|dubplate)\b/i;

/* where a reader goes next, kept in our own pages: rotates one per entry */
const ECOSYSTEM = [
  ['../tools/earnings-calculator.html', 'What your views pay'],
  ['../guides/youtube-rpm-by-niche.html', 'RPM by niche'],
  ['../guides/tiktok-brand-deal-rates.html', 'TikTok brand deal rates'],
  ['../guides/instagram-brand-deal-rates.html', 'Instagram brand deal rates'],
  ['../guides/youtube-integration-pricing.html', 'Integration pricing'],
  ['../tools/sponsorship-calculator.html', 'Price a brand deal'],
  ['../guides/views-to-make-1000-a-month.html', 'Views to $1,000 a month'],
  ['../tools/rate-card.html', 'Build a rate card'],
  ['../guides/youtube-earnings-by-subscribers.html', 'Earnings by subscribers'],
  ['../guides/good-engagement-rate.html', 'What a good engagement rate is']
];

/* our own label's YouTube channel: its latest uploads take a promo slot in the
   line-up, one after every PROMO_EVERY stories, with the video's real thumbnail */
const PROMO = {
  name: 'TuffChin Records',
  channelUrl: 'https://www.youtube.com/@TuffChinofficial',
  feedUrl: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCWKPa5305u5R4SwO9fX9Oxg'
};
const PROMO_EVERY = 6;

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

const truncate = (s, len) => {
  if (s.length <= len) return s;
  const cut = s.slice(0, len);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > len * 0.6 ? cut.slice(0, lastSpace) : cut).trim() + '…';
};

const normalizeTitle = (raw, feed) => {
  let title = stripHtml(raw);
  if (feed.googleNews) title = title.replace(/\s+-\s+[^\-]+$/, '').trim();
  return title.replace(/\s+via\s+@[\w.,\s@]+$/i, '').replace(/\s+/g, ' ').trim();
};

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

const isHttp = (url) => /^https?:\/\//i.test(url || '');

const fetchFeed = async (feed) => {
  const res = await fetch(feed.url, {
    headers: {
      'user-agent': 'TubeMediaDancehallBot/1.0 (+https://youtubemedia.com/dancehall/index.html)',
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
      const title = normalizeTitle(pick(block, 'title'), feed);
      let link = stripHtml(pick(block, 'link'));
      if (!link) {
        const m = block.match(/<link[^>]*href=["']([^"']+)["']/i);
        if (m) link = m[1];
      }
      const date = stripHtml(pick(block, 'pubDate') || pick(block, 'updated') || pick(block, 'published'));
      const source = stripHtml(pickAttrTag(block, 'source')) || feed.name;
      const excerpt = cleanExcerpt(pick(block, 'description') || pick(block, 'summary'), title, source, feed);
      return { title, link, source, date, excerpt };
    })
    .filter((item) => item.title && isHttp(item.link))
    .filter((item) => RELEVANT.test(item.title + ' ' + item.excerpt));
};

const fetchPromo = async () => {
  const res = await fetch(PROMO.feedUrl, {
    headers: {
      'user-agent': 'TubeMediaDancehallBot/1.0 (+https://youtubemedia.com/dancehall/index.html)',
      accept: 'application/atom+xml, application/xml, text/xml, */*'
    },
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const xml = await res.text();
  return Array.from(xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi))
    .map((m) => {
      const block = m[0];
      const id = stripHtml(pick(block, 'yt:videoId'));
      const title = stripHtml(pick(block, 'title'));
      const link = id ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(id) : '';
      const alt = (block.match(/<link[^>]*href=["']([^"']+)["']/i) || [])[1] || '';
      const short = /\/shorts\//i.test(alt);
      const thumbTag = block.match(/<media:thumbnail\s[^>]*url=["']([^"']+)["']/i);
      const thumb = thumbTag ? decode(thumbTag[1]) : id ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : '';
      const date = stripHtml(pick(block, 'published'));
      return { title, link, source: PROMO.name, date, excerpt: '', thumb, promo: true, short };
    })
    .filter((item) => item.title && isHttp(item.link) && isHttp(item.thumb));
};

const esc = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = (x) => String(x).padStart(2, '0');
const stampUtc = (d) => {
  const t = Date.parse(d);
  if (!Number.isFinite(t)) return '';
  const dt = new Date(t);
  return pad2(dt.getUTCDate()) + ' ' + monthNames[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear() + ' · ' + pad2(dt.getUTCHours()) + ':' + pad2(dt.getUTCMinutes()) + ' UTC';
};
const isoOf = (d) => {
  const t = Date.parse(d);
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
};

const main = async () => {
  const collected = [];
  for (const feed of FEEDS) {
    try {
      const items = await fetchFeed(feed);
      console.log(`[dancehall] ${feed.name}: ${items.length} items`);
      collected.push(...items);
    } catch (err) {
      console.warn(`[dancehall] skipped ${feed.name}: ${err.message}`);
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
      const tk = titleKey(item.title);
      if (tk && titles.has(tk)) return false;
      if (tk) titles.add(tk);
      return true;
    })
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
    .slice(0, MAX_ITEMS);

  if (!items.length) {
    console.warn('[dancehall] no items fetched — leaving the timeline untouched');
    return;
  }

  /* our label's latest videos, rotated into the line-up as promo entries */
  let promos = [];
  try {
    promos = await fetchPromo();
    /* full releases lead the slide and the promo slots; vertical Shorts come after */
    promos.sort((a, b) => Number(!!a.short) - Number(!!b.short));
    console.log(`[dancehall] ${PROMO.name}: ${promos.length} videos`);
  } catch (err) {
    console.warn(`[dancehall] skipped ${PROMO.name}: ${err.message}`);
  }
  const lineup = [];
  let promoIndex = 0;
  items.forEach((item, i) => {
    lineup.push(item);
    const slot = i === 1 || (i > 1 && (i - 1) % PROMO_EVERY === 0);
    if (promos.length && slot) {
      lineup.push(promos[promoIndex % promos.length]);
      promoIndex += 1;
    }
  });

  const out = { generatedAt: new Date().toISOString(), items: lineup };
  await writeFile(new URL('../dancehall.json', import.meta.url), JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`[dancehall] wrote ${lineup.length} items to dancehall.json`);

  /* RSS feed: every item carries <source> so a reader shows the credit too */
  const rssDate = (d) => {
    const t = Date.parse(d);
    return Number.isFinite(t) ? new Date(t).toUTCString() : new Date().toUTCString();
  };
  const itemXml = (it) => {
    const rows = [
      '    <item>',
      '      <title>' + esc(it.title) + '</title>',
      '      <link>' + esc(it.link) + '</link>',
      '      <guid isPermaLink="true">' + esc(it.link) + '</guid>',
      '      <pubDate>' + rssDate(it.date) + '</pubDate>',
      '      <source url="' + esc(it.promo ? PROMO.channelUrl : it.link) + '">' + esc(it.source) + '</source>'
    ];
    if (it.promo) {
      rows.push('      <description>' + esc(it.title + ' — from our own label’s YouTube channel, ' + PROMO.name + '.') + '</description>');
    } else if (it.excerpt) {
      rows.push('      <description>' + esc(it.excerpt + ' — via ' + it.source) + '</description>');
    }
    rows.push('    </item>');
    return rows.join('\n');
  };
  const feedXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Tube Media — Dancehall Timeline</title>
    <link>https://youtubemedia.com/dancehall/index.html</link>
    <atom:link href="https://youtubemedia.com/dancehall-feed.xml" rel="self" type="application/rss+xml"/>
    <description>Dancehall artist and music headlines, credited and linked to the publisher that ran them.</description>
    <language>en-us</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${lineup.slice(0, 40).map(itemXml).join('\n')}
  </channel>
</rss>
`;
  await writeFile(new URL('../dancehall-feed.xml', import.meta.url), feedXml, 'utf8');
  console.log('[dancehall] wrote dancehall-feed.xml');

  /* the static timeline: readable without JavaScript, and rewritten between the markers */
  const itemHtml = (it, i) => {
    const link = esc(it.link || '#');
    const title = esc(it.title || 'Untitled story');
    const source = esc(it.source || 'Wire');
    const when = stampUtc(it.date);
    const iso = isoOf(it.date);
    const eco = ECOSYSTEM[i % ECOSYSTEM.length];
    if (it.promo) {
      return '<li class="dh-item dh-promo">' +
        '<a class="dh-thumb" href="' + link + '" target="_blank" rel="noopener noreferrer" tabindex="-1">' +
        '<img src="' + esc(it.thumb) + '" alt="' + title + '" width="160" height="90" loading="lazy" decoding="async"></a>' +
        '<div class="dh-body">' +
        '<p class="dh-tag"><span>Promo</span>' + esc(PROMO.name) + ' · our label</p>' +
        '<h3><a href="' + link + '" target="_blank" rel="noopener noreferrer">' + title + '</a></h3>' +
        '<p class="dh-credit"><span>Watch: <a href="' + link + '" target="_blank" rel="noopener noreferrer">YouTube ↗</a></span>' +
        '<span aria-hidden="true">·</span>' +
        '<a class="dh-in" href="' + eco[0] + '">' + esc(eco[1]) + ' →</a></p>' +
        '</div></li>';
    }
    const excerpt = it.excerpt ? '<p class="dh-excerpt">' + esc(it.excerpt) + '</p>' : '';
    return '<li class="dh-item">' +
      (when ? '<time class="dh-when" datetime="' + iso + '">' + esc(when) + '</time>' : '') +
      '<h3><a href="' + link + '" target="_blank" rel="noopener noreferrer">' + title + '</a></h3>' +
      excerpt +
      '<p class="dh-credit"><span>Source: <a href="' + link + '" target="_blank" rel="noopener noreferrer">' + source + ' ↗</a></span>' +
      '<span aria-hidden="true">·</span>' +
      '<a class="dh-in" href="' + eco[0] + '">' + esc(eco[1]) + ' →</a></p>' +
      '</li>';
  };

  const pagePath = new URL('../dancehall/index.html', import.meta.url);
  const page = await readFile(pagePath, 'utf8');
  const openMark = page.indexOf('<!-- dh:start -->');
  const closeMark = page.indexOf('<!-- dh:end -->');
  if (openMark > -1 && closeMark > openMark) {
    const list = lineup.map((it, i) => itemHtml(it, i)).join('\n');
    let next = page.slice(0, openMark) + '<!-- dh:start -->\n' + list + '\n' + page.slice(closeMark);
    const ld = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Dancehall timeline',
      itemListElement: lineup.slice(0, 20).map((it, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: it.link,
        name: it.title
      }))
    });
    const ldOpen = '<script type="application/ld+json" id="dh-itemlist">';
    const ldStart = next.indexOf(ldOpen);
    const ldEnd = ldStart > -1 ? next.indexOf('</script>', ldStart + ldOpen.length) : -1;
    if (ldEnd > -1) {
      next = next.slice(0, ldStart + ldOpen.length) + ld + next.slice(ldEnd);
    } else {
      console.warn('[dancehall] ItemList script tag not found — JSON-LD left as it was');
    }
    /* the slide of our label's videos, at the top of the page */
    const slides = promos.map((it) =>
      '<a class="sd-slide" href="' + esc(it.link) + '" target="_blank" rel="noopener noreferrer">' +
      '<img src="' + esc(it.thumb) + '" alt="' + esc(it.title) + '" width="640" height="360" loading="lazy" decoding="async">' +
      '<span class="sd-play" aria-hidden="true"></span>' +
      '<span class="sd-title">' + esc(it.title) + '</span></a>'
    ).join('\n');
    const slideStart = next.indexOf('<!-- dh-slider:start -->');
    const slideEnd = next.indexOf('<!-- dh-slider:end -->');
    if (slides && slideStart > -1 && slideEnd > slideStart) {
      next = next.slice(0, slideStart) + '<!-- dh-slider:start -->\n' + slides + '\n' + next.slice(slideEnd);
    } else if (!slides) {
      console.warn('[dancehall] no promo videos — the slide left as it was');
    }
    if (next !== page) {
      await writeFile(pagePath, next, 'utf8');
      console.log(`[dancehall] wrote ${lineup.length} entries into dancehall/index.html`);
    }
  } else {
    console.warn('[dancehall] markers not found in dancehall/index.html — page not updated');
  }
};

main().catch((err) => {
  console.error('[dancehall] failed:', err);
  process.exitCode = 1;
});
