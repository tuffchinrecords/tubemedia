/* The web search behind /api/ask: DuckDuckGo's plain HTML results page, read
   on the server so the browser never talks to another site. No key, no
   dependency; when DuckDuckGo answers nothing the caller says so plainly. */

const UA = 'Mozilla/5.0 (compatible; TubeMediaAsk/1.0; +https://youtubemedia.com/ask.html)';

const decode = (s) => String(s || '')
  .replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const textOf = (s) => decode(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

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

export async function webSearch(q, limit) {
  const term = String(q || '').trim().slice(0, 200);
  const max = Math.max(1, Number(limit) || 10);
  if (!term) return [];
  let html = '';
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(term), {
      headers: { 'user-agent': UA, accept: 'text/html', 'accept-language': 'en-us,en;q=0.8' },
      signal: ctl.signal
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    html = await res.text();
  } catch (err) {
    return [];
  }

  /* titles and snippets are read in the order they appear, so a snippet is
     always attached to the result it belongs to */
  const parts = /<a\b([^>]*class=["'][^"']*\bresult-link\b[^>]*)>([\s\S]*?)<\/a>|<td\b[^>]*class=["'][^"']*\bresult-snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi;
  const found = [];
  let m;
  while ((m = parts.exec(html))) {
    if (m[1] !== undefined) {
      const href = (m[1].match(/href=["']([^"']+)["']/i) || [])[1] || '';
      const url = targetOf(href);
      const title = textOf(m[2]);
      found.push({ title: title, url: url, snippet: '' });
    } else if (found.length) {
      const row = found[found.length - 1];
      if (!row.snippet) row.snippet = textOf(m[3]).slice(0, 300);
    }
  }

  const out = [];
  const seen = new Set();
  for (const row of found) {
    if (out.length >= max) break;
    if (!row.url || !row.title || seen.has(row.url)) continue;
    seen.add(row.url);
    let host = '';
    try { host = new URL(row.url).hostname.replace(/^www\./i, ''); } catch (err) { host = ''; }
    out.push({ title: row.title.slice(0, 160), url: row.url, host: host, snippet: row.snippet });
  }
  return out;
}
