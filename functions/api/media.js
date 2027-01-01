/* Cloudflare Pages Function: /api/media
   Two jobs for the media downloader, both same-origin so the browser can save the file:
   - GET /api/media?probe=<page link>  → JSON list of the video files that page plays
     (og:video, <video src>, <source src>, JSON-LD VideoObject contentUrl, .mp4/.webm links).
   - GET /api/media?url=<file link>&name=<file name> → the media file itself, streamed
     straight to the browser as an attachment (video, audio, image, PDF, ebook, zip).
   It does not, and cannot, pull a video out of YouTube, TikTok or Instagram: those
   platforms do not publish their video file to other sites, and this route says so. */
const MAX_BYTES = 300 * 1024 * 1024;
const UA = 'TubeMediaDownloader/1.0 (+https://youtubemedia.com/tools/media-downloader.html)';

const json = (body, status) => new Response(JSON.stringify(body), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

const BLOCKED = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|tiktok\.com|instagram\.com|facebook\.com|fb\.watch)$/i;

function allowed(u, selfHost) {
  if (!u || u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) return false;
  if (selfHost && h === selfHost) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const p = h.split('.').map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127)) return false;
  }
  if (h.indexOf(':') > -1) return false;
  if (u.port && u.port !== '443') return false;
  return true;
}

async function safeFetch(start, ms, selfHost) {
  let current = start;
  for (let hop = 0; hop < 4; hop += 1) {
    let u;
    try { u = new URL(current); } catch (e) { return null; }
    if (!allowed(u, selfHost)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms || 12000);
    let r;
    try {
      r = await fetch(u.toString(), {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'user-agent': UA, accept: '*/*' }
      });
    } catch (e) {
      clearTimeout(timer);
      return null;
    }
    if (r.status >= 300 && r.status < 400) {
      clearTimeout(timer);
      const loc = r.headers.get('location');
      if (!loc) return null;
      try { current = new URL(loc, u).toString(); } catch (e) { return null; }
      continue;
    }
    return { res: r, url: u.toString(), timer: timer };
  }
  return null;
}

const cleanName = (s) => String(s || '')
  .replace(/[\u0000-\u001f]/g, '')
  .replace(/[^\w.\- ]+/g, '-')
  .replace(/\s+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 80);

