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
  { name: 'DancehallMag', url: 'https://www.dancehallmag.com/feed/' },
  { name: 'Jamaica Observer', url: 'https://www.jamaicaobserver.com/feed/' }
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

/* most of the story, read on our page: paragraphs from the feed's own content,
   or from the article page when the feed only sends a teaser */
const MAX_PARAS = 6;
const MAX_BODY_CHARS = 1400;

const paragraphsFromHtml = (html) => {
  const blocks = String(html || '').match(/<p[\s>][\s\S]*?<\/p>/gi) || [];
  const out = [];
  for (const block of blocks) {
    const text = stripHtml(block).replace(/\s+/g, ' ').trim();
    if (text.length < 45) continue;
    if (/^(read more|also read|advertisement|copyright|subscribe|follow us)/i.test(text)) continue;
    out.push(text);
  }
  return out;
};

const capParagraphs = (paras) => {
  const out = [];
  let total = 0;
  for (const p of paras) {
    if (out.length >= MAX_PARAS || total + p.length > MAX_BODY_CHARS) break;
    out.push(p);
    total += p.length;
  }
  return out;
};

const fetchArticleBody = async (url) => {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'TubeMediaDancehallBot/1.0 (+https://youtubemedia.com/dancehall/index.html)',
      accept: 'text/html,application/xhtml+xml'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  const article = (html.match(/<article[\s>][\s\S]*?<\/article>/i) || [])[0] || html;
  return capParagraphs(paragraphsFromHtml(article));
};

/* a Google News link wraps the publisher's address: find it in the page, then
   read the story from the publisher so the card can show it and link there */
const ASSET = /\.(?:jpe?g|png|gif|webp|svg|ico|css|js|json|xml|woff2?|ttf|mp4|webm)$/i;
const GOOGLE_HOST = /(^|\.)(google\.com|googleusercontent\.com|gstatic\.com|googleadservices\.com|youtube\.com|ytimg\.com|ggpht\.com|schema\.org|w3\.org)$/i;

const pickArticleUrl = (html) => {
  const text = String(html || '')
    .replace(/\\u003d/g, '=')
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/');
  const found = new Map();
  const re = /https?:\/\/[^\s"'<>\\]+/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0].replace(/[),.;]+$/, '');
    try {
      const u = new URL(raw);
      if (GOOGLE_HOST.test(u.hostname)) continue;
      if (ASSET.test(u.pathname)) continue;
      if (u.pathname.replace(/\/+$/, '').length < 14) continue;
      const key = u.origin + u.pathname;
      const hit = found.get(key);
      if (hit) hit.count += 1;
      else found.set(key, { url: raw, count: 1 });
    } catch (err) {
      /* not a URL */
    }
  }
  const hits = Array.from(found.values()).sort((a, b) => b.count - a.count || b.url.length - a.url.length);
  return hits.length ? hits[0].url : '';
};

