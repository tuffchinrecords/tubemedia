/* Tube Media service worker.
   Keeps the pages and the CSS, JS, icons and images already visited so the site
   opens again offline, opens a page you have already seen instantly from the
   device while it refreshes behind the screen, and shows the story alerts the
   page asks it to show. Feed JSON (news, dancehall, charts) is left to the
   network so it never reads as stale. Plain fetch and Cache API only — no
   libraries, nothing else. */
const CACHE = 'tm-shell-v5';
const MAX_ENTRIES = 160;
const ASSET = /\.(?:css|js|png|jpe?g|webp|avif|svg|ico|woff2?)$/i;
/* a page kept on the device is shown at once for this long; after that the
   network answers first, so news and charts never look a day old */
const FRESH_MS = 30 * 60 * 1000;

/* the pages kept on the device at install, so the calculators and the offline
   page open with no connection even on a first visit */
const CORE = [
  '/offline.html',
  '/index.html',
  '/tools/earnings-calculator.html',
  '/tools/sponsorship-calculator.html',
  '/tools/engagement-calculator.html',
  '/tools/tax-set-aside-calculator.html',
  '/tools/brand-deal-invoice.html',
  '/tools/rate-card.html',
  '/tools/media-kit.html',
  '/tools/pitch-email.html',
  '/tools/contract-checklist.html',
  '/tools/content-calendar.html',
  '/tools/pitch-tracker.html',
  '/tools/tiktok-creator-rewards-calculator.html'
];

/* a page kept here must not look like a redirect to the browser: Pages answers
   /index.html with a 308 to /, and a navigation given a redirected response
   out of the cache is refused with ERR_FAILED. Rebuilding the response drops
   the flag while keeping the page and its headers. */
const clean = (res) => {
  if (!res || !res.redirected) return res;
  try {
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } catch (err) {
    return res;
  }
};

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map(async (u) => {
      try {
        const res = await fetch(u, { cache: 'reload' });
        if (!res.ok) return;
        const copy = clean(res.clone());
        const text = await res.text();
        await cache.put(u, copy);
        /* the stylesheet and scripts each saved page asks for, under the same
           versioned address the page uses, so it renders offline too */
        const assets = new Set();
        for (const m of text.matchAll(/(?:href|src)="([^"]+\.(?:css|js))(?:\?[^"]*)?"/g)) {
          try { assets.add(new URL(m[1], self.location.origin + u).href); } catch (err) { /* skip */ }
        }
        await Promise.all(Array.from(assets).map(async (a) => {
          try {
            const r2 = await fetch(a);
            if (r2.ok) await cache.put(a, r2);
          } catch (err) { /* the asset is optional */ }
        }));
      } catch (err) { /* offline at install: the fetch handler still caches as you go */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* a long-lived visitor would otherwise keep every hashed build it ever saw */
const trim = (cache) => cache.keys().then((keys) => {
  if (keys.length <= MAX_ENTRIES) return undefined;
  return Promise.all(keys.slice(0, keys.length - MAX_ENTRIES).map((k) => cache.delete(k)));
});

const keep = (req, res) => {
  if (!res || !res.ok || res.type !== 'basic') return;
  const copy = clean(res.clone());
  caches.open(CACHE).then((c) => c.put(req, copy).then(() => trim(c)).catch(() => {}));
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/\.json$/i.test(url.pathname)) return;
  if (url.pathname.indexOf('/api/') === 0) return;

  /* a page: the stored copy at once when it is still recent, refreshed behind
     the screen, and the network first once it has aged or when the page was
     never saved here; the offline page when the network cannot be reached */
  if (req.mode === 'navigate') {
    const cacheP = caches.open(CACHE);
    const stored = cacheP.then((cache) => cache.match(req)).then((hit) => {
      if (!hit) return null;
      const at = Date.parse(hit.headers.get('date') || '') || 0;
      if (at && Date.now() - at > FRESH_MS) return null;
      return clean(hit);
    });
    const net = cacheP.then((cache) => fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = clean(res.clone());
        cache.put(req, copy).then(() => trim(cache)).catch(() => {});
      }
      return res;
    }));
    e.waitUntil(net.then(() => undefined).catch(() => {}));
    e.respondWith((async () => {
      const hit = await stored;
      if (hit) return hit;
      try {
        const res = await net;
        if (res) return res;
      } catch (err) { /* offline: fall through to what is stored */ }
      const saved = (await caches.match(req)) || (await caches.match('/offline.html')) || (await caches.match('/'));
      return saved ? clean(saved) : new Response('<!doctype html><meta charset="utf-8"><title>Offline</title><p>Tube Media is offline right now. Reconnect and reload.</p>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
    })());
    return;
  }

  /* styles, scripts, icons, images: the stored copy at once, refreshed behind it */
  if (ASSET.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req).then((res) => { keep(req, res); return res; }).catch(() => hit);
        return hit || net;
      })
    );
  }
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
    for (const w of wins) {
      if (new URL(w.url).origin !== self.location.origin) continue;
      const focused = w.focus();
      if (w.navigate) return focused.then((c) => (c && c.navigate ? c.navigate(target).catch(() => c) : c));
      return focused;
    }
    return self.clients.openWindow(target);
  }));
});

/* real push from the site's own sender: with a payload it reads {title, body,
   url}; a push without one asks the site what the newest story is */
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = {}; }
  const show = (d) => self.registration.showNotification((d && d.title) || 'Tube Media', {
    body: (d && d.body) || 'A new story is on Tube Media.',
    icon: '/favicon.png',
    badge: '/favicon.png',
    tag: 'tm-story',
    data: { url: (d && d.url) || '/' }
  });
  if (data && (data.title || data.body)) { e.waitUntil(show(data)); return; }
  e.waitUntil(
    fetch('/api/push?latest=1', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => show(d))
      .catch(() => show({}))
  );
});
