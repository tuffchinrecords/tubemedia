#!/usr/bin/env node
/* ============================================================
   Tube Media — news wire refresher.
   Fetches public RSS feeds, keeps headline + short excerpt only,
   and writes news.json at the repo root. No dependencies.
   Runs in GitHub Actions on a schedule (see .github/workflows/news.yml).
   ============================================================ */

import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';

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

/* the named entities publishers write in their pages, so a headline or a
   paragraph does not reach the page with "&rsquo;" spelled out in it */
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', sbquo: '‚', bdquo: '„',
  mdash: '—', ndash: '–', hellip: '…', bull: '•', middot: '·',
  copy: '©', reg: '®', trade: '™', deg: '°', euro: '€', pound: '£', yen: '¥', cent: '¢',
  laquo: '«', raquo: '»', lsaquo: '‹', rsaquo: '›', times: '×', divide: '÷',
  sect: '§', para: '¶', dagger: '†', Dagger: '‡', permil: '‰',
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë',
  aacute: 'á', agrave: 'à', acirc: 'â', auml: 'ä', aring: 'å', atilde: 'ã',
  iacute: 'í', igrave: 'ì', icirc: 'î', iuml: 'ï',
  oacute: 'ó', ograve: 'ò', ocirc: 'ô', ouml: 'ö', otilde: 'õ', oslash: 'ø',
  uacute: 'ú', ugrave: 'ù', ucirc: 'û', uuml: 'ü',
  ntilde: 'ñ', ccedil: 'ç', szlig: 'ß', aelig: 'æ'
};
const decodeOnce = (s) => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (m, hex) => { try { return String.fromCodePoint(parseInt(hex, 16)); } catch (err) { return m; } })
  .replace(/&#(\d+);/g, (m, num) => { try { return String.fromCodePoint(parseInt(num, 10)); } catch (err) { return m; } })
  .replace(/&([a-zA-Z][a-zA-Z0-9]{1,9});/g, (m, name) => (Object.prototype.hasOwnProperty.call(ENTITIES, name) ? ENTITIES[name] : m));
const decode = (s) => {
  let out = String(s || '');
  for (let i = 0; i < 3; i += 1) {
    const next = decodeOnce(out);
    if (next === out) break;
    out = next;
  }
  return out;
};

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

/* ---- reading the story itself ----
   A headline alone makes a thin page, so the publisher's article is read the
   same way the dancehall wire reads its stories: the page's paragraphs, or the
   articleBody it declares. A story whose text cannot be read gets no page and
   keeps linking out to the publisher. */
const MAX_PARAS = 12;
const MAX_BODY_CHARS = 3000;
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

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
  const seen = new Set();
  let total = 0;
  for (const p of paras) {
    const key = p.toLowerCase();
    if (seen.has(key)) continue;
    if (out.length >= MAX_PARAS || total + p.length > MAX_BODY_CHARS) break;
    seen.add(key);
    out.push(p);
    total += p.length;
  }
  return out;
};

const structuredBody = (html) => {
  const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  const chunks = [];
  let m;
  while ((m = re.exec(html))) chunks.push(m[1]);
  const find = (node) => {
    if (!node || typeof node !== 'object') return '';
    if (Array.isArray(node)) {
      for (const n of node) { const r = find(n); if (r) return r; }
      return '';
    }
    if (typeof node.articleBody === 'string' && node.articleBody.length > 120) return node.articleBody;
    for (const k of Object.keys(node)) { const r = find(node[k]); if (r) return r; }
    return '';
  };
  for (const chunk of chunks) {
    try {
      const body = find(JSON.parse(chunk.trim()));
      if (body) return body;
    } catch (err) {
      /* not the JSON we hoped for */
    }
  }
  return '';
};