const resolveGoogleNews = async (url) => {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; TubeMediaDancehallBot/1.0; +https://youtubemedia.com/dancehall/index.html)',
      accept: 'text/html,application/xhtml+xml'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) return { link: url, body: [] };
  const html = await res.text();
  let target = '';
  if (res.url && !/news\.google\.com/i.test(res.url)) target = res.url;
  if (!target) {
    const m = html.match(/data-n-au="(https?:\/\/[^"]+)"/i);
    if (m) target = decode(m[1]);
  }
  if (!target) target = pickArticleUrl(html);
  if (!target) return { link: url, body: [] };
  target = target.replace(/&amp;/g, '&').replace(/[?&]utm_[^&=]+=[^&]*/g, '').replace(/[?&]$/, '');
  let body = [];
  try {
    body = await fetchArticleBody(target);
  } catch (err) {
    /* the publisher's page may refuse us: keep its link at least */
  }
  return { link: target, body };
};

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
      const raw = pick(block, 'description') || pick(block, 'summary');
      const excerpt = cleanExcerpt(raw, title, source, feed);
      /* WordPress feeds carry the whole story in content:encoded */
      const body = capParagraphs(paragraphsFromHtml(pick(block, 'content:encoded')));
      const tags = Array.from(block.matchAll(/<category>(?:<!\[CDATA\[)?([^<\]]+)/gi), (m) => m[1].trim()).join(' ');
      return { title, link, source, date, excerpt, body, tags };
    })
    .filter((item) => item.title && isHttp(item.link))
    .filter((item) => {
      if (RELEVANT.test(item.title + ' ' + item.excerpt)) return true;
      /* a general news feed: its music and entertainment desk counts when the
         story is about a release, a show or an artist */
      const desk = /entertainment|music/i.test(item.tags || '');
      return desk && /\b(dancehall|reggae|riddim|song|album|single|concert|festival|tour|artiste|artist|deejay|dj|music)\b/i.test(item.title);
    });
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
  const perSource = new Map();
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
    .filter((item) => {
      /* no single publisher takes over the line-up */
      const n = (perSource.get(item.source) || 0) + 1;
      perSource.set(item.source, n);
      return n <= 12;
    })
    .slice(0, MAX_ITEMS);

  /* feeds that only send a teaser: read the story from its own page */
  const queue = items
    .filter((it) => !(it.body && it.body.length) && !/news\.google\.com/i.test(it.link))
    .slice(0, 18);
  let filled = 0;
  const readStory = async () => {
    for (;;) {
      const item = queue.shift();
      if (!item) return;
      try {
        const body = await fetchArticleBody(item.link);
        if (body.length) {
          item.body = body;
          filled += 1;
        }
      } catch (err) {
        /* keep the excerpt it came with */
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, readStory));
  if (filled) console.log(`[dancehall] read ${filled} full stories from their own pages`);

  /* Google News items: open the wrapped link, find the publisher's page, read it */
  const gnews = items.filter((it) => /news\.google\.com/i.test(it.link) && !(it.body && it.body.length)).slice(0, 24);
  const gQueue = gnews.slice();
  let links = 0;
  let read = 0;
  const openWrapped = async () => {
    for (;;) {
      const item = gQueue.shift();
      if (!item) return;
      try {
        const out = await resolveGoogleNews(item.link);
        /* only move the link when the publisher's page really gave us the story */
        if (out.body.length) {
          item.body = out.body;
          read += 1;
          if (out.link && out.link !== item.link) {
            item.link = out.link;
            links += 1;
          }
        }
      } catch (err) {
        /* leave the Google link as it came */
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, openWrapped));
  if (links || read) console.log(`[dancehall] opened ${links} wrapped links, read ${read} stories`);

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
  const seenFinal = new Set();
  items.forEach((item, i) => {
    const key = item.link.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
    if (seenFinal.has(key)) return;
    seenFinal.add(key);
    lineup.push(item);
    const slot = i === 1 || (i > 1 && (i - 1) % PROMO_EVERY === 0);
    if (promos.length && slot) {
      lineup.push(promos[promoIndex % promos.length]);
      promoIndex += 1;
    }
  });

  for (const item of lineup) delete item.tags;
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
    } else {
      const desc = (it.body && it.body.length) ? it.body.join(' ') : it.excerpt;
      if (desc) rows.push('      <description>' + esc(desc + ' — via ' + it.source) + '</description>');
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
        '<img src="' + esc(it.thumb) + '" alt="' + title + '" width="640" height="360" loading="lazy" decoding="async"></a>' +
        '<div class="dh-body">' +
        '<p class="dh-tag"><span>Promo</span>' + esc(PROMO.name) + ' · our label</p>' +
        '<h3><a href="' + link + '" target="_blank" rel="noopener noreferrer">' + title + '</a></h3>' +
        '<p class="dh-credit"><a class="dh-in" href="' + eco[0] + '">' + esc(eco[1]) + ' →</a>' +
        '<a class="dh-source" href="' + link + '" target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a></p>' +
        '</div></li>';
    }
    /* most of the story on our page, the publisher's link at the bottom */
    const paras = (it.body && it.body.length) ? it.body : (it.excerpt ? [it.excerpt] : []);
    const full = paras.map((p) => '<p class="dh-excerpt">' + esc(p) + '</p>').join('');
    return '<li class="dh-item">' +
      (when ? '<time class="dh-when" datetime="' + iso + '">' + esc(when) + '</time>' : '') +
      '<h3><a href="' + link + '" target="_blank" rel="noopener noreferrer">' + title + '</a></h3>' +
      full +
      '<p class="dh-credit"><a class="dh-in" href="' + eco[0] + '">' + esc(eco[1]) + ' →</a>' +
      '<a class="dh-source" href="' + link + '" target="_blank" rel="noopener noreferrer">Full story at ' + source + ' ↗</a></p>' +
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
