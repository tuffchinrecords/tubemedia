#!/usr/bin/env node
/* ============================================================
   Tube Media — news wire refresher.
   Fetches public RSS feeds, keeps headline + short excerpt only,
   and writes news.json at the repo root. No dependencies.
   Runs in GitHub Actions on a schedule (see .github/workflows/news.yml).
   ============================================================ */

import { writeFile } from 'node:fs/promises';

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
};

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
