/* The web search behind /api/websearch. No key and no dependency: the query goes to
   DuckDuckGo's plain HTML pages and, when those do not answer (a datacenter
   address is sometimes refused), to DuckDuckGo's instant answers and
   Wikipedia's search API, so a question about a person, place or thing still
   gets pages to read. The browser never talks to another site. */

/* a plain browser user agent: the search pages answer a bot-styled one with a
   stripped layout (and Bing with a dictionary card for the first word) */
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

const decode = (s) => String(s || '')
  .replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const textOf = (s) => decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./i, ''); } catch (err) { return ''; }
};

/* DuckDuckGo sometimes links straight to the page and sometimes through its
   own /l/?uddg= redirect; both are turned into the real address */
const targetOf = (href) => {
  let h = decode(String(href || '').trim());
  if (!h) return '';
  if (h.startsWith('//')) h = 'https:' + h;
  try {
    const u = new URL(h, 'https://duckduckgo.com');
    const uddg = u.searchParams.get('uddg');
    if (uddg) return uddg;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    if ((/(^|\.)duckduckgo\.com$/i.test(u.hostname) && /\/y\.js$/i.test(u.pathname))) return '';
    return u.href;
  } catch (err) {
    return '';
  }
};

const get = async (url, ms, accept) => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: accept || 'text/html', 'accept-language': 'en-us,en;q=0.8' },
      signal: ctl.signal
    });
    if (!res.ok) return { status: res.status, body: '' };
    return { status: res.status, body: await res.text() };
  } catch (err) {
    return { status: 0, body: '' };
  } finally {
    clearTimeout(timer);
  }
};

const tidy = (rows, max) => {
  const out = [];
  const seen = new Set();
  for (const row of rows) {
    if (out.length >= max) break;
    if (!row || !row.url || !row.title || seen.has(row.url)) continue;
    seen.add(row.url);
    out.push({
      title: String(row.title).slice(0, 160),
      url: row.url,
      host: hostOf(row.url),
      snippet: String(row.snippet || '').slice(0, 300)
    });
  }
  return out;
};