const fetchArticleBody = async (url) => {
  const res = await fetch(url, {
    headers: { 'user-agent': BROWSER_UA, accept: 'text/html,application/xhtml+xml' },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  const article = (html.match(/<article[\s>][\s\S]*?<\/article>/i) || [])[0] || html;
  const stated = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  let body = capParagraphs(paragraphsFromHtml(article));
  if (!body.length) {
    const full = structuredBody(html);
    if (full) body = capParagraphs(full.split(/\n+/).map((p) => p.trim()).filter((p) => p.length >= 45));
  }
  return { body, summary: stated ? decode(stated[1]).replace(/\s+/g, ' ').trim() : '' };
};

/* a Google News link wraps the publisher's address; ask Google's own decoder
   for the real one, then read the story there */
const ASSET = /\.(?:jpe?g|png|gif|webp|svg|ico|css|js|json|xml|woff2?|ttf|mp4|webm)$/i;
const GOOGLE_HOST = /(^|\.)(google\.com|googleusercontent\.com|gstatic\.com|googleadservices\.com|youtube\.com|ytimg\.com|ggpht\.com|schema\.org|w3\.org)$/i;

const pickArticleUrl = (html) => {
  const text = String(html || '').replace(/\\u003d/g, '=').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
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

const decodeGoogleId = async (id, html) => {
  const sig = (html.match(/data-n-a-sg="([^"]+)"/) || [])[1] || '';
  const ts = (html.match(/data-n-a-ts="([^"]+)"/) || [])[1] || '';
  if (!id || !sig || !ts) return '';
  const inner = JSON.stringify([
    'garturlreq',
    [['X', 'X', ['X', 'X'], null, null, 1, 1, 'US:en', null, 1, null, null, null, null, null, 0, 1],
      'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0],
    id, Number(ts), sig
  ]);
  const body = 'f.req=' + encodeURIComponent(JSON.stringify([[['Fbv4je', inner, null, 'generic']]]));
  const res = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute?rpcids=Fbv4je', {
    method: 'POST',
    headers: {
      'user-agent': BROWSER_UA,
      'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
      accept: '*/*'
    },
    body,
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) return '';
  const text = await res.text();
  const m = text.match(/garturlres\\?"\s*,\s*\\?"(https?:[^"\\]+)/) || text.match(/"(https?:\/\/(?!news\.google\.)[^"]+)"/);
  if (!m) return '';
  return m[1].replace(/\\u003d/g, '=').replace(/\\u0026/g, '&').replace(/\\\//g, '/');
};

const resolveGoogleNews = async (url) => {
  const res = await fetch(url, {
    headers: { 'user-agent': BROWSER_UA, accept: 'text/html,application/xhtml+xml' },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) return { link: url, body: [], summary: '' };
  const html = await res.text();
  let target = '';
  if (res.url && !/news\.google\.com/i.test(res.url)) target = res.url;
  if (!target) {
    const id = (url.match(/\/articles\/([^?]+)/) || [])[1] || '';
    try { target = await decodeGoogleId(id, html); } catch (err) { target = ''; }
  }
  if (!target) {
    const m = html.match(/data-n-au="(https?:\/\/[^"]+)"/i);
    if (m) target = decode(m[1]);
  }
  if (!target) target = pickArticleUrl(html);
  if (!target || /news\.google\.com/i.test(target)) return { link: url, body: [], summary: '' };
  target = target.replace(/&amp;/g, '&').replace(/[?&]utm_[^&=]+=[^&]*/g, '').replace(/[?&]$/, '');
  try {
    const got = await fetchArticleBody(target);
    return { link: target, body: got.body, summary: got.summary || '' };
  } catch (err) {
    return { link: target, body: [], summary: '' };
  }
};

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

  /* ---- the story's own page: read the article, keep a page when the text is
     really there, and leave the card pointing at the publisher when it is not ---- */
  const escHtml = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (x) => String(x).padStart(2, '0');
  const stampOf = (d) => {
    const t = Date.parse(d);
    if (!Number.isFinite(t)) return '';
    const dt = new Date(t);
    return pad(dt.getUTCDate()) + ' ' + MONTHS[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear() + ', ' + pad(dt.getUTCHours()) + ':' + pad(dt.getUTCMinutes()) + ' UTC';
  };
  const isoOfDate = (d) => {
    const t = Date.parse(d);
    return Number.isFinite(t) ? new Date(t).toISOString() : '';
  };
  const CAT_INFO = {
    youtube: ['YouTube', 'youtube', 'YouTube creator news'],
    tiktok: ['TikTok', 'tiktok', 'TikTok creator news'],
    instagram: ['Instagram', 'instagram', 'Instagram creator news'],
    creator: ['Creator economy', 'creator-economy', 'Creator economy news'],
    ai: ['AI', 'ai', 'AI creator news']
  };
  const postsDir = new URL('../news/posts/', import.meta.url);
  await mkdir(postsDir, { recursive: true });
  const keyOf = (link) => String(link || '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
  const prevByKey = new Map();
  const prevByHead = new Map();
  try {
    const old = JSON.parse(await readFile(new URL('../news.json', import.meta.url), 'utf8'));
    for (const it of old.items || []) {
      if (!it) continue;
      if (it.link) prevByKey.set(keyOf(it.link), it);
      if (it.title) prevByHead.set(titleKey(it.title), it);
    }
  } catch (err) { /* first run */ }
  /* a story read on an earlier run keeps its page and its text: only the new
     headlines cost a fetch (the link can change from Google's wrapper to the
     publisher's address, so the headline is checked too) */
  for (const it of items) {
    const hit = prevByKey.get(keyOf(it.link)) || prevByHead.get(titleKey(it.title));
    if (!hit) continue;
    if (Array.isArray(hit.body) && hit.body.length) it.body = hit.body;
    if (hit.post) it.post = hit.post;
  }
  const toRead = items.filter((it) => !(Array.isArray(it.body) && it.body.length)).slice(0, 45);
  let readCount = 0;
  const wake = async () => {
    for (;;) {
      const item = toRead.shift();
      if (!item) return;
      try {
        if (/news\.google\.com/i.test(item.link)) {
          const out = await resolveGoogleNews(item.link);
          if (out.body.length) {
            item.body = out.body;
            if (out.link && out.link !== item.link && !/news\.google\.com/i.test(out.link)) item.link = out.link;
            readCount += 1;
          }
          if (out.summary && !item.excerpt) item.excerpt = truncate(out.summary, EXCERPT_LENGTH);
        } else {
          const got = await fetchArticleBody(item.link);
          if (got.body.length) {
            item.body = got.body;
            readCount += 1;
          }
          if (got.summary && !item.excerpt) item.excerpt = truncate(got.summary, EXCERPT_LENGTH);
        }
      } catch (err) {
        /* the publisher may refuse us: the card keeps linking out */
      }
    }
  };
  await Promise.all(Array.from({ length: 5 }, wake));
  if (readCount) console.log(`[news] read ${readCount} full stories from their publishers`);

  /* only a story with real text gets a page — a headline alone is a thin page */
  let existingFiles = [];
  try {
    existingFiles = (await readdir(postsDir)).filter((n) => /\.html$/.test(n))
      .sort((a, b) => a.length - b.length || a.localeCompare(b));
  } catch (err) { /* none yet */ }
  const onDisk = new Set(existingFiles);
  /* a page already written for a headline keeps its address, whatever the feed
     did to the link */
  const byHeadline = new Map();
  for (const name of existingFiles) {
    try {
      const html = await readFile(new URL(name, postsDir), 'utf8');
      const head = (html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1];
      if (head && !byHeadline.has(head)) byHeadline.set(head, name);
    } catch (err) { /* skip an unreadable page */ }
  }
  const postOf = new Map();
  for (const it of items) {
    const hasText = Array.isArray(it.body) && it.body.length >= 2;
    if (!hasText) { delete it.post; continue; }
    let file = it.post ? String(it.post).replace(/^posts\//, '') : '';
    const sameHead = byHeadline.get(escHtml(it.title || 'Untitled story'));
    if (sameHead) {
      file = sameHead;
    } else if (!file || !onDisk.has(file)) {
      {
        const host = (() => {
          try { return new URL(it.link).hostname.replace(/^www\./, '').split('.')[0]; } catch (err) { return 'news'; }
        })();
        const words = String(it.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).slice(0, 7).join('-');
        const stamp = isoOfDate(it.date).slice(0, 10) || new Date().toISOString().slice(0, 10);
        const slug = (host + '-' + (words || 'story') + '-' + stamp).replace(/^-+|-+$/g, '').slice(0, 90);
        file = slug + '.html';
        let m = 2;
        while (onDisk.has(file) || postOf.has(file)) { file = slug + '-' + m + '.html'; m += 1; }
      }
    }
    it.post = 'posts/' + file;
    postOf.set(file, it);
  }

  const newsPagePath = new URL('../news.html', import.meta.url);
  const newsPage = await readFile(newsPagePath, 'utf8');
  const makeRoot = (s) => String(s || '').replace(/(href|src)="(?!https?:|mailto:|#|\/\/|data:)([^"]*)"/g, (m, a, b) => a + '="../../' + b + '"');
  const headerRoot = makeRoot((newsPage.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0]);
  const footerRoot = makeRoot((newsPage.match(/<footer[\s\S]*?<\/footer>/) || [''])[0]);
  const cssVerN = (newsPage.match(/styles\.min\.css\?v=([0-9a-f]+)/) || [])[1] || '';
  const jsVerN = (newsPage.match(/app-news\.min\.js\?v=([0-9a-f]+)/) || [])[1] || '';
  const cssRoot = '../../css/styles.min.css' + (cssVerN ? '?v=' + cssVerN : '');
  const jsRoot = '../../js/app-news.min.js' + (jsVerN ? '?v=' + jsVerN : '');
  const lazyAd = (newsPage.match(/<script>\(function\(\)\{var go=function\(\)\{var s=document\.createElement\('script'\);[\s\S]*?<\/script>/) || [''])[0];

  let wrote = 0;
  for (const it of items) {
    const file = it.post ? String(it.post).replace(/^posts\//, '') : '';
    if (!file) continue;
    const link = it.link || '';
    const source = it.source || 'the publisher';
    const title = it.title || 'Untitled story';
    const cat = CAT_INFO[it.category || 'creator'] || CAT_INFO.creator;
    const url = 'https://youtubemedia.com/news/posts/' + file;
    const when = stampOf(it.date);
    const iso = isoOfDate(it.date);
    let summary = it.excerpt ? String(it.excerpt).slice(0, 155) : (it.body[0] || '').slice(0, 155);
    /* a one-line excerpt makes a thin search snippet: give it the next line of
       the story, or say plainly who reported it */
    if (summary.replace(/\s+/g, ' ').trim().length < 70) {
      const extra = String(it.body[1] || it.body[0] || '').replace(/\s+/g, ' ').trim();
      const tail = ' Reported by ' + (it.source || 'the wire') + ' — read the full story on Tube Media, with a link to the publisher.';
      summary = (summary.trim() + (extra && extra !== summary.trim() ? ' ' + extra : '') + tail).slice(0, 155).trim();
    }
    summary = decode(summary).replace(/\s+/g, ' ').trim();
    const others = items.filter((o) => o !== it && o.post && o.post !== it.post
      && (o.category || 'creator') === (it.category || 'creator')).slice(0, 4);
    const picks = others.length ? others : items.filter((o) => o !== it && o.post && o.post !== it.post).slice(0, 4);
    const related = picks.length
      ? '        <aside class="dh-related"><h2>More creator news</h2><ul>' +
        picks.map((o) => '<li><a href="' + escHtml(String(o.post).replace(/^posts\//, '')) + '">' + escHtml(o.title) + '</a> <span>' + escHtml(o.source || 'Wire') + '</span></li>').join('') +
        '</ul></aside>\n'
      : '';
    /* a story about payouts, deals or a platform points at the Tube Media page
       that does the numbers for it: a wire reader who cares about RPM is one
       tap from the calculator */
    const CONTEXT = [
      { re: /\b(rpm|cpm|payouts?|ad revenue|monetis|monetiz|partner program|creator rewards|creator fund|shorts fund|shorts|earnings|pay|pays|paying|paid|per 1,?000 views|per 1k views)\b/i,
        links: [['What your views pay — earnings calculator', '../../tools/earnings-calculator.html'], ['YouTube RPM by niche', '../../guides/youtube-rpm-by-niche.html']] },
      { re: /\b(brand deals?|sponsors?|sponsorship|sponsored|endorsement|influencer rates|rate card)\b/i,
        links: [['Brand deal calculator', '../../tools/sponsorship-calculator.html'], ['Brand deal rates by niche', '../../guides/brand-deal-rates-by-niche.html']] },
      { re: /\b(engagement rate|engagement|subscriber count|growth rate)\b/i,
        links: [['Engagement rate calculator', '../../tools/engagement-calculator.html'], ['What counts as a good engagement rate', '../../guides/good-engagement-rate.html']] },
      { re: /\b(tax|taxes|deductions?|write-?offs?)\b/i,
        links: [['Tax set-aside calculator', '../../tools/tax-set-aside-calculator.html']] },
      { re: /\b(instagram|reels?)\b/i,
        links: [['Instagram brand deal rates', '../../guides/instagram-brand-deal-rates.html']] },
      { re: /\b(tiktok)\b/i,
        links: [['What TikTok Creator Rewards pays', '../../guides/tiktok-creator-rewards-payout.html']] }
    ];
    const hayCtx = (String(it.title || '') + ' ' + (it.body || []).slice(0, 2).join(' ')).toLowerCase();
    const ctxHit = CONTEXT.find((c) => c.re.test(hayCtx));
    const context = ctxHit
      ? '        <aside class="dh-related dh-context"><h2>Work out the numbers</h2><ul>' +
        ctxHit.links.map(([label, href]) => '<li><a href="' + href + '">' + label + '</a></li>').join('') +
        '</ul></aside>\n'
      : '';
    const ld = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'NewsArticle',
          headline: title,
          description: summary,
          datePublished: iso || undefined,
          dateModified: iso || undefined,
          articleSection: cat[0],
          url,
          mainEntityOfPage: url,
          author: { '@type': 'Person', name: 'Sean C.', url: 'https://youtubemedia.com/about.html#sean-c' },
          publisher: { '@type': 'Organization', name: 'Tube Media', url: 'https://youtubemedia.com/', sameAs: ['https://www.youtube.com/@TuffChinofficial', 'https://instagram.com/tuffchin_', 'https://www.facebook.com/DancehallWorld', 'https://x.com/tuffchinrecords'] }
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://youtubemedia.com/' },
            { '@type': 'ListItem', position: 2, name: 'News', item: 'https://youtubemedia.com/news.html' },
            { '@type': 'ListItem', position: 3, name: cat[0], item: 'https://youtubemedia.com/news/' + cat[1] + '.html' },
            { '@type': 'ListItem', position: 4, name: title, item: url }
          ]
        }
      ]
    }).replace(/</g, '\\u003c');
    const bodyHtml = it.body.map((p) => '        <p>' + escHtml(decode(p)) + '</p>').join('\n');
    /* a story with under 120 words of its own text is marked noindex, follow:
       thin wire pages stay out of the index and out of the sitemap */
    const storyWordCount = it.body.reduce((n, p) => n + String(p || '').split(/\s+/).filter(Boolean).length, 0);
    const robotsMeta = storyWordCount < 120 ? 'noindex,follow' : 'index,follow,max-image-preview:large';
    const pageHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)} | Tube Media</title>
<meta name="description" content="${escHtml(summary)}">
<meta name="robots" content="${robotsMeta}">
<meta name="theme-color" content="#0a0a0c">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${escHtml(title)}">
<meta property="og:description" content="${escHtml(summary)}">
<meta property="og:type" content="article">
<meta property="og:url" content="${url}">
<meta property="og:image" content="https://youtubemedia.com/images/og/tube-media.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Tube Media — free creator money tools">
<meta property="og:site_name" content="Tube Media">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escHtml(title)}">
<meta name="twitter:description" content="${escHtml(summary)}">
<meta name="twitter:image" content="https://youtubemedia.com/images/og/tube-media.png">
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../../apple-touch-icon.png">
<link rel="manifest" href="../../manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tube Media">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
${lazyAd}
<link rel="stylesheet" href="${cssRoot}">
<script type="application/ld+json">${ld}</script>
</head>
<body data-page="news">
<a class="skip-link" href="#main">Skip to content</a>
${headerRoot}
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="../../index.html">Home</a> <span aria-hidden="true">/</span> <a href="../../news.html">News</a> <span aria-hidden="true">/</span> <a href="../${cat[1]}.html">${escHtml(cat[0])}</a> <span aria-hidden="true">/</span> <span>Story</span>
      </nav>
      <span class="kicker">${escHtml(cat[0])} · ${escHtml(source)}</span>
      <h1>${escHtml(title)}</h1>
      <p class="article-meta"><span class="byline">By <a href="../../about.html#sean-c" rel="author">Sean C.</a> · <a href="../../methodology.html">the method</a>${when ? ' · <time datetime="' + escHtml(iso) + '">' + escHtml(when) + '</time>' : ''}</span></p>
    </div>
  </section>
  <section class="section">
    <div class="wrap post-layout">
      <article class="article dh-post">
${bodyHtml}
        <p class="dh-post-credit">Read the full story at <a href="${escHtml(link)}" target="_blank" rel="noopener noreferrer">${escHtml(source)} ↗</a></p>
${context}${related}        <p class="dh-post-back"><a href="../../news.html">← Back to the news wire</a> · <a href="../${cat[1]}.html">More ${escHtml(cat[0].toLowerCase())} news</a></p>
      </article>
      <aside class="post-side" aria-label="Advertisement">
        <div class="ad-slot post-side-ad"><span>Advertisement</span></div>
      </aside>
    </div>
  </section>
</main>
${footerRoot}
<script src="${jsRoot}" defer></script>
</body>
</html>
`;
    const dest = new URL(file, postsDir);
    let old = '';
    try { old = await readFile(dest, 'utf8'); } catch (err) { old = ''; }
    if (old !== pageHtml) await writeFile(dest, pageHtml, 'utf8');
    wrote += 1;
  }
  if (wrote) console.log(`[news] ${wrote} story page(s) on the wire`);

  /* one page per story: a spare file holding the same headline is the same
     story under a second name, so it goes (the shorter name stays); the removed
     address is sent on to the page that was kept, so it is never a 404 */
  try {
    const names = (await readdir(postsDir)).filter((n) => /\.html$/.test(n))
      .sort((a, b) => a.length - b.length || a.localeCompare(b));
    const byHead2 = new Map();
    const folded = [];
    for (const name of names) {
      let html = '';
      try { html = await readFile(new URL(name, postsDir), 'utf8'); } catch (err) { continue; }
      const head = (html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1];
      if (!head) continue;
      if (!byHead2.has(head)) { byHead2.set(head, name); continue; }
      const keep = byHead2.get(head);
      if (name === keep) continue;
      try { await unlink(new URL(name, postsDir)); } catch (err) { /* already gone */ }
      folded.push([name.replace(/\.html$/, ''), keep.replace(/\.html$/, '')]);
    }
    if (folded.length) {
      try {
        const rPath = new URL('../_redirects', import.meta.url);
        let txt = '';
        try { txt = await readFile(rPath, 'utf8'); } catch (err) { txt = ''; }
        const OPEN = '# duplicate story pages folded into one — managed by scripts/fetch-news.mjs';
        const CLOSE = '# end news redirects';
        const escRe2 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const blockRe2 = new RegExp('\\n?' + escRe2(OPEN) + '[\\s\\S]*?' + escRe2(CLOSE) + '\\n?');
        const prev = (txt.match(new RegExp(escRe2(OPEN) + '([\\s\\S]*?)' + escRe2(CLOSE))) || [])[1] || '';
        const lines = prev.split('\n').map((s) => s.trim()).filter(Boolean);
        for (const [drop, keep] of folded) {
          const from = '/news/posts/' + drop, to = '/news/posts/' + keep;
          if (!lines.some((l) => l.startsWith(from + ' ') || l.startsWith(from + '.html '))) {
            lines.push(from + '.html  ' + to + '  301');
            lines.push(from + '  ' + to + '  301');
          }
        }
        while (lines.length > 300) lines.shift();
        const base = txt.replace(blockRe2, '').replace(/\s+$/, '');
        const next = base + '\n\n' + OPEN + '\n' + lines.join('\n') + '\n' + CLOSE + '\n';
        if (next !== txt) await writeFile(rPath, next, 'utf8');
      } catch (err) { /* the redirects file stays as it was */ }
    }
  } catch (err) {
    console.warn('[news] duplicate pages not tidied: ' + err.message);
  }

  /* a story page written earlier keeps a one-line description when its feed
     gave only a teaser: give it the opening of its own text, so the search
     result line is a sentence rather than a fragment */
  try {
    const names = (await readdir(postsDir)).filter((n) => /\.html$/.test(n));
    let fixed = 0;
    for (const name of names) {
      const file = new URL(name, postsDir);
      let html = await readFile(file, 'utf8');
      const m = html.match(/<meta name="description" content="([^"]*)"/);
      if (!m || m[1].length >= 60) continue;
      const firstP = stripHtml((html.match(/<p>([\s\S]*?)<\/p>/) || [])[1] || '');
      const base = decode(m[1]).replace(/\s+/g, ' ').trim();
      let desc = (base + (firstP && firstP.slice(0, 24) !== base.slice(0, 24) ? ' ' + firstP : '')
        + ' Read the full story on Tube Media, with a link to the publisher.').replace(/\s+/g, ' ').trim();
      if (desc.length > 155) desc = desc.slice(0, 152).replace(/\s+\S*$/, '') + '…';
      if (desc.length < 60) continue;
      html = html.replace(m[0], '<meta name="description" content="' + escHtml(desc) + '">');
      await writeFile(file, html, 'utf8');
      fixed += 1;
    }
    if (fixed) console.log('[news] ' + fixed + ' thin description(s) filled out');
  } catch (err) {
    console.warn('[news] thin descriptions not tidied: ' + err.message);
  }

  /* every wire story ever written stays on disk, so an archive page lists the
     whole run newest first: stories that have dropped off the live lists keep
     a link from somewhere on the site, and a reader can go back through them */
  let archiveCount = 0;
  try {
    const names = (await readdir(postsDir)).filter((n) => /\.html$/.test(n));
    const rowsA = [];
    for (const name of names) {
      let html = '';
      try { html = await readFile(new URL(name, postsDir), 'utf8'); } catch (err) { continue; }
      const head = (html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1] || '';
      const when = (html.match(/<time datetime="([^"]+)"/) || [])[1] || '';
      const from = (html.match(/<span class="kicker">([\s\S]*?)<\/span>/) || [])[1] || '';
      rowsA.push({ name, title: stripHtml(head) || name.replace(/\.html$/, ''), when, source: stripHtml(from) });
    }
    rowsA.sort((a, b) => String(b.when).localeCompare(String(a.when)) || a.name.localeCompare(b.name));
    archiveCount = rowsA.length;
    const listHtml = '<ul class="dh-archive-list">\n' + rowsA.map((r) => {
      const day = /^\d{4}-\d{2}-\d{2}/.test(r.when) ? r.when.slice(8, 10) : '';
      return '  <li>' + (day ? '<span class="dh-archive-day">' + escHtml(day) + '</span> ' : '')
        + '<a href="posts/' + escHtml(r.name) + '">' + escHtml(r.title) + '</a>'
        + (r.source ? ' <span class="dh-archive-src">' + escHtml(r.source) + '</span>' : '') + '</li>';
    }).join('\n') + '\n</ul>';
    const headUp = (s) => String(s || '').replace(/(href|src)="(?!https?:|mailto:|#|\/\/|data:)([^"]*)"/g, (m, a, b) => a + '="../' + b + '"');
    const headerOne = headUp((newsPage.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0]);
    const footerOne = headUp((newsPage.match(/<footer[\s\S]*?<\/footer>/) || [''])[0]);
    const cssRel = '../css/styles.min.css' + (cssVerN ? '?v=' + cssVerN : '');
    const jsRel = '../js/app-news.min.js' + (jsVerN ? '?v=' + jsVerN : '');
    const archiveUrl = 'https://youtubemedia.com/news/archive.html';
    const archiveHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Creator news archive — every story on the Tube Media wire</title>
<meta name="description" content="Every creator economy, YouTube, TikTok and Instagram story Tube Media has carried, newest first, each credited to the publisher that reported it.">
<meta name="keywords" content="creator news archive, youtube news archive, tiktok news archive, creator economy stories, creator news wire">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="canonical" href="${archiveUrl}">
<meta property="og:type" content="website">
<meta property="og:title" content="Creator news archive — every story on the Tube Media wire">
<meta property="og:description" content="Every creator economy and platform story Tube Media has carried, newest first, each credited to its publisher.">
<meta property="og:url" content="${archiveUrl}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="https://youtubemedia.com/images/og/tube-media.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Creator news archive">
<meta name="twitter:description" content="Every story on the Tube Media creator news wire, newest first.">
<meta name="twitter:image" content="https://youtubemedia.com/images/og/tube-media.png">
<meta name="theme-color" content="#0a0a0c">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<link rel="manifest" href="../manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tube Media">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
${lazyAd}
<link rel="stylesheet" href="${cssRel}">
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'CollectionPage', name: 'Creator news archive', url: archiveUrl, description: 'Every creator economy, YouTube, TikTok and Instagram story Tube Media has carried, newest first.', isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: 'https://youtubemedia.com/' } },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://youtubemedia.com/' },
      { '@type': 'ListItem', position: 2, name: 'News', item: 'https://youtubemedia.com/news.html' },
      { '@type': 'ListItem', position: 3, name: 'Archive', item: archiveUrl }
    ] }
  ]
}).replace(/</g, '\\u003c')}</script>
</head>
<body data-page="news-category">
<a class="skip-link" href="#main">Skip to content</a>
${headerOne}
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="../news.html">News</a> <span aria-hidden="true">/</span> <span>Archive</span>
      </nav>
      <span class="kicker">Every story</span>
      <h1>Creator news <span class="hl-lime">archive</span></h1>
      <p class="article-meta">${rowsA.length} stories · newest first</p>
    </div>
  </section>
  <section class="section">
    <div class="wrap wrap--narrow">
      <article class="article">
        <p>Every creator economy, YouTube, TikTok and Instagram story Tube Media has carried, newest first. Each one credits the publisher that reported it and links to their full report. <a href="../news.html">The live wire</a> holds the current run of stories.</p>
${listHtml}
        <p class="dh-post-back"><a href="../news.html">← Back to the creator news wire</a></p>
      </article>
    </div>
  </section>
</main>
${footerOne}
<script src="${jsRel}" defer></script>
</body>
</html>
`;
    const archivePath = new URL('../news/archive.html', import.meta.url);
    let oldA = '';
    try { oldA = await readFile(archivePath, 'utf8'); } catch (err) { oldA = ''; }
    if (oldA !== archiveHtml) {
      await writeFile(archivePath, archiveHtml, 'utf8');
      console.log(`[news] wrote news/archive.html (${archiveCount} stories)`);
    }
  } catch (err) {
    console.warn('[news] archive not built: ' + err.message);
  }

  /* list the story pages in the sitemap so a search engine finds them (an
     older story's page stays on disk once it was written) */
  try {
    const smPath = new URL('../sitemap.xml', import.meta.url);
    let sm = await readFile(smPath, 'utf8');
    const today = new Date().toISOString().slice(0, 10);
    const clean = sm.replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/news\/posts\/[^<]+<\/loc>[\s\S]*?<\/url>/g, '')
      .replace(/\s*<url>\s*<loc>https:\/\/youtubemedia\.com\/news\/archive(?:\.html)?<\/loc>[\s\S]*?<\/url>/g, '');
    /* the clean addresses Cloudflare Pages serves these pages at, leaving out
       the thin stories that are marked noindex */
    const allPostFiles = (await readdir(postsDir)).filter((n) => /\.html$/.test(n)).sort();
    const livePostFiles = [];
    for (const f of allPostFiles) {
      try {
        const text = await readFile(new URL(f, postsDir), 'utf8');
        if (!/<meta name="robots" content="[^"]*noindex/i.test(text)) livePostFiles.push(f);
      } catch (err) { /* skip an unreadable page */ }
    }
    const urls = ['https://youtubemedia.com/news/archive'].concat(livePostFiles
      .map((f) => 'https://youtubemedia.com/news/posts/' + f.replace(/\.html$/, '')));
    const blocks = urls.map((u) => '  <url>\n    <loc>' + u + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>hourly</changefreq>\n    <priority>0.6</priority>\n  </url>').join('\n');
    const anchor = clean.indexOf('<loc>https://youtubemedia.com/news</loc>');
    const anchorEnd = anchor > -1 ? clean.indexOf('</url>', anchor) : -1;
    let next = clean;
    if (anchorEnd > -1 && blocks) next = clean.slice(0, anchorEnd + 6) + '\n' + blocks + clean.slice(anchorEnd + 6);
    if (next !== sm) {
      await writeFile(smPath, next, 'utf8');
      console.log(`[news] sitemap: ${urls.length} story page(s) listed`);
    }
  } catch (err) {
    console.warn('[news] sitemap not updated: ' + err.message);
  }

  const out = {
    generatedAt: new Date().toISOString(),
    items
  };
  /* the feed carries characters, not markup entities */
  for (const it of out.items) {
    if (it.title) it.title = decode(it.title);
    if (it.excerpt) it.excerpt = decode(it.excerpt);
    if (Array.isArray(it.body)) it.body = it.body.map((p) => decode(p));
  }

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
  const cardHtml = (it, prefix) => {
    /* a story with a page of its own opens on Tube Media; the rest link out */
    const base = typeof prefix === 'string' && prefix ? prefix : 'news/';
    const local = it.post ? base + String(it.post) : '';
    const link = local ? esc(local) : esc(it.link || '#');
    const attrs = local ? '' : ' target="_blank" rel="noopener noreferrer"';
    const title = esc(it.title || 'Untitled story');
    const src = esc(it.source || 'Wire');
    const when = stampUtc(it.date);
    const iso = isoOf(it.date);
    const excerpt = it.excerpt ? '<p class="news-excerpt">' + esc(it.excerpt) + '</p>' : '';
    return '<article class="news-card"><div class="news-meta"><span class="news-source">' + src + '</span>' +
      (when ? '<time datetime="' + iso + '">' + esc(when) + '</time>' : '') +
      '</div><h3><a href="' + link + '"' + attrs + '>' + title + '</a></h3>' +
      excerpt + '<a class="news-more" href="' + link + '"' + attrs + '>' + (local ? 'Read the story →' : 'Read at source ↗') + '</a></article>';
  };

  const newsHtmlPath = new URL('../news.html', import.meta.url);
  const newsHtml = await readFile(newsHtmlPath, 'utf8');
  const cssVer = (newsHtml.match(/styles\.min\.css\?v=([0-9a-f]+)/) || [])[1] || '';
  const jsVer = (newsHtml.match(/app-news\.min\.js\?v=([0-9a-f]+)/) || [])[1] || '';
  const cssHref = '../css/styles.min.css' + (cssVer ? '?v=' + cssVer : '');
  const jsHref = '../js/app-news.min.js' + (jsVer ? '?v=' + jsVer : '');

  if (newsHtml.indexOf('<!-- news:start -->') > -1 && newsHtml.indexOf('<!-- news:end -->') > -1) {
    const cards = items.slice(0, 48).map((it) => cardHtml(it)).join('\n');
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
      ? list.map((it) => cardHtml(it, '../news/')).join('\n')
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
        <p>This page collects the ${esc(c.name)} headlines the Tube Media news wire pulled from public RSS feeds. The feed is refreshed several times a day by a scheduled job. Stories whose text could be read open on Tube Media with a credit and a link to the publisher; the rest link straight out.</p>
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