const decode = (s) => String(s || '')
  .replace(/\\u0026/gi, '&')
  .replace(/\\u003d/gi, '=')
  .replace(/\\\//g, '/')
  .replace(/&amp;/g, '&')
  .replace(/&#38;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&#x27;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>');

const attr = (tag, names) => {
  for (const n of names) {
    const m = tag.match(new RegExp('\\b' + n + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
    if (m) return m[1] || m[2] || m[3] || '';
  }
  return '';
};

function findVideos(html, pageUrl, selfHost) {
  const out = [];
  const seen = new Set();
  let pageTitle = '';
  const tmatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (tmatch) pageTitle = decode(tmatch[1]).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

  const add = (raw, label, type) => {
    if (out.length >= 8) return;
    let s = decode(raw).trim().replace(/^['"]|['"]$/g, '');
    if (!s || /^(blob:|data:|javascript:)/i.test(s)) return;
    if (s.indexOf('//') === 0) s = 'https:' + s;
    let u;
    try { u = new URL(s, pageUrl); } catch (e) { return; }
    if (!allowed(u, selfHost)) return;
    if (/\.(m3u8|mpd|ism)(\?|$)/i.test(u.pathname)) return;
    const href = u.toString();
    if (seen.has(href)) return;
    seen.add(href);
    const t = String(type || '').split(';')[0].trim().slice(0, 60);
    const l = String(label || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    out.push({ url: href, label: l || pageTitle || 'Video on this page', type: t });
  };

  /* 1. og:video and twitter:player:stream */
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  metas.forEach((tag) => {
    const key = (attr(tag, ['property', 'name', 'itemprop']) || '').toLowerCase();
    const val = attr(tag, ['content']);
    if (!val) return;
    if (key === 'og:video' || key === 'og:video:url' || key === 'og:video:secure_url' ||
      key === 'twitter:player:stream') {
      add(val, pageTitle);
    }
  });

  /* 2. <video src> and <source src> inside a <video> */
  const vids = html.match(/<video\b[\s\S]*?<\/video>/gi) || [];
  vids.forEach((block) => {
    const srcs = block.match(/<(?:video|source)\b[^>]*>/gi) || [];
    srcs.forEach((tag) => {
      const src = attr(tag, ['src', 'data-src']);
      const type = attr(tag, ['type']);
      if (src) add(src, pageTitle, type);
    });
  });

  /* 3. JSON-LD VideoObject contentUrl */
  const lds = html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  lds.forEach((block) => {
    const body = block.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    let data;
    try { data = JSON.parse(body); } catch (e) { return; }
    const walk = (node, depth) => {
      if (!node || depth > 6) return;
      if (Array.isArray(node)) { node.forEach((n) => walk(n, depth + 1)); return; }
      if (typeof node !== 'object') return;
      const at = String(node['@type'] || '');
      if (node.contentUrl && (/video/i.test(at) || /video/i.test(String(node.encodingFormat || '')))) {
        add(node.contentUrl, node.name || pageTitle || 'Video on this page', node.encodingFormat);
      }
      Object.keys(node).forEach((k) => {
        if (k === 'contentUrl') return;
        if (k === 'author' || k === 'publisher' || k === 'logo') return;
        walk(node[k], depth + 1);
      });
    };
    walk(data, 0);
  });

  /* 4. plain video file links written in the page */
  const plain = html.match(/https?(?::|%3A)(?:\\?\/){2}[^\s"'<>\\]+?\.(?:mp4|m4v|webm|mov|ogv|mkv|avi)(?:\?[^\s"'<>\\]*)?/gi) || [];
  plain.forEach((raw) => add(raw.replace(/&amp;/g, '&'), pageTitle || 'Video linked on this page'));

  return out;
}

/* One address may pull 40 files an hour and probe 120 pages an hour: the route
   streams other people's bandwidth through this domain, so a loop of calls
   should not become free hosting. Counted per IP in Cloudflare's cache, like
   the web search route. */
const limited = async (request, kind, max, windowSec) => {
  const cache = (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
  if (!cache) return false;
  const ip = request.headers.get('cf-connecting-ip') || '';
  if (!ip) return false;
  const key = new Request('https://tubemedia.cache/media-limit?kind=' + kind + '&ip=' + encodeURIComponent(ip), { method: 'GET' });
  const now = Date.now();
  let n = 0;
  let reset = now + windowSec * 1000;
  try {
    const hit = await cache.match(key);
    if (hit) {
      const parts = String(await hit.text()).split(':');
      if (Number.isFinite(Number(parts[0]))) n = Number(parts[0]);
      if (Number.isFinite(Number(parts[1]))) reset = Number(parts[1]);
    }
  } catch (err) { /* count from one */ }
  if (now >= reset) { n = 0; reset = now + windowSec * 1000; }
  if (n >= max) return true;
  try {
    await cache.put(key, new Response((n + 1) + ':' + reset, {
      headers: { 'content-type': 'text/plain', 'cache-control': 'public, max-age=' + windowSec }
    }));
  } catch (err) { /* the fetch still runs */ }
  return false;
};

export async function onRequestGet(context) {
  const selfHost = (() => {
    try { return new URL(context.request.url).hostname.toLowerCase(); } catch (e) { return ''; }
  })();
  const url = new URL(context.request.url);

  /* probe: which video files does this page publish? */
  const probe = url.searchParams.get('probe');
  if (await limited(context.request, probe ? 'probe' : 'file', probe ? 120 : 40, 3600)) {
    return json({ error: probe
      ? 'That is a lot of pages checked in an hour — try again in a little while.'
      : 'That is a lot of files downloaded in an hour — try again in a little while.' }, 429);
  }
  if (probe) {
    let pu;
    try { pu = new URL(probe); } catch (e) { return json({ error: 'Send a page link.' }, 400); }
    if (BLOCKED.test(pu.hostname.toLowerCase())) {
      return json({ videos: [], note: 'This platform does not publish its video file to other sites.' });
    }
    if (!allowed(pu, selfHost)) return json({ error: 'That link cannot be read.' }, 400);
    const f = await safeFetch(pu.toString(), 9000, selfHost);
    if (!f) return json({ videos: [], error: 'The page did not answer.' }, 502);
    try { clearTimeout(f.timer); } catch (e) { /* ignore */ }
    if (!f.res.ok) return json({ videos: [], error: 'The page answered HTTP ' + f.res.status + '.' }, 502);
    const ct = String(f.res.headers.get('content-type') || '');
    if (!/html|xml/i.test(ct)) {
      const t = ct.split(';')[0].trim().toLowerCase();
      if (/^(video|audio)\//.test(t)) {
        return json({ page: f.url, videos: [{ url: f.url, label: 'The file itself', type: t }] });
      }
      return json({ videos: [] });
    }
    const html = (await f.res.text()).slice(0, 500000);
    return json({ page: f.url, videos: findVideos(html, f.url, selfHost) });
  }

  /* download: stream the media file as an attachment */
  const target = url.searchParams.get('url') || '';
  let tu;
  try { tu = new URL(target); } catch (e) { return json({ error: 'Send the file link, for example /api/media?url=https://…/video.mp4&name=video.mp4' }, 400); }
  if (BLOCKED.test(tu.hostname.toLowerCase())) {
    return json({ error: 'This platform does not publish its video file to other sites, so there is nothing to download from it here.' }, 422);
  }
  if (!allowed(tu, selfHost)) return json({ error: 'That link cannot be fetched.' }, 400);
  const f = await safeFetch(tu.toString(), 300000, selfHost);
  if (!f) return json({ error: 'That file did not answer.' }, 502);
  const r = f.res;
  if (!r.ok) {
    try { clearTimeout(f.timer); } catch (e) { /* ignore */ }
    return json({ error: 'The file answered HTTP ' + r.status + '.' }, 502);
  }
  const ct = String(r.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  const okType = /^(video|audio|image)\//.test(ct) || ct === 'application/pdf' || ct === 'application/epub+zip' ||
    ct === 'application/zip' || ct === 'application/octet-stream' || ct === 'application/mp4' ||
    ct === 'application/x-matroska' || ct === 'binary/octet-stream' || ct === 'application/ogg';
  if (!okType) {
    try { clearTimeout(f.timer); } catch (e) { /* ignore */ }
    return json({ error: 'That link is a web page, not a media file. Paste the link to the file itself, or a page that plays its own video.' }, 415);
  }
  const len = Number(r.headers.get('content-length') || 0);
  if (len > MAX_BYTES) {
    try { clearTimeout(f.timer); } catch (e) { /* ignore */ }
    return json({ error: 'That file is too large to pass through here.' }, 413);
  }
  const ext = (() => {
    const e = (tu.pathname.match(/\.([a-z0-9]{2,5})$/i) || [])[1] || '';
    return e ? '.' + e.toLowerCase() : '';
  })();
  let name = cleanName(url.searchParams.get('name'));
  if (!name) name = cleanName(tu.pathname.split('/').pop()) || 'tube-media-file';
  if (ext && name.toLowerCase().indexOf(ext) === -1) name += ext;
  const enc = r.headers.get('content-encoding');
  const headers = {
    'content-type': ct,
    'content-disposition': 'attachment; filename="' + name + '"',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer'
  };
  if (len && !enc) headers['content-length'] = String(len);
  return new Response(r.body, { status: 200, headers: headers });
}