/* DuckDuckGo Lite: <a class="result-link"> then <td class="result-snippet"> */
const parseLite = (html, max) => {
  const parts = /<a\b([^>]*class=["'][^"']*\bresult-link\b[^>]*)>([\s\S]*?)<\/a>|<td\b[^>]*class=["'][^"']*\bresult-snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi;
  const rows = [];
  let m;
  while ((m = parts.exec(html))) {
    if (m[1] !== undefined) {
      const href = (m[1].match(/href=["']([^"']+)["']/i) || [])[1] || '';
      rows.push({ title: textOf(m[2]), url: targetOf(href), snippet: '' });
    } else if (rows.length) {
      const row = rows[rows.length - 1];
      if (!row.snippet) row.snippet = textOf(m[3]);
    }
  }
  return tidy(rows, max);
};

/* DuckDuckGo's fuller HTML page: <a class="result__a"> and <span class="result__snippet"> */
const parseHtml = (html, max) => {
  const parts = /<a\b([^>]*class=["'][^"']*\bresult__a\b[^>]*)>([\s\S]*?)<\/a>|<[a-z]+\b[^>]*class=["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/[a-z]+>/gi;
  const rows = [];
  let m;
  while ((m = parts.exec(html))) {
    if (m[1] !== undefined) {
      const href = (m[1].match(/href=["']([^"']+)["']/i) || [])[1] || '';
      rows.push({ title: textOf(m[2]), url: targetOf(href), snippet: '' });
    } else if (rows.length) {
      const row = rows[rows.length - 1];
      if (!row.snippet) row.snippet = textOf(m[3]);
    }
  }
  return tidy(rows, max);
};

/* DuckDuckGo's instant answer: a summary and related pages, when one exists */
const parseInstant = (data, max) => {
  const rows = [];
  if (!data) return rows;
  if (data.AbstractText && data.AbstractURL) {
    rows.push({ title: data.Heading || hostOf(data.AbstractURL) || 'Summary', url: data.AbstractURL, snippet: data.AbstractText });
  }
  const topics = Array.isArray(data.RelatedTopics) ? data.RelatedTopics : [];
  for (const t of topics) {
    if (t && t.FirstURL && t.Text) rows.push({ title: String(t.Text).split(' - ')[0], url: t.FirstURL, snippet: t.Text });
    if (t && Array.isArray(t.Topics)) {
      for (const s of t.Topics) if (s && s.FirstURL && s.Text) rows.push({ title: String(s.Text).split(' - ')[0], url: s.FirstURL, snippet: s.Text });
    }
  }
  if (Array.isArray(data.Results)) {
    for (const r of data.Results) if (r && r.FirstURL && r.Text) rows.push({ title: r.Text, url: r.FirstURL, snippet: r.Text });
  }
  return tidy(rows, max);
};

/* Wikipedia's own search: an encyclopedia article for most names and things */
const parseWiki = (data, max) => {
  const hits = (data && data.query && Array.isArray(data.query.search)) ? data.query.search : [];
  return tidy(hits.map((h) => ({
    title: h.title,
    url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(h.title || '').replace(/ /g, '_')),
    snippet: textOf(h.snippet)
  })), max);
};

/* Bing's results page: <li class="b_algo">…<h2><a href="…">Title</a></h2>…<p>snippet</p> */
const bingTarget = (href) => {
  const h = decode(String(href || '').trim());
  try {
    const u = new URL(h, 'https://www.bing.com');
    if (!/(^|\.)bing\.com$/i.test(u.hostname)) return u.href;
    const enc = u.searchParams.get('u') || '';
    if (!enc.startsWith('a1')) return '';
    const b = enc.slice(2).replace(/-/g, '+').replace(/_/g, '/');
    const pad = '='.repeat((4 - (b.length % 4)) % 4);
    const raw = atob(b + pad);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch (err) {
    return '';
  }
};

const parseBing = (html, max) => {
  const rows = [];
  const blocks = String(html || '').split(/<li\b[^>]*class=["'][^"']*\bb_algo\b[^"']*["'][^>]*>/i).slice(1);
  for (const block of blocks) {
    const a = block.match(/<h2\b[^>]*>[\s\S]*?<a\b([^>]*)>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const href = (a[1].match(/href=["']([^"']+)["']/i) || [])[1] || '';
    const url = bingTarget(href);
    if (!url) continue;
    const para = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    rows.push({ title: textOf(a[2]), url: url, snippet: para ? textOf(para[1]) : '' });
  }
  return tidy(rows, max);
};

export async function webSearch(q, limit, diag) {
  const term = String(q || '').trim().slice(0, 200);
  const max = Math.max(1, Number(limit) || 10);
  const log = Array.isArray(diag) ? diag : null;
  if (!term) return [];
  const enc = encodeURIComponent(term);

  /* Lite first: usually the quickest and richest. If it is refused, the other
     two are asked at the same time rather than one after another. */
  const lite = await get('https://lite.duckduckgo.com/lite/?q=' + enc, 5000);
  const liteRows = lite.body ? parseLite(lite.body, max) : [];
  if (log) log.push('lite:' + (lite.status || 'err') + '/' + liteRows.length);
  if (liteRows.length) return liteRows;

  const [html, bing, instant, wiki] = await Promise.all([
    get('https://html.duckduckgo.com/html/?q=' + enc, 4500),
    get('https://www.bing.com/search?q=' + enc + '&setlang=en-us&cc=us', 4500),
    get('https://api.duckduckgo.com/?q=' + enc + '&format=json&no_html=1&skip_disambig=1', 4000, 'application/json'),
    get('https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + enc + '&srlimit=8&format=json&origin=*', 4000, 'application/json')
  ]);

  const fromHtml = html.body ? parseHtml(html.body, max) : [];
  if (log) log.push('html:' + (html.status || 'err') + '/' + fromHtml.length);
  if (fromHtml.length) return fromHtml;

  const fromBing = bing.body ? parseBing(bing.body, max) : [];
  if (log) log.push('bing:' + (bing.status || 'err') + '/' + fromBing.length);
  if (fromBing.length) return fromBing;

  let fromInstant = [];
  try { fromInstant = parseInstant(instant.body ? JSON.parse(instant.body) : null, max); } catch (err) { fromInstant = []; }
  if (log) log.push('instant:' + (instant.status || 'err') + '/' + fromInstant.length);
  if (fromInstant.length) return fromInstant;

  let fromWiki = [];
  try { fromWiki = parseWiki(wiki.body ? JSON.parse(wiki.body) : null, max); } catch (err) { fromWiki = []; }
  if (log) log.push('wiki:' + (wiki.status || 'err') + '/' + fromWiki.length);
  return fromWiki;
}
