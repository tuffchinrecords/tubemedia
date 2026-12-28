/* Tube Media service worker.
   Keeps the pages and the CSS, JS, icons and images already visited so the site
   opens again offline, and shows the story alerts the page asks it to show.
   Feed JSON (news, dancehall, charts) is left to the network so it never reads
   as stale. Plain fetch and Cache API only — no libraries, nothing else. */
const CACHE = 'tm-shell-v1';
const MAX_ENTRIES = 160;
const ASSET = /\.(?:css|js|png|jpe?g|webp|avif|svg|ico|woff2?)$/i;

self.addEventListener('install', () => { self.skipWaiting(); });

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
  const copy = res.clone();
  caches.open(CACHE).then((c) => c.put(req, copy).then(() => trim(c)).catch(() => {}));
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/\.json$/i.test(url.pathname)) return;
  if (url.pathname.indexOf('/api/') === 0) return;

  /* a page: the network first, the stored copy only when it is unreachable */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { keep(req, res); return res; })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('/')))
    );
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
