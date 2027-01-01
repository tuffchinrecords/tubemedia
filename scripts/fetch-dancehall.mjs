#!/usr/bin/env node
/* ============================================================
   Tube Media — dancehall timeline refresher.
   Fetches public RSS feeds about dancehall artists and music, keeps
   the headline, a short excerpt and the publisher it came from, and
   writes dancehall.json, dancehall-feed.xml and the static timeline
   in dancehall/index.html. Every entry credits and links its source.
   No dependencies. Runs in GitHub Actions (.github/workflows/dancehall.yml).
   ============================================================ */

import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';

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

/* the id of a YouTube video behind any of its addresses, for the player */
const ytIdOf = (link) => {
  const m = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?[^#]*?\bv=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(String(link || ''));
  return m ? m[1] : '';
};

/* most of the story, read on our page: paragraphs from the feed's own content,
   or from the article page when the feed only sends a teaser */
const MAX_PARAS = 12;
const MAX_BODY_CHARS = 3000;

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

/* the whole of a story the page itself declares, as structured data */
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

const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const fetchArticleBody = async (url) => {
  const res = await fetch(url, {
    headers: {
      'user-agent': BROWSER_UA,
      accept: 'text/html,application/xhtml+xml'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const html = await res.text();
  const article = (html.match(/<article[\s>][\s\S]*?<\/article>/i) || [])[0] || html;
  const og = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  const image = og ? decode(og[1]) : '';
  const stated = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  let body = capParagraphs(paragraphsFromHtml(article));
  if (!body.length) {
    const full = structuredBody(html);
    if (full) {
      body = capParagraphs(full.split(/\n+/).map((p) => p.trim()).filter((p) => p.length >= 45));
    }
  }
  return {
    body,
    image: isHttp(image) ? image : '',
    summary: stated ? decode(stated[1]).replace(/\s+/g, ' ').trim() : ''
  };
};

/* a link a reader can open. When the publisher's article address could not be
   found, the story points at the publisher's own search for its headline, or
   at their front page when the search cannot be asked — and an address that
   does not answer at all is left out rather than shown broken */
const linkOk = async (url) => {
  const ask = async (method) => {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      headers: { 'user-agent': BROWSER_UA, accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      signal: AbortSignal.timeout(10000)
    });
    try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (err) { /* nothing to drain */ }
    return res.status;
  };
  for (const method of ['GET', 'HEAD']) {
    try {
      const status = await ask(method);
      if (method === 'GET' && (status === 405 || status === 501)) continue;
      return (status >= 200 && status < 400) || status === 401 || status === 403 || status === 429;
    } catch (err) { /* try the other method, then say no */ }
  }
  return false;
};
const fallbackLinks = new Map();
const fallbackFor = async (site, title) => {
  const base = String(site || '').replace(/\/+$/, '');
  if (!isHttp(base)) return null;
  const key = base + '|' + String(title || '');
  if (fallbackLinks.has(key)) return fallbackLinks.get(key);
  let out = null;
  const search = base + '/?s=' + encodeURIComponent(title || '');
  if (await linkOk(search)) out = { url: search, search: true };
  else if (await linkOk(base + '/')) out = { url: base + '/', search: false };
  fallbackLinks.set(key, out);
  return out;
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

/* a Google News RSS link is a wrapper: the story it points at is hidden behind
   Google's own redirect, and a reader who taps it can land on Google's "we're
   sorry" page instead of the story. This asks Google's own decoder for the
   publisher's address, the same call the Google News web page makes */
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
  let res = null;
  for (let attempt = 0; attempt < 2 && !res; attempt += 1) {
    try {
      const got = await fetch(url, {
        headers: {
          'user-agent': BROWSER_UA,
          accept: 'text/html,application/xhtml+xml'
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(12000)
      });
      if (got.ok) res = got;
    } catch (err) { res = null; }
  }
  if (!res) return { link: url, body: [] };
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
  if (!target || /news\.google\.com/i.test(target)) return { link: url, body: [] };
  target = target.replace(/&amp;/g, '&').replace(/[?&]utm_[^&=]+=[^&]*/g, '').replace(/[?&]$/, '');
  let body = [];
  let image = '';
  let summary = '';
  try {
    const got = await fetchArticleBody(target);
    body = got.body;
    image = got.image;
    summary = got.summary || '';
  } catch (err) {
    /* the publisher's page may refuse us: keep its link at least */
  }
  return { link: target, body, image, summary };
};

/* most of the publishers here run WordPress, whose public API hands over the
   story's own text and its address — even when the Google News wrapper cannot
   be opened and the page itself turns our bot away */
const normTitle = (s) =>
  String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* words that say nothing about which story this is */
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'his', 'her', 'are', 'was',
  'were', 'has', 'have', 'but', 'not', 'you', 'out', 'new', 'after', 'over', 'into', 'about', 'will',
  'its', 'their', 'they', 'she', 'him', 'who', 'why', 'how', 'what', 'when', 'all', 'off', 'now']);
const wordsOf = (s) => normTitle(s).split(' ').filter((w) => w.length > 2 && !STOP.has(w));
const sharedWords = (a, b) => {
  const A = wordsOf(a);
  const B = new Set(wordsOf(b));
  if (!A.length) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit += 1;
  return hit / A.length;
};

const wpTried = [];
let wpHits = 0;
const wpStory = async (site, title) => {
  if (!isHttp(site) || !title) return null;
  const base = String(site).replace(/\/+$/, '');
  wpTried.push(base);
  const words = wordsOf(title);
  if (!words.length) return null;
  /* a whole headline as a search phrase finds nothing, so a few of its words
     are asked for and the answer is checked against the headline itself; the
     plain ?rest_route= address is tried too, for the hosts that close
     /wp-json/ at their firewall */
  const qs = (q) => 'search=' + encodeURIComponent(q) + '&per_page=6&_fields=link,title,content';
  for (const n of [6, 8, 4]) {
    const q = words.slice(0, n).join(' ');
    if (!q) continue;
    for (const url of [base + '/wp-json/wp/v2/posts?' + qs(q), base + '/?rest_route=/wp/v2/posts&' + qs(q)]) {
      try {
        const res = await fetch(url, {
          headers: {
            'user-agent': BROWSER_UA,
            accept: 'application/json,text/plain,*/*'
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(12000)
        });
        if (!res.ok) continue;
        const list = await res.json();
        if (!Array.isArray(list) || !list.length) continue;
        let best = null, bestScore = 0;
        for (const p of list) {
          if (!p || !p.title) continue;
          const score = sharedWords(title, decode(p.title.rendered));
          if (score > bestScore) { bestScore = score; best = p; }
        }
        if (!best || bestScore < 0.5) continue;
        const html = best.content && best.content.rendered ? best.content.rendered : '';
        const body = capParagraphs(paragraphsFromHtml(html));
        const link = isHttp(best.link) ? best.link : '';
        /* the story's own address is worth having even when its text came back empty */
        if (!body.length && !link) continue;
        const img = html.match(/<img[^>]+src=["']([^"']+)["']/i);
        if (body.length) wpHits += 1;
        return { link, body, image: img && isHttp(img[1]) ? decode(img[1]) : '' };
      } catch (err) {
        /* try the next address, then fewer words */
      }
    }
  }
  return null;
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
      /* the publisher's own address: Google News puts it on its <source>, and
         a direct feed item already carries the publisher's link */
      const srcTag = block.match(/<source[^>]*url=["']([^"']+)["']/i);
      let site = srcTag ? decode(srcTag[1]) : '';
      if (!site && isHttp(link) && !/news\.google\.com/i.test(link)) {
        try { site = new URL(link).origin; } catch (err) { site = ''; }
      }
      const media = block.match(/<media:thumbnail\s[^>]*url=["']([^"']+)["']/i)
        || block.match(/<media:content\s[^>]*url=["']([^"']+)["']/i)
        || block.match(/<enclosure\s[^>]*url=["']([^"']+)["']/i);
      const image = media ? decode(media[1]) : '';
      return { title, link, source, date, excerpt, body, tags, site: isHttp(site) ? site : '', image: isHttp(image) ? image : '' };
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
      const rawThumb = thumbTag ? decode(thumbTag[1]) : id ? 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' : '';
      const date = stripHtml(pick(block, 'published'));
      const desc = stripHtml(pick(block, 'media:description'));
      return {
        title, link, source: PROMO.name, date,
        excerpt: desc ? truncate(desc, 280) : '',
        thumb: lightUrl(rawThumb, 480, 270, 68) || rawThumb,
        promo: true, short, video: id
      };
    })
    .filter((item) => item.title && isHttp(item.link) && isHttp(item.thumb));
};

const esc = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/* a card shows a short snippet; the whole story lives on its own post page */
const SNIPPET_CHARS = 180;
const shorten = (s, len) => {
  const text = String(s || '').replace(/\s+/g, ' ').trim();
  if (text.length <= len) return text;
  const cut = text.slice(0, len);
  const space = cut.lastIndexOf(' ');
  return (space > len * 0.6 ? cut.slice(0, space) : cut).replace(/[,.;:\s]+$/, '') + '…';
};
const snippetFor = (item) => {
  if (item.excerpt) return item.excerpt;
  if (item.body && item.body.length) return shorten(item.body[0], SNIPPET_CHARS);
  return '';
};
/* pictures go through a resizing cache as small WebP files, so a story costs
   a few kilobytes instead of a full-size JPEG from the publisher */
const lightUrl = (url, w, h, q) => {
  if (!/^https?:\/\//i.test(url || '')) return '';
  if (url.indexOf('images.weserv.nl') > -1) return url;
  const bare = url.replace(/^https?:\/\//i, '');
  return 'https://images.weserv.nl/?url=' + encodeURIComponent(bare) + '&w=' + w + '&h=' + h + '&fit=cover&output=webp&q=' + q;
};
/* the same picture at three widths: the browser takes the smallest file that
   is still sharp on its own screen, so a slow phone stays light while a retina
   screen gets a crisp cover instead of a stretched one */
const srcSetFor = (url, w, h, q, small, large) => {
  if (!/^https?:\/\//i.test(url || '')) return '';
  if (url.indexOf('images.weserv.nl') > -1) return '';
  const at = (ww) => lightUrl(url, ww, Math.round((ww * h) / w), q);
  const list = [[small, at(small)], [w, at(w)], [large, at(large)]];
  return ' srcset="' + esc(list.map((p) => p[1] + ' ' + p[0] + 'w').join(', ')) +
    '" sizes="(max-width:620px) 92vw, ' + w + 'px"';
};
/* no picture from the publisher: a made-in-house cover in the site's colours,
   chosen from the headline so the row does not look stamped out */
const COVERS = [
  ['#ff2e88', '#7b5cff'],
  ['#7b5cff', '#19a7ff'],
  ['#ff7a1a', '#ff2e88'],
  ['#7b5cff', '#2a1b5e'],
  ['#19a7ff', '#7b5cff'],
  ['#c8ff2e', '#0a7d3f']
];
const coverFor = (item) => {
  const text = String(item.title || '') + ' ' + String(item.source || '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) & 0xffff;
  return COVERS[hash % COVERS.length];
};
const slugFor = (item) => {
  let host = 'story';
  try {
    host = new URL(item.link).hostname.replace(/^www\./, '').split('.')[0];
  } catch (err) {
    /* keep the default */
  }
  const words = String(item.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 8)
    .join('-');
  const days = /^\d{4}-\d{2}-\d{2}/.test(isoOf(item.date)) ? isoOf(item.date) : '';
  const stamp = days ? '-' + days.slice(0, 10) : '';
  return (host + '-' + (words || 'story') + stamp).replace(/-+/g, '-').slice(0, 90);
};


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
      /* the feeds are asked one at a time, with a breath between them: Google
         News answers a burst with a 429 */
      await new Promise((r) => setTimeout(r, 700));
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

  /* the stories read on the last run are kept: the same page is not fetched
     again every hour, and a story keeps its text even if the wire drops it */
  let prevItems = [];
  try {
    const prev = JSON.parse(await readFile(new URL('../dancehall.json', import.meta.url), 'utf8'));
    prevItems = prev && Array.isArray(prev.items) ? prev.items : [];
  } catch (err) {
    /* nothing kept yet */
  }
  const keyOf = (link) => String(link || '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
  const prevByKey = new Map();
  for (const it of prevItems) {
    if (it && it.link && it.body && it.body.length) prevByKey.set(keyOf(it.link), it);
  }
  let reused = 0;
  for (const item of items) {
    if (item.body && item.body.length) continue;
    const hit = prevByKey.get(keyOf(item.link));
    if (!hit) continue;
    item.body = hit.body;
    if (!item.image && hit.image) item.image = hit.image;
    if (!item.site && hit.site) item.site = hit.site;
    reused += 1;
    /* a text kept under the old, shorter cap is read once more so the page
       can carry more of the story */
    if (hit.deep !== true && hit.body.length >= 6) item.reopen = true;
  }
  if (reused) console.log(`[dancehall] kept ${reused} story texts from the last run`);

  /* feeds that only send a teaser: read the story from its own page */
  const queue = items
    .filter((it) => (!(it.body && it.body.length) || it.reopen) && !/news\.google\.com/i.test(it.link))
    .slice(0, 60);
  let filled = 0;
  const readStory = async () => {
    for (;;) {
      const item = queue.shift();
      if (!item) return;
      try {
        const got = await fetchArticleBody(item.link);
        if (got.body.length && (!item.body || got.body.length >= item.body.length)) {
          item.body = got.body;
          filled += 1;
        }
        if (got.image && !item.image) item.image = got.image;
        if (got.summary && !item.excerpt) item.excerpt = truncate(got.summary, EXCERPT_LENGTH);
      } catch (err) {
        /* keep the excerpt it came with */
      }
      if ((!item.body || !item.body.length) && item.site) {
        const wp = await wpStory(item.site, item.title);
        if (wp && wp.body.length) {
          item.body = wp.body;
          if (wp.image && !item.image) item.image = wp.image;
          filled += 1;
        }
      }
      if (item.reopen) item.deep = true;
    }
  };
  await Promise.all(Array.from({ length: 6 }, readStory));
  if (filled) console.log(`[dancehall] read ${filled} full stories from their own pages`);

  /* Google News items: open the wrapped link, find the publisher's page, read it */
  const gnews = items.filter((it) => /news\.google\.com/i.test(it.link) && (!(it.body && it.body.length) || it.reopen)).slice(0, 60);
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
        if (out.body.length && (!item.body || out.body.length >= item.body.length)) {
          item.body = out.body;
          read += 1;
          if (out.link && out.link !== item.link) {
            item.link = out.link;
            links += 1;
          }
        }
        if (out.image && !item.image) item.image = out.image;
        if (out.summary && !item.excerpt) item.excerpt = truncate(out.summary, EXCERPT_LENGTH);
      } catch (err) {
        /* leave the Google link as it came */
      }
      if ((!item.body || !item.body.length) && item.site) {
        const wp = await wpStory(item.site, item.title);
        if (wp) {
          if (wp.body.length) {
            item.body = wp.body;
            if (wp.image && !item.image) item.image = wp.image;
            read += 1;
          }
          if (wp.link && wp.link !== item.link) {
            item.link = wp.link;
            links += 1;
          }
        }
      }
      if (item.reopen) item.deep = true;
    }
  };
  await Promise.all(Array.from({ length: 6 }, openWrapped));
  if (links || read) console.log(`[dancehall] opened ${links} wrapped links, read ${read} stories`);
  if (wpTried.length) console.log(`[dancehall] publishers' WordPress API: ${wpHits} of ${wpTried.length} asked`);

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

  for (const item of lineup) { delete item.tags; delete item.reopen; }

  /* a publisher's picture can vanish or refuse hot links: a small probe through
     the resizer says whether it still answers, and one that does not is dropped
     so the story keeps its text and the timeline its own cover instead of a
     broken frame */
  let picsDropped = 0;
  try {
    const probe = async (url) => {
      if (!/^https?:\/\//i.test(url || '')) return false;
      if (url.indexOf('images.weserv.nl') > -1) return true;
      try {
        const res = await fetch(lightUrl(url, 32, 32, 40), {
          headers: { 'user-agent': BROWSER_UA },
          signal: AbortSignal.timeout(8000)
        });
        if (res.body && res.body.cancel) { try { await res.body.cancel(); } catch (err) { /* ignore */ } }
        /* only a definite "not there" drops the picture: a cache that is busy
           or a slow answer leaves the story as it is */
        if (res.ok) return true;
        return res.status >= 500 || res.status === 429;
      } catch (err) {
        return true;
      }
    };
    const withPics = lineup.filter((it) => it && !it.promo && /^https?:\/\//i.test(it.image || ''));
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (;;) {
        const item = withPics.shift();
        if (!item) return;
        if (!(await probe(item.image))) {
          item.image = '';
          picsDropped += 1;
        }
      }
    }));
  } catch (err) {
    console.warn('[dancehall] pictures not checked: ' + err.message);
  }
  if (picsDropped) console.log(`[dancehall] dropped ${picsDropped} picture(s) that no longer answer`);

  /* each story, with its text or its teaser, becomes a post of its own, and
     every card on the timeline points at its page */
  const pagePath = new URL('../dancehall/index.html', import.meta.url);
  const page = await readFile(pagePath, 'utf8');
  const postsDir = new URL('../dancehall/posts/', import.meta.url);
  /* the weekly chart, so a story about a listed artist can point at their page
     and say where they stand — the one bit of context only this site has */
  const chartArtists = [];
  try {
    const chart = JSON.parse(await readFile(new URL('../dancehall/artists.json', import.meta.url), 'utf8'));
    const scrub = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const row of chart.rows || []) {
      const name = String(row[2] || '').trim();
      if (name.length < 4 || /^(various|unknown)$/i.test(name)) continue;
      chartArtists.push({
        name: name,
        re: scrub(name),
        slug: row[7] || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
        rank: row[0], peak: row[5], weeks: row[6]
      });
    }
  } catch (err) {
    console.warn('[dancehall] chart not read: ' + err.message);
  }
  /* the faces of the chart's top names, from Wikimedia Commons with their
     credits, saved by scripts/fetch-artist-photos.mjs */
  let artistPhotos = {};
  try {
    const ph = JSON.parse(await readFile(new URL('../dancehall/artist-photos.json', import.meta.url), 'utf8'));
    artistPhotos = (ph && ph.photos) || {};
  } catch (err) { artistPhotos = {}; }
  const up = (s) => String(s || '').replace(/(href|src)="\.\.\//g, '$1="../../');
  const headerHtml = up((page.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0]);
  const footerHtml = up((page.match(/<footer[\s\S]*?<\/footer>/) || [''])[0]);
  const styleHtml = (page.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n').replace(/\.\.\//g, '../../');
  const scriptHtml = up((page.match(/<script src="[^"]*app[^"]*" defer><\/script>/g) || []).join('\n'));
  /* the archive sits beside the timeline, one folder up from a post page */
  const headerRoot = (page.match(/<header class="site-header">[\s\S]*?<\/header>/) || [''])[0];
  const footerRoot = (page.match(/<footer[\s\S]*?<\/footer>/) || [''])[0];
  const styleRoot = (page.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n');
  const scriptRoot = (page.match(/<script src="[^"]*app[^"]*" defer><\/script>/g) || []).join('\n');

  await mkdir(postsDir, { recursive: true });
  const written = new Set();
  /* a story that already has a page keeps the one it has: the feed sometimes
     sends the same story twice under a different source (Google News first,
     the publisher itself later), and that is one page, not two */
  const pagesByHeadline = new Map();
  try {
    for (const name of (await readdir(postsDir)).filter((n) => /\.html$/.test(n))) {
      const html = await readFile(new URL(name, postsDir), 'utf8');
      const head = (html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1];
      if (head && !pagesByHeadline.has(head)) pagesByHeadline.set(head, name);
    }
  } catch (err) { /* first run */ }
  /* every entry in the line-up gets its page first, so each page can point at
     the others as it is written */
  const postFile = new Map();
  for (const item of lineup) {
    const head = esc(item.title || 'Story');
    const already = pagesByHeadline.get(head);
    if (already && !written.has(already)) {
      written.add(already);
      postFile.set(item, already);
      item.post = 'posts/' + already;
      continue;
    }
    const slug = slugFor(item);
    let file = slug + '.html';
    for (let n = 2; written.has(file); n += 1) file = slug + '-' + n + '.html';
    written.add(file);
    postFile.set(item, file);
    item.post = 'posts/' + file;
    pagesByHeadline.set(head, file);
  }
  let postCount = 0;
  /* titles are cut to fit beside the site name; two stories that cut the same
     way keep their last words, so no two pages end up with one title */
  const usedTitles = new Set();
  const postTitleKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const uniqueTitle = (title) => {
    let pick = shorten(title, 46);
    if (!usedTitles.has(postTitleKey(pick))) { usedTitles.add(postTitleKey(pick)); return pick; }
    const words = String(title || '').replace(/\s+/g, ' ').trim().split(' ');
    if (words.length > 2) {
      const alt = (shorten(words.slice(0, -1).join(' '), 34) + ' ' + shorten(words.slice(-1).join(' '), 11)).trim();
      if (!usedTitles.has(postTitleKey(alt))) { usedTitles.add(postTitleKey(alt)); return alt; }
    }
    for (let n = 2; n < 20; n += 1) {
      const alt = shorten(title, 41) + ' ' + n;
      if (!usedTitles.has(postTitleKey(alt))) { usedTitles.add(postTitleKey(alt)); return alt; }
    }
    return pick;
  };
  for (const item of lineup) {
    const file = postFile.get(item);
    /* four more stories from the timeline, the publisher's own first */
    const others = lineup.filter((o) => o !== item && o.post && !o.promo);
    const sameSource = others.filter((o) => o.source === item.source);
    const picks = sameSource.concat(others.filter((o) => o.source !== item.source)).slice(0, 4);
    const related = picks.length
      ? '        <aside class="dh-related"><h2>More from the timeline</h2><ul>' +
        picks.map((o) => '<li><a href="' + esc(o.post.replace(/^posts\//, '')) + '">' + esc(o.title) + '</a> <span>' + esc(o.source || 'Wire') + '</span></li>').join('') +
        '</ul></aside>\n'
      : '';
    /* every story gets a page of its own, even the ones the wire only sent a
       teaser for: the teaser it came with, and the publisher's full report a
       tap away at the bottom. A video gets its player on the page */
    const video = item.video || ytIdOf(item.link);
    const fullText = !!(item.body && item.body.length);
    const taster = snippetFor(item);
    const fallback = item.promo
      ? ('A release from our own label, ' + PROMO.name + ' — the video plays above.')
      : ((item.source || 'The publisher') + ' ran this story — the report is below.');
    const teaser = (fullText ? item.body : [taster || fallback]).map((p) => decode(String(p || '')));
    /* a story with under 120 words of its own text is marked noindex, follow:
       teaser-only pages stay out of the index and out of the sitemap */
    const storyWordCount = teaser.join(' ').split(/\s+/).filter(Boolean).length;
    const robotsMeta = storyWordCount < 120 ? 'noindex,follow' : 'index,follow,max-image-preview:large';
    const url = 'https://youtubemedia.com/dancehall/posts/' + file;
    const title = esc(item.title || 'Story');
    const source = esc(item.source || 'Wire');
    const when = stampUtc(item.date);
    const iso = isoOf(item.date);
    const summary = fullText || taster
      ? shorten(teaser[0], 150)
      : (item.title || 'Story') + ' — ' + (item.source || 'Wire') + '.';
    /* the search description is never a stub: a short one is given the line
       that says where the story continues */
    const desc = esc(summary.length < 70
      ? shorten(summary + ' Read the full report and the rest of the dancehall timeline on Tube Media.', 155)
      : shorten(summary, 155));
    const paras = teaser.map((p) => '        <p>' + esc(p) + '</p>').join('\n');
    /* the opening line of the first few paragraphs, kept as points: a reader
       gets the story at a glance, and no word of it is anything the publisher
       did not write */
    const points = [];
    if (teaser.length >= 2) {
      for (const para of teaser.slice(0, 4)) {
        const first = String(para).split(/(?<=[.!?])\s+/)[0].trim();
        const line = first.length > 24 ? shorten(first, 150) : '';
        if (line && !points.includes(line)) points.push(line);
        if (points.length === 3) break;
      }
    }
    const pointsHtml = points.length >= 2
      ? '        <aside class="dh-points"><h2>Key points</h2><ul>' +
        points.map((p) => '<li>' + esc(p) + '</li>').join('') + '</ul></aside>\n'
      : '';
    /* the artist the story is about, when they are on the weekly chart */
    let artistHit = null;
    if (!item.promo && chartArtists.length) {
      const hay = (item.title || '') + ' ' + teaser.slice(0, 2).join(' ');
      for (const a of chartArtists) {
        if (new RegExp('(^|[^A-Za-z])' + a.re + '([^A-Za-z]|$)', 'i').test(hay)) { artistHit = a; break; }
      }
    }
    const weeks = artistHit ? Number(artistHit.weeks) || 0 : 0;
    const artistCard = artistHit
      ? '        <aside class="dh-artist"><a href="../artists/' + esc(artistHit.slug) + '.html">' +
        '<span class="dh-artist-k">On this week\'s Artist 100</span>' +
        '<strong>' + esc(artistHit.name) + '</strong>' +
        '<span class="dh-artist-m">No. ' + esc(String(artistHit.rank)) + ' this week · peak ' + esc(String(artistHit.peak)) +
        ' · ' + weeks + ' week' + (weeks === 1 ? '' : 's') + ' on the chart ↗</span>' +
        '</a></aside>\n'
      : '';
    /* a story that touches charts, payouts or deals points at the Tube Media
       page that does the numbers for it */
    const CONTEXT = [
      { re: /\b(billboard|chart|charts|streams?|album|spotify|apple music|itunes|debut|top 10|number one|no\. ?1)\b/i,
        links: [['The Artist 100 chart', '../artist-100.html'], ['Every artist on the chart', '../artists/index.html']] },
      { re: /\b(youtube|shorts|subscribers?|views?|monetis|monetiz)\b/i,
        links: [['What YouTube views pay', '../../tools/earnings-calculator.html'], ['What Shorts pay per 1,000 views', '../../guides/how-much-youtube-shorts-pay.html']] },
      { re: /\b(sponsor|sponsorship|brand deal|endorsement|contract|fee)\b/i,
        links: [['Brand deal calculator', '../../tools/sponsorship-calculator.html']] },
      { re: /\b(tiktok|instagram|reels?)\b/i,
        links: [['What TikTok Creator Rewards pays', '../../guides/tiktok-creator-rewards-payout.html']] }
    ];
    const ctxText = ((item.title || '') + ' ' + teaser.slice(0, 3).join(' ')).toLowerCase();
    const ctxHit = item.promo ? null : CONTEXT.find((c) => c.re.test(ctxText));
    const contextCard = ctxHit
      ? '        <aside class="dh-related dh-context"><h2>From Tube Media</h2><ul>' +
        ctxHit.links.map(([label, href]) => '<li><a href="' + href + '">' + label + '</a></li>').join('') +
        '</ul></aside>\n'
      : '';
    const lead = item.image ? lightUrl(item.image, 800, 450, 70) : '';
    /* the video itself: a poster that turns into the YouTube player on a tap */
    const poster = video ? 'https://i.ytimg.com/vi/' + video + '/hqdefault.jpg' : '';
    const media = video
      ? '        <figure class="dh-post-fig yt-embed" data-id="' + esc(video) + '" data-title="' + title + '">' +
        '<button class="yt-facade" type="button" aria-label="Play the video">' +
        '<img src="' + esc(lightUrl(poster, 800, 450, 72)) + '"' + srcSetFor(poster, 800, 450, 72, 480, 1280) +
        ' alt="" width="800" height="450" loading="eager" decoding="async">' +
        '<span class="yt-play" aria-hidden="true"></span></button></figure>\n'
      : (lead ? '        <figure class="dh-post-fig"><img src="' + esc(lead) + '"' + srcSetFor(item.image, 800, 450, 70, 480, 1200) + ' alt="" width="800" height="450" loading="eager" decoding="async" fetchpriority="high" referrerpolicy="no-referrer"></figure>\n' : '');
    /* a reader must never be sent into Google's redirect: while the address
       behind a wrapped link is still unknown, send them to the publisher's own
       search for the headline instead of to a page Google may block */
    let readLink = item.link;
    let viaSearch = false;
    let noLink = false;
    if (!item.promo && /news\.google\.com/i.test(item.link || '')) {
      const picked = item.site ? await fallbackFor(item.site, item.title) : null;
      if (picked) {
        readLink = picked.url;
        viaSearch = !!picked.search;
      } else {
        noLink = true;
      }
    }
    const credit = item.promo
      ? '<p class="dh-post-credit">Watch it on <a href="' + esc(item.link) + '" target="_blank" rel="noopener noreferrer">YouTube ↗</a></p>'
      : noLink
        ? '<p class="dh-post-credit">This story is from ' + source + '.</p>'
        : viaSearch
          ? '<p class="dh-post-credit">Find this story on <a href="' + esc(readLink) + '" target="_blank" rel="noopener noreferrer">' + source + ' ↗</a></p>'
          : '<p class="dh-post-credit">Read the full story at <a href="' + esc(readLink) + '" target="_blank" rel="noopener noreferrer">' + source + ' ↗</a></p>';
    const social = item.image ? lightUrl(item.image, 1200, 630, 72)
      : video ? lightUrl(poster, 1200, 630, 72)
      : 'https://youtubemedia.com/images/og/tube-media.png';
    const ld = JSON.stringify(Object.assign({
      '@context': 'https://schema.org',
      '@type': video ? 'VideoObject' : 'NewsArticle',
      headline: item.title,
      name: item.title,
      description: summary,
      datePublished: iso,
      url,
      mainEntityOfPage: url,
      articleSection: 'Dancehall',
      author: { '@type': 'Organization', name: item.source || 'Wire' },
      publisher: { '@type': 'Organization', name: 'Tube Media', url: 'https://youtubemedia.com/' },
      isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: 'https://youtubemedia.com/' }
    }, video ? {
      uploadDate: iso,
      thumbnailUrl: [poster],
      embedUrl: 'https://www.youtube.com/embed/' + video
    } : {})).replace(/</g, '\\u003c');
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(uniqueTitle(item.title))} | Tube Media Dancehall</title>
<meta name="description" content="${desc}">
<meta name="keywords" content="${esc([item.title, item.source || 'dancehall', 'dancehall news', 'dancehall today', 'reggae news', 'tube media'].filter(Boolean).join(', ').toLowerCase().slice(0, 220))}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="${video ? 'video.other' : 'article'}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="${social}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(shorten(item.title, 60))}">
<meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${social}">
<meta name="robots" content="${robotsMeta}">
<meta name="theme-color" content="#0a0a0c">
<meta name="google-adsense-account" content="ca-pub-4854876269185064">
<link rel="preconnect" href="https://www.googletagmanager.com">
<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>
<script>(function(){var go=function(){var s=document.createElement('script');s.async=true;s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4854876269185064';s.crossOrigin='anonymous';document.head.appendChild(s);};if(window.requestIdleCallback)window.requestIdleCallback(go,{timeout:2500});else setTimeout(go,1200);})();</script>
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../../apple-touch-icon.png">
<link rel="manifest" href="../../manifest.json">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tube Media">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
${lead ? '<link rel="preconnect" href="https://images.weserv.nl" crossorigin>\n' : ''}${styleHtml}
<script type="application/ld+json">${ld}</script>
</head>
<body data-page="dancehall">
<a class="skip-link" href="#main">Skip to content</a>
${headerHtml}
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="../../index.html">Home</a> <span aria-hidden="true">/</span> <a href="../index.html">Dancehall</a> <span aria-hidden="true">/</span> <span>Story</span>
      </nav>
      <span class="kicker">${source}</span>
      <h1>${title}</h1>
      <p class="article-meta">${when ? '<time datetime="' + iso + '">' + esc(when) + '</time>' : ''}</p>
    </div>
  </section>
  <section class="section">
    <div class="wrap post-layout">
      <article class="article dh-post">
${media}${pointsHtml}${paras}
        ${credit}
${artistCard}${contextCard}${related}        <p class="dh-post-back"><a href="../index.html">← Back to the dancehall timeline</a> · <a href="../archive.html">All stories</a></p>
      </article>
      <aside class="post-side" aria-label="More from Tube Media">
        <div class="side-card">
          <h2 class="side-title">Latest in dancehall</h2>
          <ol class="side-list" data-side-list>
            <li><a href="../index.html"><span class="side-thumb lk-story-ph lk-story-ph--sm" aria-hidden="true"></span><strong>The dancehall timeline</strong></a></li>
          </ol>
        </div>
        <div class="ad-slot post-side-ad">Advertisement</div>
      </aside>
    </div>
  </section>
  <section class="section post-rail-sec">
    <div class="wrap">
      <div class="rail-wrap" data-rail-wrap>
        <div class="rail-head">
          <h2>More dancehall stories</h2>
          <div class="rail-nav">
            <button class="rail-btn" type="button" data-rail-prev aria-label="Previous stories">‹</button>
            <button class="rail-btn" type="button" data-rail-next aria-label="Next stories">›</button>
          </div>
        </div>
        <div class="lk-rail" data-posts-rail>
          <a class="lk-story" href="../index.html">
            <span class="lk-story-img lk-story-ph" aria-hidden="true"></span>
            <span class="lk-story-body">
              <strong class="lk-story-title">Every dancehall story on one timeline</strong>
              <span class="lk-story-desc">Newest first, each with its own page.</span>
              <span class="lk-story-btn">View</span>
            </span>
          </a>
        </div>
      </div>
    </div>
  </section>
  <section class="section next-story-sec">
    <div class="wrap">
      <a class="next-story" data-next-story href="../index.html">
        <span class="next-kicker">Next story</span>
        <span class="next-title">The dancehall timeline</span>
        <span class="next-go">Read the next story →</span>
        <span class="next-auto">opening shortly</span>
      </a>
    </div>
  </section>
</main>
${footerHtml}
${scriptHtml}
</body>
</html>
`;
    await writeFile(new URL(file, postsDir), html, 'utf8');
    postCount += 1;
  }
  if (postCount) console.log(`[dancehall] wrote ${postCount} story pages`);

  /* one page per story: a second file with the same headline is the same story
     arriving from another feed, so the spare goes and the survivor stays */
  try {
    const names = (await readdir(postsDir)).filter((n) => /\.html$/.test(n));
    const byHead = new Map();
    for (const name of names) {
      const html = await readFile(new URL(name, postsDir), 'utf8');
      const head = (html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1];
      if (!head) continue;
      if (!byHead.has(head)) { byHead.set(head, name); continue; }
      const prev = byHead.get(head);
      const keep = written.has(name) && !written.has(prev) ? name : prev;
      const drop = keep === name ? prev : name;
      byHead.set(head, keep);
      if (!written.has(drop)) {
        try { await unlink(new URL(drop, postsDir)); } catch (err) { /* already gone */ }
      }
    }
  } catch (err) {
    console.warn('[dancehall] duplicate pages not tidied: ' + err.message);
  }

  /* a related link written into an older page must not point at a story page
     that has since gone: every page is checked against the folder and an
     entry whose file is missing comes out of the list */
  try {
    const names = (await readdir(postsDir)).filter((n) => /\.html$/.test(n));
    const here = new Set(names);
    for (const name of names) {
      const file = new URL(name, postsDir);
      const html = await readFile(file, 'utf8');
      const sides = html.match(/<aside class="dh-related"[^>]*>[\s\S]*?<\/aside>/g) || [];
      if (!sides.length) continue;
      let next = html;
      sides.forEach((side) => {
        const fixed = side.replace(/<li><a href="([^"\/#]+\.html)">[\s\S]*?<\/li>/g, (m, href) => (here.has(href) ? m : ''));
        if (fixed !== side) next = next.replace(side, () => fixed);
      });
      if (next !== html) await writeFile(file, next, 'utf8');
    }
  } catch (err) {
    console.warn('[dancehall] related links not checked: ' + err.message);
  }

  /* a story page written earlier keeps the figure of a picture that has since
     gone: the figure comes out and the share card falls back to the site's own */
  if (picsDropped) {
    try {
      const byFile = new Set();
      for (const item of lineup) {
        if (item && item.post && !item.image) byFile.add(String(item.post).replace(/^posts\//, ''));
      }
      for (const name of byFile) {
        const file = new URL(name, postsDir);
        let html;
        try { html = await readFile(file, 'utf8'); } catch (err) { continue; }
        const before = html;
        const def = 'https://youtubemedia.com/images/og/tube-media.png';
        html = html.replace(/\s*<figure class="dh-post-fig"><img[\s\S]*?<\/figure>/, '');
        html = html.replace(/(<meta property="og:image" content=")[^"]*(")/, '$1' + def + '$2');
        html = html.replace(/(<meta name="twitter:image" content=")[^"]*(")/, '$1' + def + '$2');
        if (html !== before) await writeFile(file, html, 'utf8');
      }
    } catch (err) {
      console.warn('[dancehall] pages with gone pictures not tidied: ' + err.message);
    }
  }

  /* every story page ever written stays: the timeline shows the current run,
     the archive keeps the rest, so a story link that was shared or indexed
     never falls through to a 404 */
  const plain = (s) => String(s || '').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();
  let archiveRows = [];
  try {
    const names = (await readdir(postsDir)).filter((n) => /\.html$/.test(n));
    for (const name of names) {
      const html = await readFile(new URL(name, postsDir), 'utf8');
      const head = (html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1];
      const when = (html.match(/<time datetime="([^"]+)"/) || [])[1] || '';
      const from = (html.match(/<span class="kicker">([\s\S]*?)<\/span>/) || [])[1];
      archiveRows.push({ name, title: plain(head) || name.replace(/\.html$/, ''), when, source: plain(from) });
    }
    archiveRows.sort((a, b) => String(b.when).localeCompare(String(a.when)) || a.name.localeCompare(b.name));
  } catch (err) {
    console.warn('[dancehall] archive not built: ' + err.message);
  }
  if (postCount) console.log(`[dancehall] wrote ${postCount} story pages, ${archiveRows.length} in the archive`);

  if (archiveRows.length) {
    const months = new Map();
    for (const row of archiveRows) {
      const key = /^\d{4}-\d{2}/.test(row.when) ? row.when.slice(0, 7) : 'Earlier';
      if (!months.has(key)) months.set(key, []);
      months.get(key).push(row);
    }
    const listHtml = Array.from(months.entries()).map(([month, rows]) => {
      const label = month === 'Earlier' ? 'Earlier stories'
        : new Date(month + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      return '<h2>' + esc(label) + '</h2>\n<ul class="dh-archive-list">\n' + rows.map((row) => {
        const day = /^\d{4}-\d{2}-\d{2}/.test(row.when) ? row.when.slice(8, 10) : '';
        return '  <li>' + (day ? '<span class="dh-archive-day">' + esc(day) + '</span> ' : '')
          + '<a href="posts/' + esc(row.name) + '">' + esc(row.title) + '</a>'
          + (row.source ? ' <span class="dh-archive-src">' + esc(row.source) + '</span>' : '') + '</li>';
      }).join('\n') + '\n</ul>';
    }).join('\n');
    const archiveUrl = 'https://youtubemedia.com/dancehall/archive.html';
    const archiveHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dancehall story archive — every story on Tube Media</title>
<meta name="description" content="Every dancehall and reggae story Tube Media has carried, newest first, each with a page of its own and a credit to the publisher that reported it.">
<meta name="keywords" content="dancehall archive, dancehall news archive, reggae news archive, dancehall stories, reggae stories, dancehall timeline">
<link rel="canonical" href="${archiveUrl}">
<meta property="og:type" content="website">
<meta property="og:title" content="Dancehall story archive">
<meta property="og:description" content="Every dancehall and reggae story Tube Media has carried, newest first.">
<meta property="og:url" content="${archiveUrl}">
<meta property="og:site_name" content="Tube Media">
<meta property="og:image" content="https://youtubemedia.com/images/og/tube-media.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Dancehall story archive">
<meta name="twitter:description" content="Every dancehall and reggae story Tube Media has carried, newest first.">
<meta name="twitter:image" content="https://youtubemedia.com/images/og/tube-media.png">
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
      '@type': 'CollectionPage',
      name: 'Dancehall story archive',
      url: archiveUrl,
      description: 'Every dancehall and reggae story Tube Media has carried, newest first.',
      isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: 'https://youtubemedia.com/' }
    }).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://youtubemedia.com/index.html' },
        { '@type': 'ListItem', position: 2, name: 'Dancehall', item: 'https://youtubemedia.com/dancehall/index.html' },
        { '@type': 'ListItem', position: 3, name: 'Archive', item: archiveUrl }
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
        <a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="index.html">Dancehall</a> <span aria-hidden="true">/</span> <span>Archive</span>
      </nav>
      <span class="kicker">Every story</span>
      <h1>Dancehall story archive</h1>
      <p class="article-meta">${archiveRows.length} stories · newest first</p>
    </div>
  </section>
  <section class="section">
    <div class="wrap wrap--narrow">
      <article class="article">
        <p>Every dancehall and reggae story Tube Media has carried, newest first. Each one credits the publisher that reported it and links to their full report. <a href="index.html">The live timeline</a> holds the current run of stories.</p>
${listHtml}
        <p class="dh-post-back"><a href="index.html">← Back to the dancehall timeline</a></p>
      </article>
    </div>
  </section>
</main>
${footerRoot}
${scriptRoot}
</body>
</html>
`;
    await writeFile(new URL('archive.html', new URL('../dancehall/', import.meta.url)), archiveHtml, 'utf8');
  }

  /* the story pages join the sitemap and stay there: every story keeps its
     page, so a link that was shared or indexed never lands on a dead address */
  try {
    const smPath = new URL('../sitemap.xml', import.meta.url);
    const sm = await readFile(smPath, 'utf8');
    const today = new Date().toISOString().slice(0, 10);
    let allFiles = [];
    try { allFiles = (await readdir(postsDir)).filter((n) => /\.html$/.test(n)); } catch (err) { /* none yet */ }
    /* a thin story marked noindex is not offered in the sitemap */
    const sitemapFiles = [];
    for (const f of allFiles) {
      try {
        const text = await readFile(new URL(f, postsDir), 'utf8');
        if (!/<meta name="robots" content="[^"]*noindex/i.test(text)) sitemapFiles.push(f);
      } catch (err) { /* skip an unreadable page */ }
    }
    const have = new Set(sitemapFiles);
    /* pages that are really there keep their entry; ones that are gone leave.
       The sitemap names the clean address, without the .html */
    let nextSm = sm.replace(/\n  <url>\n    <loc>https:\/\/youtubemedia\.com\/dancehall\/posts\/([^<]+)<\/loc>[\s\S]*?<\/url>/g,
      (block, name) => (have.has(name.endsWith('.html') ? name : name + '.html') ? block : ''));
    const fresh = sitemapFiles.filter((n) => nextSm.indexOf('/dancehall/posts/' + n.replace(/\.html$/, '') + '<') < 0);
    const blocks = fresh.map((file) =>
      '  <url>\n    <loc>https://youtubemedia.com/dancehall/posts/' + file.replace(/\.html$/, '') + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.5</priority>\n  </url>'
    ).join('\n');
    const anchor = nextSm.indexOf('<loc>https://youtubemedia.com/dancehall/</loc>');
    const anchorEnd = anchor > -1 ? nextSm.indexOf('</url>', anchor) : -1;
    if (anchorEnd > -1 && blocks) {
      nextSm = nextSm.slice(0, anchorEnd + 6) + '\n' + blocks + nextSm.slice(anchorEnd + 6);
    }
    if (nextSm.indexOf('/dancehall/archive<') < 0 && anchorEnd > -1) {
      const entry = '\n  <url>\n    <loc>https://youtubemedia.com/dancehall/archive</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.5</priority>\n  </url>';
      nextSm = nextSm.slice(0, anchorEnd + 6) + entry + nextSm.slice(anchorEnd + 6);
    }
    if (nextSm !== sm) {
      await writeFile(smPath, nextSm, 'utf8');
      console.log(`[dancehall] sitemap: ${sitemapFiles.length} story pages listed`);
    }
  } catch (err) {
    console.warn('[dancehall] sitemap not updated: ' + err.message);
  }

  const out = { generatedAt: new Date().toISOString(), items: lineup };
  /* the feed carries characters, not markup entities */
  for (const it of out.items) {
    if (it.title) it.title = decode(it.title);
    if (it.excerpt) it.excerpt = decode(it.excerpt);
    if (it.summary) it.summary = decode(it.summary);
    if (Array.isArray(it.body)) it.body = it.body.map((p) => decode(p));
  }
  await writeFile(new URL('../dancehall.json', import.meta.url), JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`[dancehall] wrote ${lineup.length} items to dancehall.json`);

  /* RSS feed: every item carries <source> so a reader shows the credit too */
  const rssDate = (d) => {
    const t = Date.parse(d);
    return Number.isFinite(t) ? new Date(t).toUTCString() : new Date().toUTCString();
  };
  const itemXml = (it) => {
    const href = it.post ? 'https://youtubemedia.com/dancehall/' + it.post : it.link;
    const rows = [
      '    <item>',
      '      <title>' + esc(it.title) + '</title>',
      '      <link>' + esc(href) + '</link>',
      '      <guid isPermaLink="true">' + esc(href) + '</guid>',
      '      <pubDate>' + rssDate(it.date) + '</pubDate>',
      '      <source url="' + esc(it.promo ? PROMO.channelUrl : it.link) + '">' + esc(it.source) + '</source>'
    ];
    if (it.promo) {
      rows.push('      <description>' + esc(it.title + ' — from our own label’s YouTube channel, ' + PROMO.name + '.') + '</description>');
    } else {
      const desc = (it.body && it.body.length ? shorten(it.body[0], 300) : it.excerpt) || '';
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
      const pthumb = it.thumb || '';
      /* our own video has a page too, with the player on it */
      const pHref = it.post ? esc(it.post) : link;
      const pAttrs = it.post ? '' : ' target="_blank" rel="noopener noreferrer"';
      const pCredit = it.post
        ? '<a class="dh-in" href="' + esc(it.post) + '">Watch the video →</a>'
        : '<a class="dh-in" href="' + eco[0] + '">' + esc(eco[1]) + ' →</a>';
      return '<li class="dh-item dh-promo">' +
        '<a class="dh-thumb" href="' + pHref + '"' + pAttrs + ' tabindex="-1">' +
        '<img src="' + esc(pthumb) + '" alt="' + title + '" width="480" height="270" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>' +
        '<div class="dh-body">' +
        '<p class="dh-meta"><span class="dh-tag">Promo</span><span class="dh-src">' + esc(PROMO.name) + '</span></p>' +
        '<h3><a href="' + pHref + '"' + pAttrs + '>' + title + '</a></h3>' +
        '<p class="dh-credit">' + pCredit +
        '<a class="dh-source" href="' + link + '" target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a></p>' +
        '</div></li>';
    }
    /* a card keeps a one-line snippet; the story itself is its own post */
    const localHref = it.post ? esc(it.post) : '';
    const titleHref = localHref || link;
    const titleAttrs = localHref ? '' : ' target="_blank" rel="noopener noreferrer"';
    const snippet = snippetFor(it);
    const snipHtml = snippet ? '<p class="dh-excerpt">' + esc(localHref ? shorten(snippet, SNIPPET_CHARS) : snippet) + '</p>' : '';
    /* the card stays on this site: the post holds the publisher's link at its bottom */
    const credit = localHref
      ? '<a class="dh-in" href="' + localHref + '">Read the story →</a>'
      : '<a class="dh-in" href="' + eco[0] + '">' + esc(eco[1]) + ' →</a>';
    const thumb = it.image ? lightUrl(it.image, 640, 360, 64) : '';
    const cover = coverFor(it);
    const imageHtml = thumb
      ? '<a class="dh-thumb" href="' + titleHref + '"' + titleAttrs + ' tabindex="-1" aria-hidden="true">' +
        '<img src="' + esc(thumb) + '"' + srcSetFor(it.image, 640, 360, 64, 320, 960) + ' alt="" width="640" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer"></a>'
      : '<a class="dh-thumb dh-thumb--art" href="' + titleHref + '"' + titleAttrs + ' tabindex="-1" aria-hidden="true" style="--g1:' + cover[0] + ';--g2:' + cover[1] + '">' +
        '<span class="dh-art-brand">Tube<em>Media</em></span>' +
        '<span class="dh-art-src">' + source + '</span></a>';
    const meta = '<p class="dh-meta">' +
      (when ? '<time class="dh-when" datetime="' + iso + '">' + esc(when) + '</time>' : '') +
      /* the cover already carries the publisher's name, so it is not repeated */
      (thumb ? '<span class="dh-src">' + source + '</span>' : '') + '</p>';
    return '<li class="dh-item has-thumb">' +
      imageHtml +
      '<div class="dh-body">' +
      meta +
      '<h3><a href="' + titleHref + '"' + titleAttrs + '>' + title + '</a></h3>' +
      snipHtml +
      '<p class="dh-credit">' + credit + '</p>' +
      '</div></li>';
  };

  const openMark = page.indexOf('<!-- dh:start -->');
  const closeMark = page.indexOf('<!-- dh:end -->');
  if (openMark > -1 && closeMark > openMark) {
    const list = lineup.map((it, i) => itemHtml(it, i) +
      /* one paid placement between the stories: its empty box takes no room
         and the script fills it only when an ad is really served; it sits
         inside the list so it lines up with the cards on every screen */
      (i === 4 ? '\n<li class="dh-ad"><aside class="ad-slot" aria-label="Advertisement"></aside></li>' : '')).join('\n');
    let next = page.slice(0, openMark) + '<!-- dh:start -->\n' + list + '\n' + page.slice(closeMark);
    const ld = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Dancehall timeline',
      itemListElement: lineup.slice(0, 20).map((it, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: it.post ? 'https://youtubemedia.com/dancehall/' + it.post : it.link,
        name: it.title
      }))
    }).replace(/</g, '\\u003c');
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
    /* the faces of the weekly chart, in rank order, each linking to the
       artist's page and credited to the photographer and licence under the
       row — the top eight who have a picture on Wikimedia Commons
       (scripts/fetch-artist-photos.mjs keeps dancehall/artist-photos.json,
       refreshed by the daily artist job; this page is filled on each run) */
    const faceStart = next.indexOf('<!-- dh-faces:start -->');
    const faceEnd = next.indexOf('<!-- dh-faces:end -->');
    if (faceStart > -1 && faceEnd > faceStart) {
      const faces = [];
      const credits = [];
      for (const a of chartArtists) {
        if (faces.length >= 8) break;
        const ph = artistPhotos[a.slug];
        if (!ph || !ph.thumb) continue;
        try { await stat(new URL('../dancehall/artists/' + a.slug + '.html', import.meta.url)); } catch (err) { continue; }
        faces.push('            <a class="dh-face" href="artists/' + esc(a.slug) + '.html">' +
          '<span class="dh-face-ring"><img src="' + esc(ph.thumb) + '" alt="' + esc(a.name) + '" width="96" height="96" loading="lazy" decoding="async" referrerpolicy="no-referrer">' +
          '<span class="dh-face-rk">' + esc(String(a.rank)) + '</span></span>' +
          '<span class="dh-face-nm">' + esc(a.name) + '</span></a>');
        credits.push('<a href="' + esc(ph.page) + '" target="_blank" rel="noopener noreferrer">' + esc(a.name) + '</a> — ' +
          esc(ph.author || 'Wikimedia Commons contributor') + ', ' + esc(ph.license || 'free licence'));
      }
      const block = faces.length
        ? '\n          <div class="dh-faces-row" aria-label="The faces of this week\'s Artist 100">\n' + faces.join('\n') +
          '\n          </div>\n          <p class="dh-faces-credit">Photos: Wikimedia Commons · ' + credits.join(' · ') + '</p>\n        '
        : '';
      next = next.slice(0, faceStart + '<!-- dh-faces:start -->'.length) + block + next.slice(faceEnd);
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
