/* Generated from js/app.js by scripts/split-bundles.mjs — edit js/app.js, not this file. */
/* Tube Media — interactivity. No deps, no trackers, no storage. */
(() => {
  'use strict';

  /* ---------------------------------------------------------
     YouTube channel embed — the only line you need to edit.
     Paste a channel ID (UC...) or a single video ID (11 chars).
     Leave empty and an instruction card shows instead.
     --------------------------------------------------------- */
  const YT_EMBED = 'UCWKPa5305u5R4SwO9fX9Oxg'; // TuffChin — @TuffChinofficial

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------------- helpers ---------------- */
  const toNum = (el, fb = 0) => {
    if (!el) return fb;
    const raw = String(el.value ?? '').replace(/[^0-9.\-]/g, '');
    if (!raw || raw === '.' || raw === '-') return fb;
    const v = parseFloat(raw);
    return Number.isFinite(v) && v >= 0 ? v : fb;
  };
  const money = (n) => !Number.isFinite(n) || n <= 0 ? '$0' : n >= 100 ? '$' + Math.round(n).toLocaleString('en-US') : '$' + n.toFixed(2);
  const moneyRange = (lo, hi) => Number.isFinite(hi) && hi > 0 ? money(lo) + ' – ' + money(hi) : '$0';
  const rate = (n) => '$' + (n < 10 ? n.toFixed(2) : n.toFixed(1));
  const rateRange = (lo, hi) => rate(lo) + ' – ' + rate(hi);
  const compact = (n) => {
    if (!Number.isFinite(n) || n <= 0) return '0';
    if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return Math.round(n / 1e3).toLocaleString('en-US') + 'K';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(Math.round(n));
  };
  const pct = (n) => !Number.isFinite(n) || n <= 0 ? '0%' : n.toFixed(2).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') + '%';
  const timeAgo = (iso) => {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    if (s < 86400 * 14) return Math.round(s / 86400) + 'd ago';
    return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  /* ---------------- 2026 rate model ---------------- */
  const REGION_AD = { tier1: 1, eu: 0.85, gulf: 0.8, ee: 0.6, latam: 0.55, asia: 0.55, africa: 0.4, india: 0.35 };
  const REGION_TT = { tier1: 1, eu: 0.9, gulf: 0.7, ee: 0.6, latam: 0.7, asia: 0.7, africa: 0.5, india: 0.4 };
  const REGION_BRAND = REGION_AD;

  const YT_LONG_RPM = {
    entertainment: [0.6, 2.0], gaming: [1.0, 3.0], tech: [3.0, 7.0], education: [2.5, 6.0],
    finance: [4.0, 12.0], beauty: [1.5, 4.0], music: [0.4, 1.2], fitness: [2.0, 5.5],
    food: [1.5, 4.0], travel: [1.5, 4.5], kids: [1.0, 3.0], auto: [3.0, 8.0]
  };
  const YT_SHORTS_BASE = [0.03, 0.10];
  const YT_SHORTS_MULT = {
    entertainment: 0.7, gaming: 0.9, tech: 1.6, education: 1.3, finance: 2.0, beauty: 0.9,
    music: 0.6, fitness: 1.2, food: 1.0, travel: 0.9, kids: 0.7, auto: 1.5
  };
  const TT_BASE = [0.30, 0.80];
  const TT_MULT = {
    entertainment: 0.9, gaming: 0.9, tech: 1.3, education: 1.2, finance: 1.6, beauty: 1.2,
    music: 0.8, fitness: 1.1, food: 1.0, travel: 1.0, kids: 0.7, auto: 1.2
  };
  const BRAND_MULT = {
    entertainment: 0.8, gaming: 1.0, tech: 1.4, education: 1.1, finance: 1.6, beauty: 1.4,
    music: 0.8, fitness: 1.2, food: 1.1, travel: 1.2, kids: 0.9, auto: 1.2
  };
  const DEALS = {
    'youtube:dedicated':   { basis: 'views',     range: [20, 50] },
    'youtube:integration': { basis: 'views',     range: [15, 35] },
    'youtube:shorts':      { basis: 'views',     range: [2, 8] },
    'tiktok:video':        { basis: 'views',     range: [3, 10] },
    'tiktok:live':         { basis: 'views',     range: [0.5, 2] },
    'instagram:post':      { basis: 'followers', range: [5, 15] },
    'instagram:reel':      { basis: 'views',     range: [6, 15] },
    'instagram:story':     { basis: 'followers', range: [2, 6] }
  };
  const DEFAULT_FORMAT = { youtube: 'dedicated', tiktok: 'video', instagram: 'post' };
  const FORMAT_LABEL = {
    'youtube:dedicated': 'dedicated YouTube video', 'youtube:integration': 'YouTube integration',
    'youtube:shorts': 'YouTube Short', 'tiktok:video': 'TikTok video', 'tiktok:live': 'TikTok LIVE',
    'instagram:post': 'Instagram post', 'instagram:reel': 'Instagram Reel', 'instagram:story': 'Instagram Story'
  };

  const ytLongRpm = (niche, region) => {
    const [lo, hi] = YT_LONG_RPM[niche] || YT_LONG_RPM.entertainment;
    const m = REGION_AD[region] ?? 1;
    return [lo * m, hi * m];
  };
  const ytShortsRpm = (niche, region) => {
    const m = (YT_SHORTS_MULT[niche] ?? 1) * (REGION_AD[region] ?? 1);
    return [YT_SHORTS_BASE[0] * m, YT_SHORTS_BASE[1] * m];
  };
  const ttRpm = (niche, region) => {
    const m = (TT_MULT[niche] ?? 1) * (REGION_TT[region] ?? 1);
    return [TT_BASE[0] * m, TT_BASE[1] * m];
  };

  const BENCHMARKS = {
    youtube: [{ lo: 4, hi: 10 }, { lo: 3, hi: 8 }, { lo: 2, hi: 5 }, { lo: 1, hi: 3 }],
    tiktok: [{ lo: 9, hi: 15 }, { lo: 6, hi: 10 }, { lo: 4, hi: 8 }, { lo: 2, hi: 5 }],
    instagram: [{ lo: 4, hi: 8 }, { lo: 2.5, hi: 5 }, { lo: 1.5, hi: 3 }, { lo: 1, hi: 2 }]
  };
  const benchFor = (platform, followers) => {
    const t = BENCHMARKS[platform] || BENCHMARKS.instagram;
    return followers < 1e4 ? t[0] : followers < 1e5 ? t[1] : followers < 1e6 ? t[2] : t[3];
  };
  const tierFor = (f) => f < 1e3 ? ['Nano', 'under 1K'] : f < 1e4 ? ['Nano', '1K–10K'] : f < 1e5 ? ['Micro', '10K–100K'] : f < 1e6 ? ['Mid', '100K–1M'] : f < 5e6 ? ['Macro', '1M–5M'] : ['Mega', '5M+'];

  /* ---------------- nav + year ---------------- */
  const navToggle = $('.nav-toggle');
  const siteNav = $('#site-nav');
  if (navToggle && siteNav) {
    navToggle.addEventListener('click', () => {
      const open = navToggle.getAttribute('aria-expanded') === 'true';
      navToggle.setAttribute('aria-expanded', String(!open));
      siteNav.classList.toggle('is-open', !open);
    });
    $$('a', siteNav).forEach((a) => a.addEventListener('click', () => {
      navToggle.setAttribute('aria-expanded', 'false');
      siteNav.classList.remove('is-open');
    }));
  }
  $$('[data-year]').forEach((el) => { el.textContent = String(new Date().getFullYear()); });

  /* ---------------- platform tabs ---------------- */
  const syncDependent = (select, platform) => {
    if (!select || !select.options.length) return;
    const options = Array.from(select.options);
    if (!options.some((o) => o.dataset.platforms)) return;
    options.forEach((o) => {
      const ok = (o.dataset.platforms || '').split(/\s+/).includes(platform);
      o.disabled = !ok;
      o.style.display = ok ? '' : 'none';
    });
    const cur = select.options[select.selectedIndex];
    if (!cur || cur.disabled) {
      const first = options.find((o) => !o.disabled);
      if (first) select.value = first.value;
    }
  };
  const wireTabs = (form, onChange) => {
    if (!form) return;
    const hidden = $('#platform', form);
    const apply = (platform) => {
      $$('[data-platform-option]', form).forEach((b) => {
        const on = b.dataset.platformOption === platform;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      if (hidden) hidden.value = platform;
      $$('[data-show-for]', form).forEach((el) => {
        el.hidden = !el.dataset.showFor.split(/\s+/).includes(platform);
      });
      $$('select[data-dependent-select]', form).forEach((s) => syncDependent(s, platform));
      if (onChange) onChange();
    };
    $$('[data-platform-option]', form).forEach((b) => b.addEventListener('click', () => apply(b.dataset.platformOption)));
    apply(hidden && hidden.value ? hidden.value : 'youtube');
  };

  /* Shareable results: keep a tool's inputs in the address bar, so an estimate
     can be sent to someone as a link and the same numbers load for them. */
  const wireShare = (form) => {
    if (!form) return;
    const fields = $$('input[id], select[id], textarea[id]', form).filter((el) => el.type !== 'submit' && el.type !== 'button');
    const defaults = fields.map((el) => el.value);
    const params = new URLSearchParams(location.search);
    fields.forEach((el) => {
      if (!params.has(el.id)) return;
      const v = params.get(el.id);
      if (v == null) return;
      if (el.tagName === 'SELECT') {
        if (Array.from(el.options).some((o) => o.value === v)) el.value = v;
      } else {
        el.value = v;
      }
    });
    const sync = () => {
      const q = new URLSearchParams();
      fields.forEach((el, i) => {
        if (el.value !== '' && el.value !== defaults[i]) q.set(el.id, el.value);
      });
      const qs = q.toString();
      try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) { /* ignore */ }
    };
    form.addEventListener('input', sync);
    form.addEventListener('change', sync);
    form.addEventListener('click', () => { setTimeout(sync, 0); });
    sync();
    setTimeout(sync, 0);
  };




  /* ---------------- news wire (creator + AI) ---------------- */
  const FALLBACK_NEWS = [
    { title: 'YouTube tweaks how Shorts payouts are pooled for smaller channels', link: 'https://www.tubefilter.com/', source: 'Tubefilter', category: 'youtube', date: '2026-11-18T09:00:00Z', excerpt: 'A look at the changes creators are reporting in monthly payout statements.' },
    { title: 'TikTok expands its Creator Rewards program to more markets', link: 'https://www.socialmediatoday.com/', source: 'Social Media Today', category: 'tiktok', date: '2026-11-17T15:30:00Z', excerpt: 'Eligibility rules, rate ranges and what the expansion means for small creators.' },
    { title: 'Instagram is testing new branded content tools for Reels', link: 'https://techcrunch.com/', source: 'TechCrunch', category: 'instagram', date: '2026-11-16T11:15:00Z', excerpt: 'Brands get clearer labels and creators get new payout options.' }
  ];
  const FALLBACK_AI = [
    { title: 'AI video tools are changing how creators test thumbnails and titles', link: 'https://techcrunch.com/category/artificial-intelligence/', source: 'TechCrunch', category: 'ai', date: '2026-11-18T10:00:00Z', excerpt: 'Creators are using image models to mock up thumbnails before they shoot.' },
    { title: 'YouTube and TikTok add more AI tools for creators', link: 'https://www.theverge.com/ai-artificial-intelligence', source: 'The Verge', category: 'ai', date: '2026-11-17T12:00:00Z', excerpt: 'New features for captions, dubbing and clip selection are rolling out to more accounts.' },
    { title: 'AI video generation gets cheaper for short-form creators', link: 'https://venturebeat.com/category/ai/', source: 'VentureBeat', category: 'ai', date: '2026-11-16T09:30:00Z', excerpt: 'Faster models and lower prices make AI clips a realistic part of a weekly posting mix.' }
  ];
  const newsRoot = () => (/\/(tools|guides)\//.test(location.pathname) ? '../' : '');
  const loadNewsFile = async (file, fallback) => {
    try {
      const res = await fetch(newsRoot() + file, { cache: 'no-store', priority: 'low' });
      if (!res.ok) throw new Error('no news');
      const data = await res.json();
      return Array.isArray(data.items) && data.items.length ? data.items : fallback;
    } catch (e) { return fallback; }
  };
  const loadNews = () => loadNewsFile('news.json', FALLBACK_NEWS);
  const loadAiNews = () => loadNewsFile('ai-news.json', FALLBACK_AI);
  /* a feed that sends escaped HTML (&lt;a href=…&gt;) would otherwise show the
     markup in the card — strip any tag that slipped through into the JSON */
  const cleanText = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  /* how many folders up the current page sits, so a story page on the site can
     be linked from the home page, the wire or a category page alike */
  const siteDepth = () => {
    const segs = (location.pathname.endsWith('/') ? location.pathname.slice(0, -1) : location.pathname).split('/').filter(Boolean);
    const depth = location.pathname.endsWith('/') ? segs.length : Math.max(0, segs.length - 1);
    return '../'.repeat(depth);
  };
  const newsCard = (item) => {
    const card = document.createElement('article');
    card.className = 'news-card';
    const meta = document.createElement('div');
    meta.className = 'news-meta';
    const src = document.createElement('span');
    src.className = 'news-source';
    src.textContent = cleanText(item.source) || 'Wire';
    meta.appendChild(src);
    if (item.date) {
      const t = document.createElement('span');
      t.textContent = timeAgo(item.date);
      meta.appendChild(t);
    }
    card.appendChild(meta);
    /* a story that has its own page on Tube Media opens there; a headline with
       no page yet still links out to the publisher */
    const local = item.post ? siteDepth() + 'news/' + String(item.post) : '';
    const href = local || item.link || '#';
    const h = document.createElement('h3');
    const a = document.createElement('a');
    a.href = href;
    if (!local) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.textContent = cleanText(item.title) || 'Untitled story';
    h.appendChild(a);
    card.appendChild(h);
    if (item.excerpt) {
      const p = document.createElement('p');
      p.className = 'news-excerpt';
      p.textContent = cleanText(item.excerpt);
      card.appendChild(p);
    }
    const more = document.createElement('a');
    more.className = 'news-more';
    more.href = href;
    if (!local) {
      more.target = '_blank';
      more.rel = 'noopener noreferrer';
    }
    more.textContent = local ? 'Read the story →' : 'Read at source ↗';
    card.appendChild(more);
    return card;
  };
  const whenIdle = (fn) => {
    if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 2500 });
    else setTimeout(fn, 250);
  };


  /* ---------------- copy buttons, footer + nav links ---------------- */
  const legacyCopy = (text) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  };
  const copyText = (text) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
  };



  /* ---------------------------------------------------------
     AdSense — publisher ID and the two ad units created in AdSense.
     ADSENSE_SLOT:      responsive display unit (banner, sidebar, boxes)
     ADSENSE_INARTICLE: fluid in-article unit (between paragraphs)
     The AdSense loader is already in every page's <head>; this file
     only builds a unit when its slot nears the screen, so no ad
     costs a thing on first paint. At most three units a page and no
     fixed overlay, so no ad sits on top of the reading or hides
     behind the reader's scroll.
     --------------------------------------------------------- */
  const ADSENSE_CLIENT = 'ca-pub-4854876269185064';
  const ADSENSE_SLOT = '6135921987';
  const ADSENSE_INARTICLE = '8071965976';















  /* the privacy page: the cookie choice can be changed as easily as it is
     made — the same two answers the consent mode reads at load, and the page
     reloads so ads and analytics start again from the new one */
  const initConsentChoice = () => {
    if (document.body.dataset.page !== 'privacy') return;
    const host = document.getElementById('cookie-choice');
    if (!host) return;
    let current = '';
    try { current = localStorage.getItem('tm_consent') || ''; } catch (e) { /* ignore */ }
    const note = document.createElement('p');
    note.className = 'form-note';
    note.textContent = current === 'all'
      ? 'Your choice right now: all cookies for ads and analytics.'
      : current === 'essential'
        ? 'Your choice right now: essential only — ads are shown, not personalised.'
        : 'No choice saved yet: ads are shown without personalisation where a choice is asked for first, and analytics runs without cookies.';
    host.appendChild(note);
    const row = document.createElement('div');
    row.className = 'link-grid';
    const pick = (label, value) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn--sm';
      b.textContent = label;
      b.addEventListener('click', () => {
        try { localStorage.setItem('tm_consent', value); } catch (e) { return; }
        try { location.reload(); } catch (e) { /* the choice is saved all the same */ }
      });
      return b;
    };
    row.appendChild(pick('Allow ads and analytics cookies', 'all'));
    row.appendChild(pick('Essential only', 'essential'));
    host.appendChild(row);
  };

  /* the cookie prompt everywhere else: where the law asks first (the EEA, the
     UK and Switzerland, told by the time zone, as the page head does) and no
     choice is saved, the reader is asked once in a bar at the foot of the
     page. A choice already made in Google's own consent message counts as an
     answer — its cookie or its script being in the page steps the bar aside */
  const EEA_ZONE = /^(Europe\/|Atlantic\/(Canary|Madeira|Faroe|Azores)|Africa\/Ceuta|Arctic\/Longyearbyen|Asia\/Nicosia)/;
  const initConsentBanner = () => {
    if (document.body.dataset.page === 'privacy') return;
    if (document.body.classList.contains('is-embed')) return;
    if (/[?&]embed=1\b/.test(location.search)) return;
    try { if (localStorage.getItem('tm_consent')) return; } catch (err) { /* ask anyway */ }
    let zone = '';
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (err) { /* ignore */ }
    if (!EEA_ZONE.test(zone)) return;
    if (window.googlefc || /(?:^|;\s*)(?:FCCDCF|__gpp)=/.test(document.cookie)) return;
    const bar = document.createElement('aside');
    bar.className = 'consent-bar';
    bar.setAttribute('role', 'dialog');
    bar.setAttribute('aria-label', 'Cookie choice');
    const inner = document.createElement('div');
    inner.className = 'consent-bar-inner';
    const text = document.createElement('p');
    text.textContent = 'We use cookies for ads and analytics. Choose whether we may use them — you can change this at any time. ';
    const link = document.createElement('a');
    link.href = '/privacy';
    link.textContent = 'Privacy policy';
    text.appendChild(link);
    const actions = document.createElement('div');
    actions.className = 'consent-bar-actions';
    const pick = (label, value, ghost) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = ghost ? 'btn btn--sm btn--ghost' : 'btn btn--sm';
      b.textContent = label;
      b.addEventListener('click', () => {
        try { localStorage.setItem('tm_consent', value); } catch (err) { /* the bar goes all the same */ }
        bar.remove();
        try { location.reload(); } catch (err) { /* the choice is saved all the same */ }
      });
      return b;
    };
    actions.appendChild(pick('Allow all', 'all', false));
    actions.appendChild(pick('Essential only', 'essential', true));
    inner.appendChild(text);
    inner.appendChild(actions);
    bar.appendChild(inner);
    document.body.appendChild(bar);
    document.body.classList.add('has-consent-bar');
  };

  /* ---------------- embed ----------------
     a tool in someone else's page opens at ?embed=1 with the header, footer
     and ads hidden; on the tool page itself an embed snippet is added to copy */
  const TOOLS = ['earnings', 'sponsorship', 'engagement', 'forexrisk', 'tax', 'invoice', 'ratecard', 'mediakit', 'pitch', 'pitchtracker', 'calendar', 'checklist', 'ai', 'downloader', 'tiktokcr'];

  /* a guide's own row at the foot: a Pinterest pin of the page (the image search
     this audience uses) and the embed snippet of the calculator it is built on,
     so a creator page that uses it links back to the tool */



  /* ---------------- video embeds: a poster that becomes the player when it is
     tapped, so a page with a video costs one picture until someone asks ---------------- */



  /* ---------------- the dancehall Artist 100 chart: the top ten are already on the page,
     the other ninety load from dancehall/artists.json when the reader asks ---------------- */

  /* ---------------- alerts and home-screen app ----------------
     the bell in the header: a pop-up when a new dancehall story or creator
     news item lands while the site is open, and the home-screen icon. Android
     and desktop browsers offer an install prompt; the iPhone has none, so there
     the panel gives the Share > Add to Home Screen steps instead */

  /* ---------------- since your last visit ----------------
     the browser remembers when this device last opened the site, and the home
     page names the stories that landed since then; nothing leaves the device */

  /* ---------------- share this page ----------------
     the phone's own share sheet on stories, artist pages and the charts, and a
     copied link where the browser has no share sheet */

  /* ---------------- story rail: every post, scrolling on its own ----------------
     the link page's Latest row and the More stories row under a story page are
     both built from dancehall.json, so they always hold every story with its
     own page. The row steps along by itself, stops while a finger, pointer or
     wheel is on it, and the arrows step it one card at a time. A static link
     stays in the row if the feed cannot be read. */





  /* ---------------- accessibility: a link that opens a new tab says so ----------------
     every target="_blank" link gets the same few words a screen reader reads after
     the link text, and cards added later are marked as they arrive */
  const initA11y = () => {
    const tag = (a) => {
      if (!a || a.dataset.newtab) return;
      a.dataset.newtab = '1';
      const s = document.createElement('span');
      s.className = 'sr-only';
      s.textContent = ' (opens in a new tab)';
      a.appendChild(s);
    };
    const mark = (root) => {
      if (!root) return;
      if (root.nodeType === 1 && root.matches && root.matches('a[target="_blank"]')) tag(root);
      if (!root.querySelectorAll) return;
      root.querySelectorAll('a[target="_blank"]').forEach(tag);
    };
    mark(document);
    if (typeof MutationObserver !== 'function') return;
    const host = $('#main') || document.body;
    if (!host) return;
    const mo = new MutationObserver((list) => {
      list.forEach((m) => {
        m.addedNodes.forEach((n) => {
          if (n && n.nodeType === 1) mark(n);
        });
      });
    });
    mo.observe(host, { childList: true, subtree: true });
  };

  /* ---------------- your numbers, carried between the tools ----------------
     what a creator types into one calculator — their name, a brand, a fee,
     their rates, their channel size and niche — is offered to the next tool
     on the same device. Nothing is sent anywhere and one tap forgets it */
  const initCarry = () => {
    if (/[?&]embed=1\b/.test(location.search)) return;
    const PAGES = ['earnings', 'sponsorship', 'invoice', 'ratecard', 'mediakit', 'pitch', 'pitchtracker'];
    const page = document.body.dataset.page || '';
    if (!PAGES.includes(page)) return;
    const form = $('.calc-form');
    if (!form) return;
    const KEY = 'tm_fields';
    const PREFIX = /^(?:mk|rc|inv|pe|pt)-/;
    const SYN = { subs: 'followers', creator: 'name' };
    /* only fields whose meaning is the same on every page that has them */
    const KEYS = ['followers', 'format', 'niche', 'region', 'name', 'brand', 'fee', 'yt-video', 'yt-integration', 'short', 'tiktok-video', 'ig-post', 'ig-reel'];
    const keyOf = (id) => {
      const bare = String(id || '').replace(PREFIX, '');
      return SYN[bare] || bare;
    };
    const readAll = () => {
      try {
        const v = JSON.parse(localStorage.getItem(KEY) || '{}');
        return v && typeof v === 'object' ? v : {};
      } catch (e) { return {}; }
    };
    const fields = Array.from(form.querySelectorAll('input[id], select[id]'))
      .filter((el) => KEYS.includes(keyOf(el.id)) && el.type !== 'hidden');
    const saved = readAll();
    const changed = [];
    fields.forEach((el) => {
      const want = saved[keyOf(el.id)];
      if (want == null || want === '') return;
      if (el.tagName === 'SELECT') {
        const hit = Array.from(el.options).find((o) => o.value === String(want) || o.textContent.trim().toLowerCase() === String(want).toLowerCase());
        if (!hit || hit.value === el.value) return;
        el.value = hit.value;
        changed.push(el);
      } else {
        if (String(el.value) === String(want)) return;
        el.value = String(want);
        changed.push(el);
      }
    });
    if (changed.length) {
      changed.forEach((el) => {
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      form.dispatchEvent(new Event('change', { bubbles: true }));
      const note = document.createElement('p');
      note.className = 'form-note carry-note';
      const forgot = document.createElement('button');
      forgot.type = 'button';
      forgot.className = 'carry-forget';
      forgot.textContent = 'Don\'t remember my numbers';
      forgot.addEventListener('click', () => {
        try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
        note.textContent = 'Cleared — nothing from this device will be filled into the tools.';
      });
      note.appendChild(document.createTextNode('Some figures were filled in from the other Tube Media tools you used on this device. Change them freely. '));
      note.appendChild(forgot);
      form.insertAdjacentElement('afterend', note);
    }
    const save = (el) => {
      const k = keyOf(el.id);
      if (!KEYS.includes(k)) return;
      const v = String(el.value || '').trim();
      const all = readAll();
      if (v) all[k] = v; else delete all[k];
      try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
    };
    form.addEventListener('input', (e) => { if (e.target && e.target.id) save(e.target); });
    form.addEventListener('change', (e) => { if (e.target && e.target.id) save(e.target); });
  };

  /* ---------------- a small calculator inside a guide ----------------
     one question and one answer where the guide does the maths, using the very
     same rate tables as the full tools, and a link to the full calculator for
     the rest of the settings */
  const initInlineCalc = () => {
    const boxes = $$('[data-inline-calc]');
    if (!boxes.length) return;
    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text) n.textContent = text;
      return n;
    };
    const field = (labelText, attrs) => {
      const wrap = el('div', 'inline-field');
      const lab = el('label', 'inline-label', labelText);
      const input = document.createElement('input');
      input.type = 'number';
      input.inputMode = 'numeric';
      input.min = '0';
      input.step = attrs && attrs.step ? attrs.step : '1000';
      input.placeholder = (attrs && attrs.placeholder) || '';
      input.id = 'inline-' + Math.random().toString(36).slice(2, 8);
      lab.htmlFor = input.id;
      wrap.appendChild(lab);
      wrap.appendChild(input);
      return { wrap: wrap, input: input };
    };
    boxes.forEach((box) => {
      const mode = box.dataset.inlineCalc || 'earnings';
      const platform = box.dataset.platform || 'youtube';
      const format = box.dataset.format || 'long';
      const niche = box.dataset.niche || 'entertainment';
      const region = box.dataset.region || 'tier1';
      const full = (box.dataset.full || '../tools/earnings-calculator.html').replace(/\.html$/, '');
      box.textContent = '';
      box.appendChild(el('p', 'kicker', 'Quick estimate'));
      const out = el('p', 'inline-out', '');
      out.setAttribute('aria-live', 'polite');
      const note = el('p', 'form-note inline-note', '');
      const link = el('a', 'inline-full-link', 'Open the full calculator →');
      link.href = full;
      const rows = el('div', 'inline-row');
      box.appendChild(rows);

      if (mode === 'engagement') {
        const selWrap = el('div', 'inline-field');
        const selLab = el('label', 'inline-label', 'Platform');
        const sel = document.createElement('select');
        sel.id = 'inline-' + Math.random().toString(36).slice(2, 8);
        [['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['instagram', 'Instagram']].forEach((p) => {
          const o = document.createElement('option');
          o.value = p[0];
          o.textContent = p[1];
          sel.appendChild(o);
        });
        selLab.htmlFor = sel.id;
        selWrap.appendChild(selLab);
        selWrap.appendChild(sel);
        const f = field('Followers', { step: '1000', placeholder: '25000' });
        const l = field('Likes', { step: '10', placeholder: '1200' });
        const c = field('Comments', { step: '10', placeholder: '90' });
        rows.appendChild(selWrap);
        rows.appendChild(f.wrap);
        rows.appendChild(l.wrap);
        rows.appendChild(c.wrap);
        const calc = () => {
          const followers = toNum(f.input);
          const likes = toNum(l.input);
          const comments = toNum(c.input);
          if (followers <= 0) { out.textContent = 'Add your followers, likes and comments'; return; }
          const rate = (likes + comments) / followers * 100;
          const b = benchFor(sel.value, followers);
          const where = rate < b.lo ? 'below the typical ' : rate > b.hi ? 'above the typical ' : 'inside the typical ';
          out.textContent = rate.toFixed(2) + '% — ' + where + b.lo + '–' + b.hi + '% for ' + compact(followers) + ' followers';
        };
        [sel, f.input, l.input, c.input].forEach((x) => x.addEventListener('input', calc));
        note.textContent = 'Likes plus comments over followers, checked against the same tiers the engagement calculator uses.';
        calc();
      } else if (mode === 'deal') {
        const key = platform + ':' + format;
        const deal = DEALS[key] || DEALS['youtube:dedicated'];
        const basis = deal.basis === 'views' ? 'Views per video' : 'Followers';
        const f = field(basis, { step: '1000', placeholder: deal.basis === 'views' ? '15000' : '50000' });
        rows.appendChild(f.wrap);
        const m = (BRAND_MULT[niche] ?? 1) * (REGION_BRAND[region] ?? 1);
        const calc = () => {
          const n = toNum(f.input);
          if (n <= 0) { out.textContent = 'Add your ' + basis.toLowerCase(); return; }
          const lo = n / 1000 * deal.range[0] * m;
          const hi = n / 1000 * deal.range[1] * m;
          out.textContent = moneyRange(lo, hi) + ' for one ' + (FORMAT_LABEL[key] || 'sponsored post');
        };
        f.input.addEventListener('input', calc);
        note.textContent = (FORMAT_LABEL[key] || 'Sponsored post') + ' · ' + niche + ' niche · US/UK audience. The full calculator breaks this down by format, niche and region.';
        calc();
      } else {
        const f = field('Monthly views', { step: '1000', placeholder: '250000' });
        rows.appendChild(f.wrap);
        const what = platform === 'youtube' ? (format === 'shorts' ? 'YouTube Shorts' : 'YouTube long-form') : 'TikTok Creator Rewards';
        const calc = () => {
          const views = toNum(f.input);
          if (views <= 0) { out.textContent = 'Add your monthly views'; return; }
          let rpm;
          if (platform === 'youtube') rpm = format === 'shorts' ? ytShortsRpm(niche, region) : ytLongRpm(niche, region);
          else rpm = ttRpm(niche, region);
          out.textContent = moneyRange(views / 1000 * rpm[0], views / 1000 * rpm[1]) + ' a month · ' + rateRange(rpm[0], rpm[1]) + ' RPM';
        };
        f.input.addEventListener('input', calc);
        note.textContent = what + ' · ' + niche + ' niche · US/UK audience. The full calculator changes niche, country and format.';
        calc();
      }
      box.appendChild(out);
      box.appendChild(note);
      box.appendChild(link);
    });
  };

  /* ---------------- a link that carries a calculator's numbers ---------------- */
  const initShareCalc = () => {
    const form = $('.calc-form');
    if (!form) return;
    /* the search boxes reuse the calculator form's look; they have no numbers to carry */
    const page = document.body.dataset.page || '';
    if (page === 'search' || page === 'web') return;
    const fields = () => Array.from(form.querySelectorAll('input[id], select[id], textarea[id]'))
      .filter((el) => el.type !== 'hidden' && el.id);
    /* a link with numbers in it fills the form in, so the range is already worked out */
    try {
      const params = new URLSearchParams(location.search);
      let hit = false;
      fields().forEach((el) => {
        if (!params.has(el.id)) return;
        const v = params.get(el.id);
        if (el.tagName === 'SELECT') {
          if (Array.from(el.options).some((o) => o.value === v)) { el.value = v; hit = true; }
        } else {
          el.value = v;
          hit = true;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      if (hit) form.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) { /* a link without numbers is fine */ }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--ghost btn--sm calc-share';
    btn.textContent = 'Copy a link to these numbers';
    const note = document.createElement('span');
    note.className = 'form-note calc-share-note';
    note.setAttribute('aria-live', 'polite');
    const bar = document.createElement('p');
    bar.className = 'calc-share-bar';
    bar.appendChild(btn);
    bar.appendChild(note);
    form.insertAdjacentElement('afterend', bar);
    btn.addEventListener('click', () => {
      const url = new URL(location.href);
      url.hash = '';
      const p = new URLSearchParams();
      fields().forEach((el) => { if (el.value !== '' && el.value != null) p.set(el.id, el.value); });
      url.search = p.toString();
      const text = url.toString();
      const done = () => { note.textContent = 'Link copied — it opens this calculator with these numbers.'; };
      const fail = () => { note.textContent = 'Copy the address bar to share: ' + text; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(fail);
      } else {
        fail();
      }
    });
  };

  /* the AI analyzer's prompt box can be sent to the site's own /api/ai route
     when the owner has switched it on: the draft appears in place, and the
     copy-the-prompt path stays for anyone who prefers their own assistant */
  const initAiDraft = () => {
    const prompt = $('#ai-prompt');
    if (!prompt) return;
    const row = prompt.parentNode ? prompt.parentNode.querySelector('.copy-row') : null;
    if (!row || row.querySelector('#ai-draft')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--sm';
    btn.id = 'ai-draft';
    btn.textContent = 'Draft with AI';
    const note = document.createElement('p');
    note.className = 'form-note';
    note.id = 'ai-draft-note';
    const out = document.createElement('div');
    out.className = 'note-box';
    out.id = 'ai-draft-out';
    out.style.display = 'none';
    out.style.whiteSpace = 'pre-wrap';
    row.appendChild(btn);
    row.insertAdjacentElement('afterend', note);
    note.insertAdjacentElement('afterend', out);
    btn.addEventListener('click', async () => {
      const text = String(prompt.value || '').trim();
      if (!text) return;
      btn.disabled = true;
      note.textContent = 'Drafting…';
      try {
        const res = await fetch('/api/ai', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ prompt: text.slice(0, 6000) })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || 'The AI drafter did not answer.');
        out.textContent = data.text || '';
        out.style.display = '';
        note.textContent = 'Drafted by AI — check the facts and numbers before you use it.';
      } catch (err) {
        note.textContent = (err && err.message) || 'The AI drafter did not answer.';
      } finally {
        btn.disabled = false;
      }
    });
  };

  /* ---------------- saved workspace ----------------
     on the calculator pages a signed-in reader can keep the numbers they typed
     under their account (POST /api/workspace) and load them on any device.
     Signed out, the bar offers the sign-in page instead; without the route the
     whole thing stays out of the way */
  const WORKSPACE_PAGES = ['earnings', 'sponsorship', 'engagement', 'tiktokcr', 'forexrisk', 'tax', 'invoice', 'ratecard', 'mediakit', 'pitch'];
  /* the pitch tracker and the checklist keep their lists on the device; signed
     in, the same save bar carries them to the account so another device has
     them too */
  const LOCAL_SYNC = { pitchtracker: 'tm_pt_v1', checklist: 'tm_ck_v1' };
  const initLocalWorkspace = (page) => {
    const key = LOCAL_SYNC[page];
    const anchor = document.querySelector('#main .card') || document.querySelector('#main');
    if (!key || !anchor) return;
    const bar = document.createElement('p');
    bar.className = 'calc-share-bar';
    bar.id = 'ws-bar';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn--sm';
    save.id = 'ws-save';
    save.textContent = 'Save to my workspace';
    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'btn btn--sm btn--ghost';
    load.id = 'ws-load';
    load.textContent = 'Load from my workspace';
    load.style.display = 'none';
    const note = document.createElement('span');
    note.className = 'form-note calc-share-note';
    note.id = 'ws-note';
    note.setAttribute('aria-live', 'polite');
    bar.appendChild(save);
    bar.appendChild(load);
    bar.appendChild(note);
    anchor.insertAdjacentElement('afterend', bar);
    if (bar.parentNode && bar.parentNode.classList && bar.parentNode.classList.contains('calc-grid')) {
      bar.style.gridColumn = '1/-1';
    }
    const localList = () => {
      try {
        const v = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(v) ? v : [];
      } catch (e) { return []; }
    };
    let remote = {};
    let signedIn = false;
    fetch('/api/workspace', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : r.status === 401 ? { signedOut: true } : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d) => {
        if (d && d.signedOut) {
          save.textContent = 'Sign in to save';
          save.addEventListener('click', () => { location.href = '/love/'; });
          return;
        }
        signedIn = true;
        remote = d && d.data && typeof d.data === 'object' ? d.data : {};
        load.style.display = Array.isArray(remote[page]) && remote[page].length ? '' : 'none';
      })
      .catch(() => { bar.style.display = 'none'; });
    save.addEventListener('click', () => {
      if (!signedIn) return;
      const next = Object.assign({}, remote);
      next[page] = localList();
      save.disabled = true;
      note.textContent = 'Saving…';
      fetch('/api/workspace', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: next })
      }).then((r) => r.json().then((d) => ({ ok: r.ok, d: d })))
        .then((res) => {
          if (!res.ok || !res.d || !res.d.ok) throw new Error((res.d && res.d.error) || 'Could not save right now.');
          remote = next;
          load.style.display = localList().length ? '' : 'none';
          note.textContent = 'Saved to your workspace.';
        })
        .catch((err) => { note.textContent = (err && err.message) || 'Could not save right now.'; })
        .finally(() => { save.disabled = false; });
    });
    load.addEventListener('click', () => {
      if (!Array.isArray(remote[page])) return;
      try { localStorage.setItem(key, JSON.stringify(remote[page])); } catch (e) { /* storage off */ }
      note.textContent = 'Loaded — reopening with your saved list.';
      location.reload();
    });
  };
  const initWorkspace = () => {
    const page = document.body.dataset.page || '';
    if (LOCAL_SYNC[page]) { initLocalWorkspace(page); return; }
    if (WORKSPACE_PAGES.indexOf(page) < 0) return;
    const form = $('.calc-form');
    if (!form) return;
    if (/[?&]embed=1\b/.test(location.search)) return;
    const bar = document.createElement('p');
    bar.className = 'calc-share-bar';
    bar.id = 'ws-bar';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn--sm';
    save.id = 'ws-save';
    save.textContent = 'Save to my workspace';
    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'btn btn--sm btn--ghost';
    load.id = 'ws-load';
    load.textContent = 'Load my saved numbers';
    load.style.display = 'none';
    const note = document.createElement('span');
    note.className = 'form-note calc-share-note';
    note.id = 'ws-note';
    note.setAttribute('aria-live', 'polite');
    bar.appendChild(save);
    bar.appendChild(load);
    bar.appendChild(note);
    form.insertAdjacentElement('afterend', bar);
    const fields = () => Array.from(form.querySelectorAll('input[id], select[id], textarea[id]'))
      .filter((el) => el.type !== 'hidden' && el.id);
    const collect = () => {
      const out = {};
      fields().forEach((el) => { if (el.value !== '' && el.value != null) out[el.id] = el.value; });
      return out;
    };
    const apply = (saved) => {
      let hit = false;
      fields().forEach((el) => {
        if (!saved || !Object.prototype.hasOwnProperty.call(saved, el.id)) return;
        const v = String(saved[el.id]);
        if (el.tagName === 'SELECT') {
          if (Array.from(el.options).some((o) => o.value === v)) { el.value = v; hit = true; }
        } else {
          el.value = v;
          hit = true;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      if (hit) form.dispatchEvent(new Event('change', { bubbles: true }));
      return hit;
    };
    let remote = {};
    let signedIn = false;
    const refresh = (data) => {
      remote = data && typeof data === 'object' ? data : {};
      load.style.display = (remote[page] && Object.keys(remote[page]).length) ? '' : 'none';
    };
    fetch('/api/workspace', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : r.status === 401 ? { signedOut: true } : Promise.reject(new Error('HTTP ' + r.status))))
      .then((d) => {
        if (d && d.signedOut) {
          note.textContent = '';
          save.textContent = 'Sign in to save';
          save.addEventListener('click', () => { location.href = '/love/'; });
          return;
        }
        signedIn = true;
        refresh(d && d.data);
      })
      .catch(() => { bar.style.display = 'none'; });
    save.addEventListener('click', () => {
      if (!signedIn) return;
      const next = Object.assign({}, remote);
      next[page] = collect();
      save.disabled = true;
      note.textContent = 'Saving…';
      fetch('/api/workspace', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: next })
      }).then((r) => r.json().then((d) => ({ ok: r.ok, d: d })))
        .then((res) => {
          if (!res.ok || !res.d || !res.d.ok) throw new Error((res.d && res.d.error) || 'Could not save right now.');
          refresh(next);
          note.textContent = 'Saved to your workspace — load it on any device.';
        })
        .catch((err) => { note.textContent = (err && err.message) || 'Could not save right now.'; })
        .finally(() => { save.disabled = false; });
    });
    load.addEventListener('click', () => {
      if (apply(remote[page])) note.textContent = 'Loaded your saved numbers.';
    });
  };

  /* real-user Core Web Vitals (LCP, INP, CLS) sent to GA4 once the page is
     hidden, so measuring never competes with the paint */
  const initWebVitals = () => {
    if (!('PerformanceObserver' in window)) return;
    const m = { lcp: 0, inp: 0, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) m.lcp = Math.max(m.lcp, e.startTime);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch (e) { /* older browser */ }
    try {
      let cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) cls += e.value;
        m.cls = cls;
      }).observe({ type: 'layout-shift', buffered: true });
    } catch (e) { /* older browser */ }
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) m.inp = Math.max(m.inp, e.duration);
      }).observe({ type: 'event', buffered: true, durationThreshold: 40 });
    } catch (e) { /* older browser */ }
    let sent = false;
    const send = () => {
      if (sent || typeof window.gtag !== 'function') return;
      sent = true;
      try {
        window.gtag('event', 'web_vitals', {
          lcp_ms: Math.round(m.lcp),
          inp_ms: Math.round(m.inp),
          cls: Math.round(m.cls * 1000) / 1000,
          page_path: location.pathname,
          transport_type: 'beacon'
        });
      } catch (e) { /* analytics off */ }
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) send(); });
    window.addEventListener('pagehide', send);
  };

  /* ---------------- YouTube channel embed (autoplay, muted) ---------------- */
  const initChannel = () => {
    const src = (() => {
      const v = String(YT_EMBED || '').trim();
      if (/^UC[\w-]{20,}$/.test(v)) {
        return 'https://www.youtube-nocookie.com/embed/videoseries?list=UU' + v.slice(2) + '&autoplay=1&mute=1&playsinline=1&rel=0&enablejsapi=1';
      }
      if (/^[\w-]{11}$/.test(v)) {
        return 'https://www.youtube-nocookie.com/embed/' + v + '?autoplay=1&mute=1&loop=1&playlist=' + v + '&playsinline=1&rel=0&enablejsapi=1';
      }
      return '';
    })();

    let host = $('[data-channel-host]');
    let bar = null;
    if (!host) {
      const footer = $('.site-footer');
      if (!footer || !footer.parentNode) return;
      const section = document.createElement('section');
      section.className = 'section section--channel';
      section.id = 'channel';
      section.innerHTML = '<div class="wrap wrap--narrow"><div class="section-head"><span class="kicker">On YouTube</span><h2>Latest from <span class="hl-lime">TuffChin</span></h2><p>Dancehall and reggae out of Jamaica — new uploads autoplay muted, tap Unmute above the player to hear it.</p></div><div class="channel-bar" hidden><span>Autoplays muted.</span><button class="channel-mute" type="button" aria-pressed="false">Unmute</button></div><div class="channel" data-channel-host></div><div class="section-foot"><a class="btn btn--ghost" href="https://www.youtube.com/@TuffChinofficial?sub_confirmation=1" target="_blank" rel="noopener noreferrer">Subscribe on YouTube</a></div></div>';
      footer.parentNode.insertBefore(section, footer);
      host = section.querySelector('[data-channel-host]');
    }
    if (!host) return;
    bar = host.previousElementSibling && host.previousElementSibling.classList.contains('channel-bar') ? host.previousElementSibling : null;
    if (bar) bar.hidden = true;

    if (!src) {
      host.innerHTML = '<div class="channel-empty">YouTube channel embed — add your channel ID (UC…) or a video ID to the YT_EMBED setting in js/app.js and your latest videos appear here.</div>';
      return;
    }

    host.innerHTML = '<div class="channel-empty">Loading TuffChin videos…</div>';

    const raw = String(YT_EMBED || '').trim();
    const isChannelId = /^UC[\w-]{20,}$/.test(raw);
    const listId = isChannelId ? 'UU' + raw.slice(2) : '';
    const videoId = isChannelId ? '' : raw;

    const start = () => {
      host.textContent = '';
      const mount = document.createElement('div');
      mount.className = 'channel-mount';
      host.appendChild(mount);

      const btn = bar ? bar.querySelector('.channel-mute') : null;
      let muted = true;
      if (bar) bar.hidden = false;
      const syncBtn = () => {
        if (!btn) return;
        btn.textContent = muted ? 'Unmute' : 'Mute';
        btn.setAttribute('aria-pressed', String(!muted));
      };
      syncBtn();

      let player = null;
      const nudge = () => {
        if (!player || !player.getPlayerState) return;
        try { if (player.getPlayerState() !== 1) player.playVideo(); } catch (e) { /* ignore */ }
      };

      const plain = () => {
        const target = mount.isConnected ? mount : host;
        target.textContent = '';
        const iframe = document.createElement('iframe');
        iframe.src = src;
        iframe.title = 'TuffChin — latest videos, autoplaying muted';
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        iframe.setAttribute('allowfullscreen', '');
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        target.appendChild(iframe);
        if (btn) {
          btn.onclick = () => {
            try {
              iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: muted ? 'unMute' : 'mute', args: [] }), '*');
              muted = !muted;
              syncBtn();
            } catch (e) { /* ignore */ }
          };
        }
        iframe.addEventListener('load', () => {
          try { iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*'); } catch (e) { /* ignore */ }
        });
      };

      const wirePlayer = () => {
        if (!player) return;
        if (btn) {
          btn.onclick = () => {
            try {
              if (muted) { player.unMute(); player.playVideo(); } else { player.mute(); }
              muted = !muted;
              syncBtn();
            } catch (e) { /* ignore */ }
          };
        }
        [300, 900, 2000, 4000].forEach((ms) => setTimeout(nudge, ms));
      };

      const loadApi = () => new Promise((resolve) => {
        if (window.YT && window.YT.Player) { resolve(true); return; }
        let tries = 0;
        const timer = setInterval(() => {
          tries += 1;
          if (window.YT && window.YT.Player) { clearInterval(timer); resolve(true); }
          else if (tries > 80) { clearInterval(timer); resolve(false); }
        }, 100);
        window.onYouTubeIframeAPIReady = () => { clearInterval(timer); resolve(true); };
        if (!$('script[data-yt-api]')) {
          const s = document.createElement('script');
          s.src = 'https://www.youtube.com/iframe_api';
          s.async = true;
          s.dataset.ytApi = '';
          s.onerror = () => { clearInterval(timer); resolve(false); };
          document.head.appendChild(s);
        }
      });

      loadApi().then((ok) => {
        if (!ok || !window.YT || !window.YT.Player) { plain(); return; }
        try {
          player = new window.YT.Player(mount, {
            host: 'https://www.youtube-nocookie.com',
            width: '100%',
            height: '100%',
            videoId: videoId || undefined,
            playerVars: Object.assign(
              { autoplay: 1, mute: 1, playsinline: 1, rel: 0, enablejsapi: 1, origin: location.origin },
              listId ? { list: listId, listType: 'playlist' } : {}
            ),
            events: {
              onReady: (e) => {
                player = e.target;
                try { player.mute(); } catch (err) { /* ignore */ }
                try { player.playVideo(); } catch (err) { /* ignore */ }
                wirePlayer();
              },
              onStateChange: (e) => {
                if (e.data === 2) setTimeout(nudge, 250); // paused -> try again
              }
            }
          });
          try { player.addEventListener('onError', () => plain()); } catch (e) { /* ignore */ }
        } catch (e) {
          plain();
        }
      });

      document.addEventListener('pointerdown', nudge, { once: true, passive: true });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) nudge(); });
    };

    /* YouTube's player terms: autoplay may only start once the player is
       at least half visible on screen — so the player is built when it is. */
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries, obs) => {
        if (entries.some((e) => e.isIntersecting)) { obs.disconnect(); start(); }
      }, { threshold: 0.5 });
      io.observe(host);
    } else {
      start();
    }
  };

  const initCopy = () => {
    $$('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = $(btn.dataset.copy);
        if (!target) return;
        const text = 'value' in target ? target.value : target.textContent;
        copyText(text).then((ok) => {
          const old = btn.textContent;
          btn.textContent = ok ? 'Copied' : 'Select and copy';
          setTimeout(() => { btn.textContent = old; }, 1600);
          if (!ok && target.select) { target.focus(); target.select(); }
        });
      });
    });
  };

  const initSiteLinks = () => {
    /* the 404 page can be served under any path, so its links must start at the root */
    const at404 = document.body.dataset.page === 'not-found';
    /* one ../ for each folder above the page (dancehall/posts/x is two),
       counted from the URL so clean paths without .html are right too */
    const segs = (location.pathname.endsWith('/') ? location.pathname.slice(0, -1) : location.pathname)
      .split('/')
      .filter(Boolean);
    const depth = location.pathname.endsWith('/') ? segs.length : Math.max(0, segs.length - 1);
    const up = at404 ? '/' : '../'.repeat(depth);
    /* Cloudflare Pages answers the .html address of a page with a redirect to
       the clean one it serves it at, so every link built here names the clean
       address, and a link already in the page counts as the same page in
       either form */
    const cleanHref = (h) => {
      let s = String(h);
      if (/(^|\/)index\.html$/.test(s)) s = s.replace(/index\.html$/, '');
      else s = s.replace(/\.html$/, '');
      return s;
    };
    const samePage = (a, href) => {
      const raw = String(a.getAttribute('href') || '').replace(/^(\.\.\/)+/, '').replace(/^\.?\//, '');
      const q = raw.search(/[?#]/);
      return cleanHref(q > -1 ? raw.slice(0, q) : raw) === href;
    };
    const hasPage = (col, href) => $$('a', col).some((a) => samePage(a, href));
    /* the full name in the header and the mark that keeps changing shape: the
       letters, an FX candle, a rocket, a microphone and a share sign, each
       slipping into the paint drop in turn */
    const BM_ICONS = [
      '<span class="bm-i bm-tm">TM</span>',
      '<span class="bm-i"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="4.2" height="9" rx="1"/><rect x="4.5" y="3.4" width="1.2" height="4" rx=".6"/><rect x="4.5" y="15.5" width="1.2" height="4" rx=".6"/><rect x="9.9" y="9.4" width="4.2" height="8" rx="1"/><rect x="11.4" y="6.6" width="1.2" height="3.6" rx=".6"/><rect x="11.4" y="17.4" width="1.2" height="3" rx=".6"/><rect x="16.8" y="4.6" width="4.2" height="10" rx="1"/><rect x="18.3" y="2" width="1.2" height="3.4" rx=".6"/><rect x="18.3" y="14.6" width="1.2" height="4.2" rx=".6"/></svg></span>',
      '<span class="bm-i"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.6c3.1 2.2 4.8 5.6 4.8 9.4 0 2-.5 3.8-1.4 5.3H8.6a12 12 0 0 1-1.4-5.3c0-3.8 1.7-7.2 4.8-9.4Z"/><path d="M8.4 17.4 5.7 20.9c-.6.7.1 1.6.9 1.2l2.6-.9Zm7.2 0 2.7 3.5c.6.7-.1 1.6-.9 1.2l-2.6-.9Z"/><circle cx="12" cy="9.6" r="1.7" fill="#c8ff2e"/><path d="M12 21.2c-1 1-2 1.3-3.2 1.2 1-.8 1.4-1.6 1.6-2.6Z"/></svg></span>',
      '<span class="bm-i"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="1.8" width="6" height="11.4" rx="3"/><path d="M5.4 11.2h1.9a4.7 4.7 0 0 0 9.4 0h1.9a6.6 6.6 0 0 1-5.4 6.5V21h3v1.9H7.8V21h3v-3.3a6.6 6.6 0 0 1-5.4-6.5Z"/></svg></span>',
      '<span class="bm-i"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5 15.4 6.4l1.1 1.8-6.8 4.1Zm0 3 6.8 4.1-1.1 1.8-6.8-4.1Z"/></svg></span>'
    ];
    $$('.brand-mark').forEach((mark) => {
      if (mark.dataset.bm) return;
      mark.dataset.bm = '1';
      mark.innerHTML = BM_ICONS.join('');
    });
    $$('.brand-text').forEach((el) => {
      if (el.dataset.bm) return;
      el.dataset.bm = '1';
      el.innerHTML = 'YouTube<em>Media</em>';
    });
    /* one clean menu on every page: a short row of the main links, with the
       current page marked, and the rest tidied into groups inside the open menu */
    const NAV = [
      ['tools/earnings-calculator.html', 'Earnings', 'earnings'],
      ['tools/sponsorship-calculator.html', 'Brand deals', 'sponsorship'],
      ['guides.html', 'Guides', 'guides'],
      ['news.html', 'News', 'news'],
      ['dancehall/index.html', 'Dancehall', 'dancehall'],
      ['search.html', 'Search', 'search'],
      ['about.html', 'About', 'about']
    ];
    const NAV_GROUPS = [
      ['Dancehall', [
        ['dancehall/index.html', 'Dancehall timeline', 'dancehall'],
        ['dancehall/artist-100.html', 'Artist 100 chart', 'artist-100'],
        ['dancehall/spotify-top-100.html', 'Spotify chart', 'spotify-top-100'],
        ['dancehall/itunes-top-100.html', 'iTunes chart', 'itunes-top-100'],
        ['dancehall/artist-100-history.html', 'Chart history', 'artist-100-history'],
        ['dancehall/charts-data.html', 'Streaming data', 'charts-data'],
        ['dancehall/artists/index.html', 'Vote: favourite artist', 'vote'],
        ['dancehall/artist-100-movers.html', 'Chart movers', 'artist-100-movers']
      ]],
      ['Calculators', [
        ['tools/engagement-calculator.html', 'Engagement', 'engagement'],
        ['tools/forex-risk-calculator.html', 'Forex risk', 'forexrisk'],
        ['tools/tax-set-aside-calculator.html', 'Tax set-aside', 'tax'],
        ['tools/rate-card.html', 'Rate card', 'ratecard'],
        ['tools/brand-deal-invoice.html', 'Invoice', 'invoice'],
        ['tools/media-kit.html', 'Media kit', 'mediakit']
      ]],
      ['Learn', [
        ['academy.html', 'University', 'academy'],
        ['world-university/index.html', 'World University', 'world-university'],
        ['answers.html', 'Answers', 'answers'],
        ['resources.html', 'Resources', 'resources'],
        ['case-studies.html', 'Case studies', 'case-studies'],
        ['methodology.html', 'Methodology', 'methodology']
      ]],
      ['Sections', [
        ['market/index.html', 'Market', 'market'],
        ['forex/index.html', 'Forex', 'forex'],
        ['sky/index.html', 'Sky', 'sky'],
        ['love/index.html', 'Love', 'love'],
        ['tools/ai-analyzer.html', 'AI analyzer', 'ai'],
        ['tools/pitch-tracker.html', 'Pitch tracker', 'pitchtracker']
      ]]
    ];
    const path = location.pathname;
    const here = (key) => document.body.dataset.page === key || new RegExp('/' + key + '(/|\\.html$)').test(path);
    const closeMenu = () => {
      $$('.nav-toggle').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      $$('#site-nav').forEach((n) => n.classList.remove('is-open'));
    };
    const link = (row) => {
      const a = document.createElement('a');
      a.href = up + cleanHref(row[0]);
      a.textContent = row[1];
      if (here(row[2])) a.setAttribute('aria-current', 'page');
      a.addEventListener('click', closeMenu);
      return a;
    };
    $$('#site-nav').forEach((nav) => {
      nav.textContent = '';
      NAV.forEach((row) => nav.appendChild(link(row)));
      const more = document.createElement('div');
      more.className = 'nav-more';
      NAV_GROUPS.forEach((group) => {
        const title = document.createElement('p');
        title.className = 'nav-group';
        title.textContent = group[0];
        more.appendChild(title);
        const list = document.createElement('div');
        list.className = 'nav-links';
        group[1].forEach((row) => list.appendChild(link(row)));
        more.appendChild(list);
      });
      nav.appendChild(more);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
    document.addEventListener('click', (e) => {
      $$('#site-nav').forEach((nav) => {
        if (!nav.classList.contains('is-open')) return;
        const toggle = nav.parentNode ? nav.parentNode.querySelector('.nav-toggle') : null;
        if (nav.contains(e.target) || (toggle && toggle.contains(e.target))) return;
        closeMenu();
      });
    });
    $$('.footer-col[aria-label="Site"]').forEach((col) => {
      const prefix = document.body.dataset.page === 'not-found' ? '/' : up;
      const terms = $$('a', col).find((a) => samePage(a, 'terms'));
      const add = (href, label) => {
        const clean = cleanHref(href);
        if (hasPage(col, clean)) return;
        const a = document.createElement('a');
        a.href = prefix + clean;
        a.textContent = label;
        if (terms) col.insertBefore(a, terms); else col.appendChild(a);
      };
      add('dancehall/index.html', 'Dancehall timeline');
      add('editorial.html', 'Editorial standards');
      add('answers.html', 'Answers');
      add('resources.html', 'Resources');
      add('tools/media-downloader.html', 'Media downloader');
      add('sky/index.html', 'Sky');
      add('love/index.html', 'Love');
      add('market/index.html', 'Market');
      add('forex/index.html', 'Forex');
      add('world-university/index.html', 'World University');
    });
    $$('.footer-col[aria-label="Tools"]').forEach((col) => {
      const prefix = document.body.dataset.page === 'not-found' ? '/' : up;
      [['tools/forex-risk-calculator.html', 'Forex risk calculator'], ['tools/tax-set-aside-calculator.html', 'Tax set-aside calculator'], ['tools/brand-deal-invoice.html', 'Brand deal invoice generator'], ['tools/rate-card.html', 'Creator rate card generator'], ['tools/media-kit.html', 'Creator media kit generator'], ['tools/pitch-email.html', 'Creator pitch email generator'], ['tools/pitch-tracker.html', 'Creator pitch tracker'], ['tools/contract-checklist.html', 'Brand deal checklist'], ['tools/content-calendar.html', 'Creator content calendar'], ['tools/speed-test.html', 'Internet speed test']].forEach((row) => {
        if (hasPage(col, cleanHref(row[0]))) return;
        const a = document.createElement('a');
        a.href = prefix + cleanHref(row[0]);
        a.textContent = row[1];
        col.appendChild(a);
      });
    });
    $$('.footer-col[aria-label="Guides"]').forEach((col) => {
      const prefix = document.body.dataset.page === 'not-found' ? '/' : up;
      const addTop = (href, label) => {
        if (hasPage(col, cleanHref(href))) return;
        const a = document.createElement('a');
        a.href = prefix + cleanHref(href);
        a.textContent = label;
        col.insertBefore(a, col.firstChild);
      };
      addTop('case-studies.html', 'Worked examples');
      addTop('methodology.html', 'Methodology');
      addTop('reports/creator-pay-report-2026.html', 'Pay report 2026');
      addTop('academy.html', 'University');
    });
  };

  /* ---------------- university workflow builder ---------------- */
  const initWorkflow = () => {
    const form = $('#wf-form');
    if (!form) return;
    const out = $('#wf-table');
    const note = $('#wf-note');
    const prompt = $('#wf-prompt');
    const title = $('#wf-title');
    if (!out) return;

    const NICHE = {
      entertainment: 'entertainment & vlogs', gaming: 'gaming', tech: 'tech & reviews',
      education: 'education & how-to', finance: 'finance & business', beauty: 'beauty & fashion',
      music: 'music & dance', fitness: 'fitness & health', food: 'food & cooking',
      travel: 'travel', kids: 'kids & family', auto: 'cars & auto'
    };
    const GOAL = {
      views: 'more views on my long videos', deals: 'my first paid brand deals',
      product: 'launch a product or service', shorts: 'grow Shorts / Reels reach'
    };

    const build = () => {
      const niche = $('#wf-niche').value;
      const goal = $('#wf-goal').value;
      const hours = parseInt($('#wf-hours').value, 10) || 10;
      const platforms = $('#wf-platforms').value;
      const yt = platforms.includes('youtube');
      const tt = platforms.includes('tiktok');
      const ig = platforms.includes('instagram');
      const short = tt || ig;
      const rows = [];
      const add = (day, block, task) => rows.push([day, block, task]);

      if (hours <= 6) {
        add('Mon', 'Plan · 20 min', 'Pick 1 title + write the three-line hook for the next post.');
        add('Wed', 'Shoot + edit · 2 h', 'Record and cut one ' + (yt ? 'long video' : 'video') + ' in one sitting.');
        add(yt ? 'Thu' : 'Wed', 'Publish', yt ? 'Publish the long video, then cut 1 Short.' : 'Publish the video and write one caption.');
        if (short) add('Sat', 'Repurpose · 40 min', tt && ig ? 'Post a different cut on TikTok and on Reels.' : tt ? 'Post one Short or clip on TikTok.' : 'Post one Reel from the same shoot.');
        add('Sun', 'Review · 15 min', 'Read CTR, average view duration and RPM; write one thing to keep.');
      } else if (hours <= 10) {
        add('Mon', 'Plan · 40 min', 'Choose the next 2 titles, write both three-line hooks, outline the long video.');
        add('Tue', 'Shoot · 2–3 h', 'Record the long video and the clips for Shorts / Reels back to back.');
        add('Wed', 'Edit · 2 h', 'Cut the long video, make the thumbnail, write the description + chapters.');
        add(yt ? 'Thu' : 'Thu', 'Publish', yt ? 'Publish the long video; cut 2 Shorts from it.' : 'Publish the video; cut 2 clips.');
        if (short) add('Fri', 'Publish short', tt ? 'Post one clip on TikTok.' : 'Post one Reel from the shoot.');
        if (short) add('Sat', 'Publish short', ig ? 'Post a different Reel on Instagram.' : 'Post the second clip on TikTok.');
        add('Sun', 'Review · 20 min', 'Read CTR, average view duration and RPM; pick next week\'s two titles.');
      } else {
        add('Mon', 'Plan · 45 min', 'Choose 2–3 titles, write the hooks, outline the next ' + (hours >= 20 ? '3' : '2') + ' videos.');
        add('Tue', 'Shoot · 3–4 h', 'One batch day: record every video on the list back to back.');
        add('Wed', 'Edit · 2–3 h', 'Cut video 1, thumbnail + description + chapters; make the Shorts clips.');
        add('Thu', 'Edit · 2–3 h', 'Cut video 2 and its thumbnail; schedule the week\'s posts.');
        add('Fri', yt ? 'Publish long + Short' : 'Publish', yt ? 'Publish the long video and the first Short.' : 'Publish the video and the first clip.');
        if (short || ig) add('Sat', 'Repurpose', (tt ? 'Post a clip on TikTok' : 'Post a Reel') + (ig ? ' and a different Reel on Instagram.' : '.'));
        add('Sun', 'Review + buffer · 45 min', 'Read the three numbers, write one cut, and start or add to the 2-video buffer.');
      }

      const body = document.createDocumentFragment();
      rows.forEach(([d, b, t]) => {
        const tr = document.createElement('tr');
        [d, b, t].forEach((txt) => {
          const td = document.createElement('td');
          td.textContent = txt;
          tr.appendChild(td);
        });
        body.appendChild(tr);
      });
      out.textContent = '';
      out.appendChild(body);

      if (note) {
        note.textContent = 'Built for ' + NICHE[niche] + ', about ' + hours + ' hours a week, posting on ' +
          [yt ? 'YouTube' : '', tt ? 'TikTok' : '', ig ? 'Instagram' : ''].filter(Boolean).join(' + ') +
          '. Goal: ' + GOAL[goal] + '. Change any answer and the plan updates — nothing is stored.';
      }
      if (title) title.textContent = 'Your ' + hours + '-hour week';

      if (prompt) {
        prompt.value =
          'You are my creator workflow coach. This is my weekly plan.\n\n' +
          'Niche: ' + NICHE[niche] + '\n' +
          'Platforms: ' + [yt ? 'YouTube' : '', tt ? 'TikTok' : '', ig ? 'Instagram' : ''].filter(Boolean).join(', ') + '\n' +
          'Hours per week: ' + hours + '\n' +
          'My 90-day goal: ' + GOAL[goal] + '\n\n' +
          'My week:\n' + rows.map((r) => '- ' + r[0] + ' · ' + r[1] + ' · ' + r[2]).join('\n') + '\n\n' +
          'Give me: 1) the three titles I should plan this week for this goal, 2) a three-line hook for the first one, ' +
          '3) the one task in this plan to cut first, and 4) the three numbers I should read on Sunday.';
      }
    };

    form.addEventListener('submit', (e) => { e.preventDefault(); build(); });
    form.addEventListener('change', build);
    build();
  };

  const initAds = () => {
    const clientOk = /^ca-pub-\d{10,20}$/.test(ADSENSE_CLIENT);
    const slotOk = /^\d{6,20}$/.test(ADSENSE_SLOT);
    const inArtOk = /^\d{6,20}$/.test(ADSENSE_INARTICLE);
    if (!clientOk) return;

    const build = (host, slot, inArticle, format) => {
      if (!host || !slot) return;
      host.textContent = '';
      host.classList.add('ad-slot--live');
      const ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.dataset.adClient = ADSENSE_CLIENT;
      ins.dataset.adSlot = slot;
      if (inArticle) {
        ins.style.textAlign = 'center';
        ins.dataset.adLayout = 'in-article';
        ins.dataset.adFormat = 'fluid';
      } else if (format && format !== 'auto') {
        ins.dataset.adFormat = format;
      } else {
        ins.dataset.adFormat = 'auto';
        ins.dataset.fullWidthResponsive = 'true';
      }
      host.appendChild(ins);
      const ads = (window.adsbygoogle = window.adsbygoogle || []);
      /* until the reader allows ad cookies — and always while they have not,
         the consent mode in the page head having started them off in the EEA
         and the UK — the unit asks for a non-personalised ad */
      try {
        const choice = localStorage.getItem('tm_consent') || '';
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        const inEea = /^(Europe\/|Atlantic\/(Canary|Madeira|Faroe|Azores)|Africa\/Ceuta|Arctic\/Longyearbyen|Asia\/Nicosia)/.test(zone);
        if (choice === 'essential' || (inEea && choice !== 'all')) ads.requestNonPersonalizedAds = 1;
      } catch (err) { /* the consent mode default in the head still applies */ }
      ads.push({});
    };

    const watch = (host, slot, inArticle, format) => {
      if (!host || !slot) return;
      let done = false;
      const go = () => { if (done) return; done = true; build(host, slot, inArticle, format); };
      if (!('IntersectionObserver' in window)) { go(); return; }
      const io = new IntersectionObserver((entries, obs) => {
        if (entries.some((e) => e.isIntersecting)) { obs.disconnect(); go(); }
      }, { rootMargin: '250px 0px', threshold: 0.01 });
      io.observe(host);
    };

    /* 1. every ad box already in the page */
    $$('.ad-slot').forEach((box) => {
      const inArticle = box.dataset.adLayout === 'in-article';
      watch(box, inArticle ? ADSENSE_INARTICLE : ADSENSE_SLOT, inArticle);
    });

    /* 2. the top banner and the sidebar, the way a news page opens: a
       responsive unit right under the header above the title, and a sticky
       300×600 column beside the text on a wide screen. No fixed overlays: an
       ad the reader cannot scroll past is the one AdSense flags as intrusive */
    const page = document.body.dataset.page || '';
    const mainEl = $('main') || document.getElementById('main');
    /* pages with no content of their own carry no ads: the legal pages, the
       404, the links list, an embed, the couples app screen and search (whose
       results can be empty) */
    const SKIP_TOP = ['privacy', 'terms', 'contact', 'not-found', 'links', 'embed', 'search', 'web', 'love', 'offline'];
    if (slotOk && mainEl && !SKIP_TOP.includes(page) && !document.body.classList.contains('is-embed')) {
      const top = document.createElement('aside');
      top.className = 'ad-slot ad-top';
      top.setAttribute('aria-label', 'Advertisement');
      top.textContent = 'Advertisement';
      mainEl.insertBefore(top, mainEl.firstChild);
      watch(top, ADSENSE_SLOT, false);
    }
    /* every page type that gets the sticky column beside its text: the long
       reads, the calculators (the pages people came to use), the news lists
       and the dancehall timeline. Story pages and the two chart pages carry
       their own column in the markup, so the guard below leaves them alone */
    const SIDE_PAGES = [
      'guide', 'report', 'answers', 'about', 'editorial', 'methodology', 'academy', 'university',
      'resources', 'cases', 'earnings', 'sponsorship', 'engagement', 'forexrisk', 'tax', 'invoice',
      'ratecard', 'mediakit', 'pitch', 'pitchtracker', 'calendar', 'checklist', 'downloader', 'speed', 'ai',
      'news', 'news-category', 'dancehall'
    ];
    if (slotOk && SIDE_PAGES.includes(page) && !$('.post-layout')) {
      const firstArt = $('.article');
      const wrapEl = firstArt ? firstArt.closest('.wrap') : null;
      if (wrapEl) {
        wrapEl.classList.add('guide-layout');
        const side = document.createElement('aside');
        side.className = 'post-side';
        side.setAttribute('aria-label', 'Advertisement');
        const sideBox = document.createElement('div');
        sideBox.className = 'ad-slot post-side-ad';
        sideBox.textContent = 'Advertisement';
        side.appendChild(sideBox);
        wrapEl.appendChild(side);
        watch(sideBox, ADSENSE_SLOT, false, 'vertical');
      }
    }

    /* 3. inside the reading: an in-article unit two paragraphs in, a second
       one seven paragraphs later on a long piece, and an end unit on a page
       that carries no box at all. Four boxes is the ceiling on any page, so
       the ads never outnumber the content. No ads on privacy, terms, contact,
       search, the couples app, the offline page, an error page, the links list
       or an embed: pages with little of their own to put an ad beside. */
    const art = $('.article');
    const NO_INARTICLE = ['privacy', 'terms', 'contact', 'search', 'love', 'offline', 'not-found', 'links', 'embed', 'web'];
    if (!art || NO_INARTICLE.includes(page)) return;
    const paras = Array.from(art.children).filter((el) => el.tagName === 'P');
    const MAX_BOXES = 4;
    let boxes = $$('.ad-slot').length;
    const addInArticle = (afterEl) => {
      if (!inArtOk || !afterEl || boxes >= MAX_BOXES) return;
      const box = document.createElement('aside');
      box.className = 'ad-slot';
      box.dataset.adLayout = 'in-article';
      box.setAttribute('aria-label', 'Advertisement');
      afterEl.after(box);
      boxes += 1;
      watch(box, ADSENSE_INARTICLE, true);
    };
    if (paras.length >= 4) addInArticle(paras[1]);
    if (paras.length >= 8) addInArticle(paras[5]);
    if (slotOk && boxes === 0 && paras.length >= 3) {
      const box = document.createElement('aside');
      box.className = 'ad-slot';
      box.setAttribute('aria-label', 'Advertisement');
      art.appendChild(box);
      boxes += 1;
      watch(box, ADSENSE_SLOT, false);
    }

    /* 4. the guides hub: one responsive unit above the CTA band */
    const band = $('.cta-band');
    if (slotOk && band && band.parentNode && boxes === 0) {
      const box = document.createElement('aside');
      box.className = 'ad-slot';
      box.setAttribute('aria-label', 'Advertisement');
      band.parentNode.insertBefore(box, band);
      watch(box, ADSENSE_SLOT, false);
    }
  };

  /* ---------------- language: Google Translate, loaded on demand ---------------- */
  const initTranslate = () => {
    const KEY = 'tm_lang';
    const LANGS = [
      ['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['pt', 'Português'],
      ['ht', 'Kreyòl Ayisyen'], ['ar', 'العربية'], ['de', 'Deutsch'], ['it', 'Italiano'],
      ['nl', 'Nederlands'], ['hi', 'हिन्दी'], ['ja', '日本語'], ['zh-CN', '中文'], ['ko', '한국어']
    ];
    let saved = null;
    try { saved = localStorage.getItem(KEY) || null; } catch (e) { /* ignore */ }

    const ensureHost = () => {
      if ($('#google_translate_element')) return;
      const d = document.createElement('div');
      d.id = 'google_translate_element';
      d.setAttribute('aria-hidden', 'true');
      document.body.appendChild(d);
    };

    const setCookie = (lang) => {
      const v = lang === 'en' ? '' : '/en/' + lang;
      const host = location.hostname;
      const bits = host.split('.');
      const domains = [host];
      if (bits.length > 2) domains.push('.' + bits.slice(-2).join('.'));
      document.cookie = 'googtrans=' + v + '; path=/';
      domains.forEach((d) => {
        document.cookie = 'googtrans=' + v + '; domain=' + d + '; path=/';
        /* switching back to English: also expire any Google Translate cookie left on these domains */
        if (lang === 'en') {
          document.cookie = 'googtrans=; domain=' + d + '; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0';
        }
      });
    };

    const loadWidget = () => new Promise((resolve) => {
      if (window.google && window.google.translate) { ensureHost(); resolve(); return; }
      let done = false;
      const finish = () => { if (done) return; done = true; ensureHost(); resolve(); };
      window.googleTranslateElementInit = () => {
        try {
          ensureHost();
          new window.google.translate.TranslateElement({ pageLanguage: 'en', autoDisplay: false }, 'google_translate_element');
        } catch (e) { /* ignore */ }
        finish();
      };
      if (!$('script[data-gt]')) {
        const s = document.createElement('script');
        s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
        s.async = true;
        s.dataset.gt = '';
        s.onerror = finish;
        document.body.appendChild(s);
      }
      setTimeout(finish, 7000);
    });

    const applyLang = (lang, remember) => {
      if (remember) {
        try { localStorage.setItem(KEY, lang); } catch (e) { /* ignore */ }
        try {
          const p = new URLSearchParams(location.search);
          if (p.has('lang')) {
            p.delete('lang');
            const q = p.toString();
            history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
          }
        } catch (e) { /* ignore */ }
      }
      document.documentElement.lang = lang;
      setCookie(lang);
      if (lang === 'en') { location.reload(); return; }
      loadWidget().then(() => {
        let tries = 0;
        const pick = () => {
          const combo = document.querySelector('.goog-te-combo');
          if (combo) {
            combo.value = lang;
            combo.dispatchEvent(new Event('change'));
            return;
          }
          tries += 1;
          if (tries < 45) setTimeout(pick, 150);
        };
        pick();
      });
    };

    /* match a browser language or ?lang=xx to one of the languages the site carries */
    const normalize = (code) => {
      const c = String(code || '').toLowerCase().replace('_', '-');
      if (!c) return '';
      if (c === 'en' || c.indexOf('en-') === 0) return 'en';
      if (c.indexOf('zh') === 0) return 'zh-CN';
      const exact = LANGS.find(([k]) => k.toLowerCase() === c);
      if (exact) return exact[0];
      const base = c.split('-')[0];
      const byBase = LANGS.find(([k]) => k.toLowerCase().split('-')[0] === base);
      return byBase ? byBase[0] : '';
    };
    const detectLang = () => {
      /* only the browser's first language counts — a second one is not a preference */
      const list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ''];
      const hit = normalize(list[0]);
      return hit && hit !== 'en' ? hit : '';
    };
    let query = '';
    try { query = normalize(new URLSearchParams(location.search).get('lang') || ''); } catch (e) { query = ''; }
    const target = query || saved || detectLang() || 'en';

    /* a visible Translate button in the header, with the languages in a menu */
    const wrap = document.createElement('div');
    wrap.className = 'lang';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lang-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'lang-menu');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.6 2.8 4 6 4 9s-1.4 6.2-4 9c-2.6-2.8-4-6-4-9s1.4-6.2 4-9z"/></svg><span>Translate</span>';
    const menu = document.createElement('div');
    menu.className = 'lang-menu';
    menu.id = 'lang-menu';
    menu.hidden = true;
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Translate this page');
    const mark = (code) => {
      Array.from(menu.querySelectorAll('[data-lang]')).forEach((b) => {
        b.setAttribute('aria-checked', String(b.getAttribute('data-lang') === code));
      });
    };
    LANGS.forEach(([code, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lang-opt notranslate';
      b.setAttribute('translate', 'no');
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('data-lang', code);
      b.setAttribute('aria-checked', String(code === target));
      b.textContent = label;
      b.addEventListener('click', () => {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        mark(code);
        applyLang(code, true);
      });
      menu.appendChild(b);
    });
    btn.addEventListener('click', () => {
      const showing = menu.hidden;
      menu.hidden = !showing;
      btn.setAttribute('aria-expanded', String(showing));
      if (showing) {
        const cur = menu.querySelector('[aria-checked="true"]') || menu.querySelector('[data-lang]');
        if (cur) cur.focus();
      }
    });
    document.addEventListener('click', (e) => {
      if (menu.hidden) return;
      if (wrap.contains(e.target)) return;
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
      }
    });
    wrap.appendChild(btn);
    wrap.appendChild(menu);

    const header = $('.header-inner');
    if (header) header.insertBefore(wrap, header.querySelector('.nav-toggle'));

    /* auto: show the page in the visitor's own language on their first visit */
    if (target && target !== 'en') {
      applyLang(target, !!query);
    } else if (query === 'en' || saved === 'en') {
      try { localStorage.setItem(KEY, 'en'); } catch (e) { /* ignore */ }
      setCookie('en');
    }
  };

  /* ---------------- tool: forex risk calculator ---------------- */
  const initForexRisk = () => {
    const form = $('#fxr-form');
    if (!form) return;
    const colA = {
      pair: $('#fxr-pair'), bal: $('#fxr-bal'), risk: $('#fxr-risk-pct'),
      entry: $('#fxr-entry'), stop: $('#fxr-stop'), target: $('#fxr-target'),
      target2: $('#fxr-target2'), share: $('#fxr-share'), spread: $('#fxr-spread')
    };
    const colB = {
      pair: $('#fxr-b-pair'), bal: $('#fxr-b-bal'), risk: $('#fxr-b-risk-pct'),
      entry: $('#fxr-b-entry'), stop: $('#fxr-b-stop'), target: $('#fxr-b-target'),
      target2: $('#fxr-b-target2'), share: $('#fxr-b-share')
    };
    const cmpBtn = $('#fxr-cmp-btn'), colsEl = $('#fxr-cols'), colBEl = $('#fxr-col-b');
    const colATitle = $('#fxr-col-a-title'), cmpCard = $('#fxr-cmp'), cmpTable = $('#fxr-cmp-table');
    const outRisk = $('#fxr-out-risk'), outSub = $('#fxr-out-sub'), outStop = $('#fxr-out-stop');
    const outPip = $('#fxr-out-pip'), outSize = $('#fxr-out-size'), outRR = $('#fxr-out-rr');
    const outProfit = $('#fxr-out-profit'), outProfit2 = $('#fxr-out-profit2'), outTotal = $('#fxr-out-total');
    const outBlend = $('#fxr-out-blend'), warnEl = $('#fxr-warn'), ratesEl = $('#fxr-rates'), noteEl = $('#fxr-note');
    const outBE = $('#fxr-out-be'), beNoteEl = $('#fxr-be-note');
    const outSpread = $('#fxr-out-spread'), outCover = $('#fxr-out-cover'), spreadNoteEl = $('#fxr-spread-note');
    const boardLink = $('#fxr-board-link');
    const copyBtn = $('#fxr-copy-btn'), copyMsg = $('#fxr-copy-msg'), copyBox = $('#fxr-copy-box');
    const shareBtn = $('#fxr-share-btn');
    const printBtn = $('#fxr-print-btn'), printText = $('#fxr-print-text');
    const e2El = $('#fxr-entry2'), eShareEl = $('#fxr-entry-share');
    const avgCard = $('#fxr-avg'), avgPrice = $('#fxr-avg-price'), avgSub = $('#fxr-avg-sub');
    const avgStop = $('#fxr-avg-stop'), avgPip = $('#fxr-avg-pip'), avgSize = $('#fxr-avg-size');
    const avgRisk = $('#fxr-avg-risk'), avgRR = $('#fxr-avg-rr'), avgProfit = $('#fxr-avg-profit');
    const avgWarn = $('#fxr-avg-warn');
    let items = [];
    let ratesReady = false;
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const numOf = (el) => {
      if (!el) return NaN;
      const raw = String(el.value ?? '').trim();
      if (!raw) return NaN;
      const v = parseFloat(raw);
      return Number.isFinite(v) && v > 0 ? v : NaN;
    };
    const metaOf = (sym) => {
      const s = String(sym || '');
      if (s === 'DX-Y.NYB') return { index: true, step: 0.01, lot: 0, base: '', quote: '' };
      if (s === 'XAUUSD=X') return { index: false, step: 0.01, lot: 100, base: 'oz', quote: 'USD' };
      const q = /^[A-Z]{3}([A-Z]{3})=X$/.exec(s);
      const b = /^([A-Z]{3})[A-Z]{3}=X$/.exec(s);
      return { index: false, step: /JPY/.test(s) ? 0.01 : 0.0001, lot: 100000, base: b ? b[1] : '', quote: q ? q[1] : 'USD' };
    };
    const priceOf = (sym) => {
      const it = items.find((x) => x.symbol === sym);
      const v = it ? Number(it.price) : NaN;
      return Number.isFinite(v) && v > 0 ? v : NaN;
    };
    const needPair = (ccy) => {
      if (ccy === 'JPY' || ccy === 'CHF' || ccy === 'CAD') return 'USD/' + ccy;
      if (ccy === 'GBP' || ccy === 'AUD' || ccy === 'NZD' || ccy === 'EUR') return ccy + '/USD';
      return '';
    };
    const toUsd = (ccy) => {
      if (ccy === 'USD') return 1;
      if (ccy === 'JPY') { const p = priceOf('USDJPY=X'); return p > 0 ? 1 / p : NaN; }
      if (ccy === 'GBP') return priceOf('GBPUSD=X');
      if (ccy === 'CHF') { const p = priceOf('USDCHF=X'); return p > 0 ? 1 / p : NaN; }
      if (ccy === 'CAD') { const p = priceOf('USDCAD=X'); return p > 0 ? 1 / p : NaN; }
      if (ccy === 'AUD') return priceOf('AUDUSD=X');
      if (ccy === 'NZD') return priceOf('NZDUSD=X');
      if (ccy === 'EUR') return priceOf('EURUSD=X');
      return NaN;
    };
    const usd = (v) => {
      if (!Number.isFinite(v)) return '—';
      try { return (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
      catch (e) { return (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2); }
    };
    const lotsTxt = (v) => {
      try { return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
      catch (e) { return v.toFixed(2); }
    };
    const sizeTxt = (o) => Number.isFinite(o.lots)
      ? lotsTxt(o.lots) + ' lots' + (Number.isFinite(o.units)
        ? ' · ' + (o.m.lot === 100
          ? o.units.toLocaleString('en-US', { maximumFractionDigits: 2 })
          : Math.round(o.units).toLocaleString('en-US')) + (o.m.base ? ' ' + o.m.base : '')
        : '')
      : '—';
    const stopTxt = (o) => Number.isFinite(o.stopPips) ? o.stopPips.toFixed(1) + (o.m.index ? ' points' : ' pips') : '—';
    const pipTxt = (o) => o.m.index ? '—' : (Number.isFinite(o.pipVal) ? usd(o.pipVal) : '—');
    const rrTxt = (o) => Number.isFinite(o.rr) ? '1 : ' + o.rr.toFixed(2) : '—';
    /* break-even win rate from the R:R on show (blended R:R when target 2 is given) */
    const beRR = (o) => {
      if (Number.isFinite(o.blendRR)) return o.blendRR;
      return Number.isFinite(o.rr) ? o.rr : NaN;
    };
    const beWinTxt = (o) => {
      const r = beRR(o);
      if (!(Number.isFinite(r) && r > 0)) return '—';
      const pct = 100 / (1 + r);
      const oneIn = 1 + r;
      const pctS = pct.toFixed(1).replace(/\.0$/, '') + '%';
      const nTxt = Math.abs(oneIn - Math.round(oneIn)) < 0.005 ? String(Math.round(oneIn)) : oneIn.toFixed(2);
      return pctS + ' · about 1 in ' + nTxt + (nTxt === '1' ? ' trade' : ' trades');
    };
    const beWinNote = (o) => {
      const r = beRR(o);
      if (!(Number.isFinite(r) && r > 0) || r >= 1) return '';
      return 'With an R:R under 1:1 the break-even win rate is above 50% — you need to win more trades than you lose just to break even, before costs.';
    };
    const calcCol = (c) => {
      const sym = c.pair ? c.pair.value : 'XAUUSD=X';
      const m = metaOf(sym);
      const bal = numOf(c.bal), rp = numOf(c.risk);
      const e = numOf(c.entry), s = numOf(c.stop), t = numOf(c.target), t2 = numOf(c.target2);
      const hasE = Number.isFinite(e), hasS = Number.isFinite(s), hasT = Number.isFinite(t);
      const hasT2 = Number.isFinite(t2);
      let sharePct = 50;
      if (c.share) {
        const rawShare = String(c.share.value ?? '').trim();
        if (rawShare !== '') {
          const sv = parseFloat(rawShare);
          if (Number.isFinite(sv)) sharePct = Math.max(0, Math.min(100, sv));
        }
      }
      const hasBal = Number.isFinite(bal);
      const riskMoney = hasBal && Number.isFinite(rp) ? bal * rp / 100 : NaN;
      const warns = [];
      if (Number.isFinite(rp) && rp > 100) {
        warns.push('That risk (' + rp + '%) is more than your account balance — lower the risk % so it stays under 100% of the balance.');
      }
      const stopPips = hasE && hasS ? Math.abs(e - s) / m.step : NaN;
      const stopWrong = hasE && hasS && hasT && t !== e && ((t > e && s >= e) || (t < e && s <= e));
      if (stopWrong) {
        warns.push(t > e
          ? 'Your stop-loss is above your entry, but your target is above it too — this is a long, so the stop-loss belongs below entry.'
          : 'Your stop-loss is below your entry, but your target is below it too — this is a short, so the stop-loss belongs above entry.');
      } else if (hasE && hasS && s === e) {
        warns.push('Your stop-loss is the same as your entry, so there is no stop distance to size the trade.');
      }
      const pvQuote = m.index ? NaN : m.step * m.lot;
      const conv = m.index ? NaN : toUsd(m.quote);
      const pipVal = Number.isFinite(conv) ? pvQuote * conv : NaN;
      const targetPips = hasE && hasT ? Math.abs(t - e) / m.step : NaN;
      const long = hasE && hasT && t !== e ? t > e : 0;
      const t2Beyond = hasT2 && long !== 0 && (long ? t2 > t : t2 < t);
      if (hasT2 && long !== 0 && !t2Beyond) {
        warns.push(long
          ? 'Target 2 is not beyond target 1 in the trade\'s direction — this is a long, so target 2 belongs above target 1.'
          : 'Target 2 is not beyond target 1 in the trade\'s direction — this is a short, so target 2 belongs below target 1.');
      }
      const target2Pips = t2Beyond ? Math.abs(t2 - e) / m.step : NaN;
      let lots = NaN;
      if (!stopWrong && Number.isFinite(riskMoney) && riskMoney > 0 && Number.isFinite(stopPips) && stopPips > 0 && Number.isFinite(pipVal) && pipVal > 0) {
        lots = riskMoney / (stopPips * pipVal);
      }
      const units = Number.isFinite(lots) && m.lot > 0 ? lots * m.lot : NaN;
      const rr = !stopWrong && hasE && hasS && hasT && t !== e && Number.isFinite(stopPips) && stopPips > 0 ? targetPips / stopPips : NaN;
      const profit = !stopWrong && Number.isFinite(lots) && hasE && hasT && t !== e && Number.isFinite(pipVal) ? lots * targetPips * pipVal : NaN;
      const share1 = sharePct / 100;
      const split = t2Beyond && !stopWrong && Number.isFinite(profit);
      const profit1 = split ? profit * share1 : profit;
      const profit2 = split && Number.isFinite(lots) && Number.isFinite(pipVal) ? lots * target2Pips * pipVal * (1 - share1) : NaN;
      const totalProfit = split && Number.isFinite(profit1) && Number.isFinite(profit2) ? profit1 + profit2 : NaN;
      const blendRR = split && Number.isFinite(rr) && Number.isFinite(target2Pips) && Number.isFinite(stopPips) && stopPips > 0
        ? (targetPips * share1 + target2Pips * (1 - share1)) / stopPips
        : NaN;
      /* optional spread: what it costs in money at the position size, and the move needed to cover it */
      const spreadPips = c.spread ? numOf(c.spread) : NaN;
      const spreadCost = !m.index && Number.isFinite(spreadPips) && Number.isFinite(pipVal) && Number.isFinite(lots)
        ? spreadPips * pipVal * lots
        : NaN;
      return {
        sym: sym, m: m, bal: bal, rp: rp, hasBal: hasBal, e: e, s: s, t: t, t2: t2,
        hasE: hasE, hasS: hasS, hasT: hasT, hasT2: hasT2, riskMoney: riskMoney, warns: warns,
        stopPips: stopPips, stopWrong: stopWrong, pipVal: pipVal, lots: lots, units: units,
        rr: rr, profit: profit, profit1: profit1, profit2: profit2, totalProfit: totalProfit,
        blendRR: blendRR, long: long, sharePct: sharePct,
        spreadPips: spreadPips, spreadCost: spreadCost
      };
    };
    const renderCmp = (on, A) => {
      if (!cmpCard || !cmpTable) return;
      cmpCard.hidden = !on;
      if (!on) return;
      const B = calcCol(colB);
      cmpTable.textContent = '';
      const perA = Number.isFinite(A.rr) && A.riskMoney > 0 ? A.rr / A.riskMoney : NaN;
      const perB = Number.isFinite(B.rr) && B.riskMoney > 0 ? B.rr / B.riskMoney : NaN;
      const head = document.createElement('div');
      head.className = 'fxr-cmp-row is-head';
      const h0 = document.createElement('span');
      h0.className = 'fxr-cmp-k';
      h0.textContent = 'Side by side';
      const hA = document.createElement('span');
      hA.className = 'fxr-cmp-v' + (Number.isFinite(perA) && Number.isFinite(perB) && perA > perB ? ' is-better' : '');
      hA.textContent = 'Trade A';
      const hB = document.createElement('span');
      hB.className = 'fxr-cmp-v' + (Number.isFinite(perA) && Number.isFinite(perB) && perB > perA ? ' is-better' : '');
      hB.textContent = 'Trade B';
      head.appendChild(h0);
      head.appendChild(hA);
      head.appendChild(hB);
      cmpTable.appendChild(head);
      const rows = [
        ['Money at risk', Number.isFinite(A.riskMoney) ? usd(A.riskMoney) : '—', Number.isFinite(B.riskMoney) ? usd(B.riskMoney) : '—', false],
        ['Stop distance', stopTxt(A), stopTxt(B), false],
        ['Pip value', pipTxt(A), pipTxt(B), false],
        ['Position size', sizeTxt(A), sizeTxt(B), false],
        ['R:R', rrTxt(A), rrTxt(B), false],
        ['Profit at target', Number.isFinite(A.profit1) ? usd(A.profit1) : '—', Number.isFinite(B.profit1) ? usd(B.profit1) : '—', false],
        ['R:R per $ risked', Number.isFinite(perA) ? perA.toFixed(4) : '—', Number.isFinite(perB) ? perB.toFixed(4) : '—', true]
      ];
      rows.forEach((r) => {
        const row = document.createElement('div');
        row.className = 'fxr-cmp-row';
        const k = document.createElement('span');
        k.className = 'fxr-cmp-k';
        k.textContent = r[0];
        const a = document.createElement('span');
        a.className = 'fxr-cmp-v';
        a.textContent = r[1];
        const b = document.createElement('span');
        b.className = 'fxr-cmp-v';
        b.textContent = r[2];
        if (r[3] && Number.isFinite(perA) && Number.isFinite(perB) && perA !== perB) {
          if (perA > perB) a.className += ' is-better';
          else b.className += ' is-better';
        }
        row.appendChild(k);
        row.appendChild(a);
        row.appendChild(b);
        cmpTable.appendChild(row);
      });
    };
    /* averaged entry: optional second entry and the share taken at entry 1 */
    const avgOf = (A) => {
      const e2 = numOf(e2El);
      if (!Number.isFinite(e2)) return null;
      let sharePct = 50;
      if (eShareEl) {
        const raw = String(eShareEl.value ?? '').trim();
        if (raw !== '') {
          const sv = parseFloat(raw);
          if (Number.isFinite(sv)) sharePct = Math.max(0, Math.min(100, sv));
        }
      }
      if (!Number.isFinite(A.e)) return { e2: e2, sharePct: sharePct, hasAvg: false, warns: [] };
      const share1 = sharePct / 100;
      const avg = share1 * A.e + (1 - share1) * e2;
      const m = A.m;
      const s = A.s, t = A.t;
      const hasS = A.hasS, hasT = A.hasT;
      const long = hasT && t !== avg ? (t > avg ? 1 : -1) : 0;
      const bothWrong = hasS && ((long > 0 && A.e <= s && e2 <= s) || (long < 0 && A.e >= s && e2 >= s));
      const stopWrongAvg = hasS && long !== 0 && ((long > 0 && s >= avg) || (long < 0 && s <= avg));
      const warns = [];
      if (stopWrongAvg) {
        warns.push(long > 0
          ? 'Your stop-loss is on the wrong side of your averaged entry — this is a long, so the stop-loss belongs below the average entry.'
          : 'Your stop-loss is on the wrong side of your averaged entry — this is a short, so the stop-loss belongs above the average entry.');
      } else if (hasS && s === avg) {
        warns.push('Your stop-loss is the same as your averaged entry, so there is no stop distance to size the trade.');
      }
      if (bothWrong) {
        warns.push(long > 0
          ? 'Both entries are on the wrong side of your stop-loss — this is a long, so the stop-loss belongs below both entries.'
          : 'Both entries are on the wrong side of your stop-loss — this is a short, so the stop-loss belongs above both entries.');
      }
      const stopPips = hasS ? Math.abs(avg - s) / m.step : NaN;
      const pipVal = A.pipVal;
      const riskMoney = A.riskMoney;
      const valid = !stopWrongAvg && !bothWrong && Number.isFinite(stopPips) && stopPips > 0;
      let lots = NaN;
      if (valid && Number.isFinite(riskMoney) && riskMoney > 0 && Number.isFinite(pipVal) && pipVal > 0) {
        lots = riskMoney / (stopPips * pipVal);
      }
      const units = Number.isFinite(lots) && m.lot > 0 ? lots * m.lot : NaN;
      const targetPips = hasT && t !== avg ? Math.abs(t - avg) / m.step : NaN;
      const rr = valid && Number.isFinite(targetPips) && targetPips > 0 ? targetPips / stopPips : NaN;
      const profit = valid && Number.isFinite(lots) && Number.isFinite(targetPips) && Number.isFinite(pipVal) ? lots * targetPips * pipVal : NaN;
      return {
        e2: e2, sharePct: sharePct, hasAvg: true, avg: avg, m: m,
        stopPips: stopPips, pipVal: pipVal, riskMoney: riskMoney,
        lots: lots, units: units, rr: rr, profit: profit, warns: warns
      };
    };
    const renderAvg = (A) => {
      if (!avgCard) return;
      const av = avgOf(A);
      avgCard.hidden = !av;
      if (!av) return;
      const setAll = (t) => {
        setTxt(avgStop, t);
        setTxt(avgPip, t);
        setTxt(avgSize, t);
        setTxt(avgRisk, t);
        setTxt(avgRR, t);
        setTxt(avgProfit, t);
      };
      if (!av.hasAvg) {
        setTxt(avgPrice, '—');
        setTxt(avgSub, 'Enter entry 1 and entry 2 to see the averaged trade');
        setAll('—');
        setTxt(avgWarn, '');
        return;
      }
      const shareTxt = (v) => String(Math.round(v * 100) / 100);
      setTxt(avgPrice, priceTxt(av.avg, A));
      setTxt(avgSub, shareTxt(av.sharePct) + '% at ' + priceTxt(A.e, A) + ' · ' + shareTxt(100 - av.sharePct) + '% at ' + priceTxt(av.e2, A));
      setTxt(avgStop, stopTxt({ stopPips: av.stopPips, m: av.m }));
      setTxt(avgPip, pipTxt(A));
      setTxt(avgSize, sizeTxt({ lots: av.lots, units: av.units, m: av.m }));
      setTxt(avgRisk, Number.isFinite(av.riskMoney) ? usd(av.riskMoney) : '—');
      setTxt(avgRR, Number.isFinite(av.rr) ? '1 : ' + av.rr.toFixed(2) : '—');
      setTxt(avgProfit, Number.isFinite(av.profit) ? usd(av.profit) : '—');
      setTxt(avgWarn, av.warns.join(' '));
    };
    const calc = () => {
      const A = calcCol(colA);
      const sym = A.sym, m = A.m, e = A.e, s = A.s, t = A.t;
      const hasE = A.hasE, hasS = A.hasS, hasT = A.hasT, hasBal = A.hasBal;
      const rp = A.rp, riskMoney = A.riskMoney, warns = A.warns.slice();
      const stopPips = A.stopPips, pipVal = A.pipVal, lots = A.lots, rr = A.rr, long = A.long;
      setTxt(outRisk, Number.isFinite(riskMoney) ? usd(riskMoney) : '—');
      setTxt(outSub, Number.isFinite(riskMoney)
        ? Number.isFinite(rp) && hasBal
          ? (String(Math.round(rp * 100) / 100)) + '% of ' + usd(A.bal)
          : 'of your account balance'
        : 'Enter your balance and risk % to see the money at risk');
      setTxt(outStop, stopTxt(A));
      setTxt(outPip, pipTxt(A));
      setTxt(outSize, sizeTxt(A));
      setTxt(outRR, rrTxt(A));
      setTxt(outBE, beWinTxt(A));
      setTxt(beNoteEl, beWinNote(A));
      setTxt(outProfit, Number.isFinite(A.profit1) ? usd(A.profit1) : '—');
      setTxt(outProfit2, Number.isFinite(A.profit2) ? usd(A.profit2) : '—');
      setTxt(outTotal, Number.isFinite(A.totalProfit) ? usd(A.totalProfit) : '—');
      setTxt(outBlend, Number.isFinite(A.blendRR) ? '1 : ' + A.blendRR.toFixed(2) : '—');
      setTxt(outSpread, Number.isFinite(A.spreadCost) ? usd(A.spreadCost) : '—');
      setTxt(outCover, Number.isFinite(A.spreadPips)
        ? A.spreadPips.toFixed(1) + (m.index ? ' index points' : ' pips')
        : '—');
      let spreadNote = '';
      if (Number.isFinite(A.spreadPips)) {
        if (m.index) {
          spreadNote = 'DXY is an index and has no pip value, so the spread cost in money is not shown — the move to cover the spread is in index points.';
        } else if (!Number.isFinite(A.spreadCost)) {
          spreadNote = 'The spread cost in money is shown once the pip value and position size can be worked out.';
        }
      }
      setTxt(spreadNoteEl, spreadNote);
      setTxt(warnEl, warns.join(' '));
      if (boardLink) {
        const qs = new URLSearchParams();
        qs.set('symbol', sym === 'DX-Y.NYB' ? 'DXY' : sym.replace(/=X$/, ''));
        if (long !== 0) qs.set('dir', long ? 'long' : 'short');
        if (hasE) qs.set('entry', String(Math.round(e * 1e6) / 1e6));
        if (hasS) qs.set('stop', String(Math.round(s * 1e6) / 1e6));
        if (hasT) qs.set('tp1', String(Math.round(t * 1e6) / 1e6));
        boardLink.href = '../forex/?' + qs.toString();
      }
      let note = '';
      if (ratesReady) {
        if (m.index) {
          note = 'DXY is an index: the stop distance is in index points, and it has no pip value, lot size or profit at target.';
        } else if (!Number.isFinite(pipVal)) {
          const np = needPair(m.quote);
          note = np
            ? 'The ' + np + ' rate is not on the board right now, so the pip value and position size cannot be shown.'
            : 'The rate needed for this pair is not on the board right now, so the pip value and position size cannot be shown.';
        }
      }
      setTxt(noteEl, note);
      renderAvg(A);
      if (copyMsg && copyMsg.textContent) { setTxt(copyMsg, ''); copyMsg.className = 'fxr-copy-msg'; }
      if (copyBox && !copyBox.hidden) copyBox.hidden = true;
      /* the printed sheet carries the same plain-text plan as Copy trade plan */
      if (printText) { const t = planText(); if (printText.textContent !== t) printText.textContent = t; }
      renderCmp(!!(cmpBtn && cmpBtn.getAttribute('aria-pressed') === 'true'), A);
    };
    const priceTxt = (v, o) => {
      if (!Number.isFinite(v)) return '—';
      const sym = String(o.sym || '');
      const d = o.m.index || sym === 'XAUUSD=X' ? 2 : (/JPY/.test(sym) ? 3 : 4);
      try { return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
      catch (e) { return v.toFixed(d); }
    };
    const planText = () => {
      const o = calcCol(colA);
      let pairName = o.sym;
      if (colA.pair && colA.pair.selectedOptions && colA.pair.selectedOptions[0]) pairName = colA.pair.selectedOptions[0].textContent;
      const lines = [];
      lines.push('Tube Media — trade plan');
      lines.push('Pair: ' + pairName);
      lines.push('Direction: ' + (o.long === 1 ? 'Long' : o.long === -1 ? 'Short' : '—'));
      lines.push('Entry: ' + priceTxt(o.e, o));
      lines.push('Stop-loss: ' + priceTxt(o.s, o));
      lines.push('Target 1: ' + priceTxt(o.t, o));
      if (o.hasT2) lines.push('Target 2: ' + priceTxt(o.t2, o));
      lines.push('Money at risk: ' + (Number.isFinite(o.riskMoney) ? usd(o.riskMoney) : '—'));
      lines.push('Position size: ' + sizeTxt(o));
      lines.push('R:R: ' + rrTxt(o));
      const split = Number.isFinite(o.profit2) && Number.isFinite(o.totalProfit) && Number.isFinite(o.blendRR);
      if (split) {
        lines.push('Share closed at target 1: ' + String(Math.round(o.sharePct * 100) / 100) + '%');
        lines.push('Profit at target 1: ' + (Number.isFinite(o.profit1) ? usd(o.profit1) : '—'));
        lines.push('Profit at target 2: ' + usd(o.profit2));
        lines.push('Blended total profit: ' + usd(o.totalProfit));
        lines.push('Blended R:R: 1 : ' + o.blendRR.toFixed(2));
      } else {
        lines.push('Profit at target: ' + (Number.isFinite(o.profit1) ? usd(o.profit1) : '—'));
      }
      const av = avgOf(o);
      if (av && av.hasAvg) {
        const shareTxt = (v) => String(Math.round(v * 100) / 100);
        lines.push('');
        lines.push('Averaged entry (' + shareTxt(av.sharePct) + '% at entry 1 · ' + shareTxt(100 - av.sharePct) + '% at entry 2)');
        lines.push('Entry 2: ' + priceTxt(av.e2, o));
        lines.push('Averaged entry: ' + priceTxt(av.avg, o));
        lines.push('Stop distance: ' + stopTxt({ stopPips: av.stopPips, m: av.m }));
        lines.push('Pip value: ' + pipTxt(o));
        lines.push('Position size: ' + sizeTxt({ lots: av.lots, units: av.units, m: av.m }));
        lines.push('Money at risk: ' + (Number.isFinite(av.riskMoney) ? usd(av.riskMoney) : '—'));
        lines.push('R:R: ' + (Number.isFinite(av.rr) ? '1 : ' + av.rr.toFixed(2) : '—'));
        lines.push('Profit at target: ' + (Number.isFinite(av.profit) ? usd(av.profit) : '—'));
        if (av.warns.length) lines.push('Warning: ' + av.warns.join(' '));
      }
      lines.push('Estimates for planning only, not financial advice.');
      return lines.join('\n');
    };
    const showPlanBox = (text, what) => {
      if (copyBox) {
        copyBox.value = text;
        copyBox.hidden = false;
        try { copyBox.focus(); copyBox.select(); } catch (e) { /* ignore */ }
      }
      if (copyMsg) {
        copyMsg.textContent = 'Clipboard is blocked here — the ' + (what || 'plan') + ' text is in the box below; select it and copy.';
        copyMsg.className = 'fxr-copy-msg is-bad';
      }
    };
    const copyPlan = () => {
      const text = planText();
      if (copyBox) copyBox.hidden = true;
      if (copyMsg) { copyMsg.textContent = ''; copyMsg.className = 'fxr-copy-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (copyMsg) {
                copyMsg.textContent = 'Trade plan copied to the clipboard.';
                copyMsg.className = 'fxr-copy-msg';
              }
            }, () => { showPlanBox(text); });
          } else if (copyMsg) {
            copyMsg.textContent = 'Trade plan copied to the clipboard.';
            copyMsg.className = 'fxr-copy-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showPlanBox(text);
    };
    if (copyBtn) copyBtn.addEventListener('click', copyPlan);
    if (printBtn) printBtn.addEventListener('click', () => {
      if (printText) printText.textContent = planText();
      try { window.print(); } catch (e) { /* ignore */ }
    });
    /* a link back to this page carrying the trade's numbers */
    const shareLink = () => {
      const qs = new URLSearchParams();
      if (colA.pair) qs.set('pair', colA.pair.value);
      [['balance', colA.bal], ['risk', colA.risk], ['entry', colA.entry], ['entry2', e2El], ['entryShare', eShareEl], ['stop', colA.stop], ['target', colA.target], ['target2', colA.target2], ['share', colA.share], ['spread', colA.spread]].forEach((p) => {
        const el = p[1];
        if (!el) return;
        const raw = String(el.value ?? '').trim();
        if (raw === '') return;
        const v = parseFloat(raw);
        if (Number.isFinite(v)) qs.set(p[0], raw);
      });
      return location.origin + location.pathname + '?' + qs.toString();
    };
    const copyShare = () => {
      const text = shareLink();
      if (copyBox) copyBox.hidden = true;
      if (copyMsg) { copyMsg.textContent = ''; copyMsg.className = 'fxr-copy-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (copyMsg) {
                copyMsg.textContent = 'Share link copied to the clipboard.';
                copyMsg.className = 'fxr-copy-msg';
              }
            }, () => { showPlanBox(text, 'share link'); });
          } else if (copyMsg) {
            copyMsg.textContent = 'Share link copied to the clipboard.';
            copyMsg.className = 'fxr-copy-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showPlanBox(text, 'share link');
    };
    if (shareBtn) shareBtn.addEventListener('click', copyShare);
    const setCmp = (on) => {
      if (cmpBtn) cmpBtn.setAttribute('aria-pressed', String(on));
      if (colBEl) colBEl.hidden = !on;
      if (colATitle) colATitle.hidden = !on;
      if (colsEl) colsEl.classList.toggle('is-cmp', on);
      calc();
    };
    if (cmpBtn) cmpBtn.addEventListener('click', () => { setCmp(cmpBtn.getAttribute('aria-pressed') !== 'true'); });
    const fmtStamp = (ms) => {
      try { return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
      catch (e) { return new Date(ms).toISOString().slice(11, 19); }
    };
    const loadRates = async () => {
      let data = null;
      for (let attempt = 0; attempt < 2 && !data; attempt += 1) {
        if (attempt) await pause(500);
        try {
          const res = await fetch('/api/forex', { cache: 'no-store', headers: { accept: 'application/json' } });
          let body = null;
          try { body = await res.json(); } catch (e) { body = null; }
          if (res.ok && body && Array.isArray(body.items) && body.items.length) {
            data = { items: body.items, at: Number(body.updated) || Date.now(), stale: !!body.stale };
          }
        } catch (e) { /* try the snapshot next */ }
      }
      if (!data) {
        try {
          const res = await fetch('../forex/snapshot.json', { cache: 'no-store', headers: { accept: 'application/json' } });
          if (res.ok) {
            const s = await res.json();
            if (s && Array.isArray(s.items) && s.items.length) {
              data = { items: s.items, at: Number(s.saved) || Date.now(), stale: true };
            }
          }
        } catch (e) { /* nothing on the board */ }
      }
      ratesReady = true;
      if (!data) {
        items = [];
        setTxt(ratesEl, 'The rates are not on the board right now — the pip value and position size cannot be shown.');
      } else {
        items = data.items;
        setTxt(ratesEl, data.stale
          ? 'Saved snapshot from ' + fmtStamp(data.at) + ' — the live feed is not answering right now.'
          : 'Live rates from Yahoo Finance · updated ' + fmtStamp(data.at));
      }
      calc();
    };
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      calc();
      const panel = $('.results-panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    /* a shared link fills the form with the trade's numbers */
    try {
      const q = new URLSearchParams(location.search);
      const qPair = q.get('pair');
      if (qPair && colA.pair && Array.from(colA.pair.options).some((o) => o.value === qPair)) {
        colA.pair.value = qPair;
      }
      [['balance', colA.bal], ['risk', colA.risk], ['entry', colA.entry], ['entry2', e2El], ['entryShare', eShareEl], ['stop', colA.stop], ['target', colA.target], ['target2', colA.target2], ['share', colA.share], ['spread', colA.spread]].forEach((p) => {
        const v = q.get(p[0]);
        if (v == null || !p[1]) return;
        const n = parseFloat(v);
        if (Number.isFinite(n)) p[1].value = String(n);
      });
    } catch (e) { /* ignore a broken link */ }
    calc();
    loadRates();
  };

  /* ---------------- analytics: Google Analytics 4, only when an ID is set ---------------- */
  const initAnalytics = () => {
    /* Paste your GA4 Measurement ID here (Admin → Data streams → Web). Empty = nothing loads. */
    const GA_ID = 'G-0XVHSC1TF9';
    if (!/^G-[A-Za-z0-9]{6,}$/.test(GA_ID)) return;

    const send = (name, params) => {
      if (typeof window.gtag !== 'function') return;
      try { window.gtag('event', name, params || {}); } catch (e) { /* ignore */ }
    };

    const wire = () => {
      $$('form.calc-form').forEach((form) => {
        if (form.dataset.gaWired) return;
        form.dataset.gaWired = '1';
        form.addEventListener('submit', () => {
          send('tool_use', {
            tool: String(form.id || '').replace(/-form$/, '') || (document.body.dataset.page || 'tool'),
            page_path: location.pathname
          });
        });
      });
      document.addEventListener('click', (e) => {
        const t = e.target && e.target.closest ? e.target : null;
        if (!t) return;
        const a = t.closest ? t.closest('a[href]') : null;
        if (a) {
          const href = a.getAttribute('href') || '';
          if (/\.pdf($|[?#])/i.test(href)) {
            send('file_download', { file: href.split('/').pop().replace(/[?#].*$/, ''), page_path: location.pathname });
          } else if (/^https?:/i.test(href)) {
            let host = '';
            try { host = new URL(href, location.href).hostname.replace(/^www\./, ''); } catch (err) { host = ''; }
            if (host && host !== 'youtubemedia.com' && !/\.youtubemedia\.com$/i.test(host)) {
              const kind = /youtube\.com|youtu\.be/i.test(host) ? 'youtube_subscribe'
                : /tiktok\.com|instagram\.com/i.test(host) ? 'social_click'
                : 'outbound_click';
              send(kind, { link_host: host, page_path: location.pathname });
            }
          }
        }
        const copy = t.closest ? t.closest('[data-copy]') : null;
        if (copy) send('copy_template', { page_path: location.pathname });
      }, true);
      send('page_ready', { page: document.body.dataset.page || 'page' });
    };

    const load = () => {
      if (window.__tmGa) return;
      window.__tmGa = true;
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
      document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', GA_ID, { anonymize_ip: true });
      wire();
    };

    /* never compete with the first paint: analytics loads when the page is idle */
    if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 4000 });
    else setTimeout(load, 1600);
  };

  const initEmbed = () => {
    const embedded = /[?&]embed=1\b/.test(location.search);
    if (embedded) document.body.classList.add('is-embed');
    const page = document.body.dataset.page || '';
    if (embedded || TOOLS.indexOf(page) < 0) return;
    const main = document.getElementById('main');
    if (!main) return;
    const file = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
    if (!file) return;
    const sec = document.createElement('section');
    sec.className = 'section';
    sec.innerHTML = '<div class="wrap"><div class="article">'
      + '<h2>Embed this calculator</h2>'
      + '<p>Put this calculator on your own page or in a newsletter: copy the snippet and paste it into your site. It opens the calculator on its own, without the rest of Tube Media around it.</p>'
      + '<div class="field"><label for="embed-code">Embed code</label>'
      + '<textarea id="embed-code" class="tpl" rows="3" readonly></textarea></div>'
      + '<button class="btn btn--sm" type="button" data-copy="#embed-code">Copy embed code</button>'
      + '</div></div>';
    main.appendChild(sec);
    const ta = sec.querySelector('#embed-code');
    if (ta) ta.value = '<iframe src="https://youtubemedia.com/tools/' + file + '?embed=1" title="Tube Media calculator" width="100%" height="760" style="border:0" loading="lazy"></iframe>';
  };

  const initGuideShare = () => {
    if (document.body.dataset.page !== 'guide') return;
    const main = document.getElementById('main');
    if (!main) return;
    const url = location.href.split('#')[0];
    const title = document.title.replace(/\s*[|—]\s*Tube Media\s*$/, '');
    /* the tall 2:3 pin drawn for this guide, when it has one; Pinterest takes
       the page's share image otherwise (each guide here has a pin) */
    const slug = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
    const media = slug
      ? 'https://youtubemedia.com/images/pins/' + slug + '.png'
      : 'https://youtubemedia.com/images/og/tube-media.png';
    const first = document.querySelector('.article-foot a.btn');
    const href = first && first.getAttribute('href') ? first.getAttribute('href') : '';
    const toolSeg = href.split(/[?#]/)[0].split('/').pop().replace(/\.html$/, '');
    const tool = /^[a-z0-9-]+$/i.test(toolSeg) ? toolSeg : 'earnings-calculator';
    const toolName = tool.replace(/-/g, ' ');
    const pin = 'https://www.pinterest.com/pin/create/button/?url=' + encodeURIComponent(url)
      + '&media=' + encodeURIComponent(media) + '&description=' + encodeURIComponent(title);
    const sec = document.createElement('section');
    sec.className = 'section';
    sec.innerHTML = '<div class="wrap"><div class="article">'
      + '<h2>Pin it, or embed the calculator</h2>'
      + '<p>Save this guide to a Pinterest board for the next time you price something, or put the '
      + 'calculator it is built on — the <a href="../tools/' + tool + '">' + toolName + '</a> — on your own page '
      + 'or in a newsletter. The embed opens the calculator on its own, without the rest of Tube Media around it.</p>'
      + '<div class="sky-row"><a class="sky-btn" href="' + pin + '" target="_blank" rel="noopener">Pin this guide on Pinterest</a></div>'
      + '<div class="field"><label for="guide-embed-code">Embed code</label>'
      + '<textarea id="guide-embed-code" class="tpl" rows="3" readonly></textarea></div>'
      + '<button class="btn btn--sm" type="button" id="guide-embed-copy">Copy embed code</button>'
      + '</div></div>';
    main.appendChild(sec);
    const ta = sec.querySelector('#guide-embed-code');
    if (ta) ta.value = '<iframe src="https://youtubemedia.com/tools/' + tool + '?embed=1" title="Tube Media ' + toolName + '" width="100%" height="760" style="border:0" loading="lazy"></iframe>';
    const btn = sec.querySelector('#guide-embed-copy');
    if (btn && ta) {
      btn.addEventListener('click', () => {
        copyText(ta.value).then((ok) => {
          const old = btn.textContent;
          btn.textContent = ok ? 'Copied' : 'Select and copy';
          setTimeout(() => { btn.textContent = old; }, 1600);
        });
      });
    }
  };

  /* ---------------- motion: scroll state, reveal, pointer glow, ripple ---------------- */
  const initMotion = () => {
    const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    /* a publisher's picture can stop answering (hot-link block, moved file):
       when it fails the broken frame goes — a story's figure is hidden, a
       card falls back to its placeholder — so no page shows the dead icon */
    const fixImg = (img) => {
      if (!img || img.tagName !== 'IMG' || img.dataset.imgBroken) return;
      img.dataset.imgBroken = '1';
      const fig = img.closest('.dh-post-fig');
      if (fig) { fig.classList.add('img-broken'); return; }
      img.classList.add('img-broken');
      const holder = img.closest('.dh-thumb, .side-list a, .next-story, .lk-story, .hot-card');
      if (holder) holder.classList.add('img-broken');
    };
    document.addEventListener('error', (e) => { fixImg(e.target); }, true);
    $$('img').forEach((img) => { if (img.complete && img.naturalWidth === 0) fixImg(img); });
    const header = $('.site-header');
    const bar = document.createElement('div');
    bar.className = 'tm-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    /* sections that start below the fold rise in once their top reaches view;
       the check runs on the same scroll frame, so a section is never left hidden
       behind a too-tall intersection ratio */
    const pending = [];
    if (!reduce) {
      $$('main > section').forEach((el) => {
        if (el.classList.contains('hero') || el.classList.contains('page-hero')) return;
        if (el.getBoundingClientRect().top < window.innerHeight) return;
        el.classList.add('reveal');
        pending.push(el);
      });
    }
    const reveal = () => {
      if (!pending.length) return;
      const edge = window.innerHeight * 0.96;
      for (let i = pending.length - 1; i >= 0; i -= 1) {
        if (pending[i].getBoundingClientRect().top < edge) {
          pending[i].classList.add('is-in');
          pending.splice(i, 1);
        }
      }
    };
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY || window.pageYOffset || 0;
        if (header) header.classList.toggle('is-stuck', y > 8);
        const max = document.documentElement.scrollHeight - window.innerHeight;
        bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, Math.max(0, y / max)) : 0).toFixed(3) + ')';
        reveal();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    onScroll();
    /* pages open sooner when the next one is already on its way: a link the
       reader points at or taps is fetched once, quietly, in the background */
    const asked = new Set();
    const warm = (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      let u;
      try { u = new URL(a.getAttribute('href'), location.href); } catch (err) { return; }
      if (u.origin !== location.origin || u.pathname === location.pathname) return;
      if (/\.(pdf|zip|mp3|mp4|webp|png|jpe?g|gif|svg|xml|json|txt|css|js)$/i.test(u.pathname)) return;
      const key = u.pathname + u.search;
      if (asked.has(key) || asked.size >= 8) return;
      asked.add(key);
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = u.href;
      document.head.appendChild(link);
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('pointerdown', warm, { passive: true });
    document.addEventListener('focusin', warm, { passive: true });
    if (reduce) return;
    /* a soft light that follows a mouse across cards and buttons */
    const fine = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    if (fine) {
      let lit = null;
      document.addEventListener('pointermove', (e) => {
        const t = e.target && e.target.closest ? e.target.closest('.card, .btn, .news-card, .hot-card') : null;
        if (t !== lit) {
          if (lit) lit.classList.remove('glow');
          lit = t;
          if (lit) lit.classList.add('glow');
        }
        if (!lit) return;
        const r = lit.getBoundingClientRect();
        lit.style.setProperty('--mx', Math.round(e.clientX - r.left) + 'px');
        lit.style.setProperty('--my', Math.round(e.clientY - r.top) + 'px');
      }, { passive: true });
      document.addEventListener('pointerdown', () => {
        if (lit) { lit.classList.remove('glow'); lit = null; }
      }, { passive: true });
    }
    /* a soft ripple where a button is pressed */
    document.addEventListener('pointerdown', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('.btn') : null;
      if (!b) return;
      const r = b.getBoundingClientRect();
      const size = Math.max(48, Math.round(Math.max(r.width, r.height) * 0.6));
      const s = document.createElement('span');
      s.className = 'ripple';
      s.style.width = size + 'px';
      s.style.height = size + 'px';
      s.style.left = Math.round(e.clientX - r.left - size / 2) + 'px';
      s.style.top = Math.round(e.clientY - r.top - size / 2) + 'px';
      b.appendChild(s);
      setTimeout(() => s.remove(), 560);
    }, { passive: true });
  };

  const initVideoEmbed = () => {
    $$('.yt-embed').forEach((box) => {
      const btn = $('.yt-facade', box);
      if (!btn) return;
      btn.addEventListener('click', () => {
        const id = box.getAttribute('data-id');
        if (!id) return;
        const frame = document.createElement('iframe');
        frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0';
        frame.title = box.getAttribute('data-title') || 'Video';
        frame.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
        frame.setAttribute('allowfullscreen', '');
        frame.setAttribute('loading', 'eager');
        box.classList.add('is-playing');
        box.appendChild(frame);
      }, { once: true });
    });
  };

  const initAlerts = () => {
    const KEY_ON = 'tm_alerts';
    const KEY_SEEN = 'tm_alerts_seen';
    const FEEDS = [
      { file: 'dancehall.json', where: 'Dancehall', url: (it) => 'dancehall/' + (it.post || '').replace(/\.html$/, '') },
      { file: 'news.json', where: 'Creator news', url: (it) => 'news/' + ((it && it.post) || '').replace(/\.html$/, '') }
    ];
    const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
    const at404 = document.body.dataset.page === 'not-found';
    const segs = (location.pathname.endsWith('/') ? location.pathname.slice(0, -1) : location.pathname).split('/').filter(Boolean);
    const depth = location.pathname.endsWith('/') ? segs.length : Math.max(0, segs.length - 1);
    const root = at404 ? '/' : '../'.repeat(depth);
    const here = (rel) => new URL(root + rel, location.href).href;

    const can = 'Notification' in window;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
      || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const standalone = () => {
      try {
        return ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true);
      } catch (e) { return false; }
    };

    let installEvent = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      installEvent = e;
      render();
    });

    let reg = null;
    const worker = () => {
      if (reg) return reg;
      if (!('serviceWorker' in navigator)) return Promise.resolve(null);
      reg = navigator.serviceWorker.register(root + 'sw.js').catch(() => null);
      return reg;
    };
    worker();

    const show = (title, body, rel) => {
      if (!can || Notification.permission !== 'granted') return;
      const opts = { body: body, icon: here('favicon.png'), badge: here('favicon.png'), tag: 'tm-story', data: { url: here(rel) } };
      const plain = () => { try { new Notification(title, opts); } catch (e) { /* nothing more to do */ } };
      if (!('serviceWorker' in navigator)) { plain(); return; }
      navigator.serviceWorker.getRegistration().then((r) => {
        if (r && r.showNotification) r.showNotification(title, opts).catch(plain);
        else plain();
      }).catch(plain);
    };

    /* the feeds carry dates: anything newer than the last story seen pops up,
       capped at three so a busy hour never floods the screen */
    const check = () => {
      if (!can || read(KEY_ON) !== '1' || Notification.permission !== 'granted') return;
      const seen = Date.parse(read(KEY_SEEN) || '') || 0;
      let newest = seen;
      const fresh = [];
      Promise.all(FEEDS.map((feed) => window.fetch(root + feed.file, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null))).then((results) => {
        results.forEach((data, i) => {
          const feed = FEEDS[i];
          const items = data && Array.isArray(data.items) ? data.items : [];
          items.forEach((it) => {
            const t = Date.parse(it.date || '') || 0;
            if (!t) return;
            if (t > newest) newest = t;
            if (t > seen && t > Date.now() - 86400000 * 3) fresh.push({ feed: feed, it: it, t: t });
          });
        });
        if (newest > seen) write(KEY_SEEN, new Date(newest).toISOString());
        fresh.sort((a, b) => b.t - a.t).slice(0, 3).forEach((row) => {
          const title = String(row.it.title || '').replace(/\s+/g, ' ').trim();
          if (!title) return;
          show(title, row.feed.where + (row.it.source ? ' · ' + row.it.source : '') + ' · new to Tube Media', row.feed.url(row.it));
        });
      });
    };

    let poll = 0;
    const pollOn = () => {
      if (poll) return;
      poll = window.setInterval(() => { if (document.visibilityState === 'visible') check(); }, 300000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    };
    if (read(KEY_ON) === '1') { pollOn(); whenIdle(check); }

    const wrap = document.createElement('div');
    wrap.className = 'alerts';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'alerts-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'alerts-panel');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8.4a6 6 0 0 0-12 0c0 5.2-2.2 6.6-2.2 6.6h16.4S18 13.6 18 8.4Z"/><path d="M10.2 19a2 2 0 0 0 3.6 0"/></svg><span>Alerts</span>';

    const panel = document.createElement('div');
    panel.className = 'alerts-panel';
    panel.id = 'alerts-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Alerts and home screen');

    const titleA = document.createElement('h2');
    titleA.textContent = 'Story alerts';
    const status = document.createElement('p');
    const rowA = document.createElement('div');
    rowA.className = 'alerts-actions';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'btn btn--sm';
    rowA.appendChild(toggle);

    const titleB = document.createElement('h2');
    titleB.textContent = 'Home screen app';
    const installText = document.createElement('p');
    const rowB = document.createElement('div');
    rowB.className = 'alerts-actions';
    const installBtn = document.createElement('button');
    installBtn.type = 'button';
    installBtn.className = 'btn btn--sm';
    installBtn.textContent = 'Add to home screen';
    rowB.appendChild(installBtn);

    const note = document.createElement('p');
    note.textContent = 'Alerts pop up while Tube Media is open in the browser or in its home-screen app. No account, no email.';

    /* background push: the alerts above only pop while a page is open; this
       one asks the browser's push service, so a new story reaches the device
       with the site shut. The site keeps only the anonymous push address the
       browser hands out — no account, no email */
    const titleC = document.createElement('h2');
    titleC.textContent = 'When the site is closed';
    const pushText = document.createElement('p');
    const rowC = document.createElement('div');
    rowC.className = 'alerts-actions';
    const pushBtn = document.createElement('button');
    pushBtn.type = 'button';
    pushBtn.className = 'btn btn--sm';
    rowC.appendChild(pushBtn);

    Array.from([titleA, status, rowA, titleB, installText, rowB, titleC, pushText, rowC, note]).forEach((n) => panel.appendChild(n));

    /* ---- background alerts: a push subscription, so a new story reaches the
       device with the site shut. The browser gives the site an anonymous push
       address; nothing else is stored ---- */
    const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && can;
    let pushOn = false;
    const b64uBytes = (s) => {
      const pad = '='.repeat((4 - (s.length % 4)) % 4);
      const raw = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + pad);
      const out = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
      return out;
    };
    const pushApi = (method, body) => fetch(root + 'api/push', {
      method: method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    }).then((r) => (r.ok ? r.json().catch(() => ({})) : null)).catch(() => null);
    const syncPush = () => {
      if (!pushSupported) { renderPush(); return; }
      Promise.resolve(worker())
        .then((reg) => (reg && reg.pushManager ? reg.pushManager.getSubscription() : null))
        .then((sub) => { pushOn = !!sub; renderPush(); })
        .catch(() => renderPush());
    };
    function renderPush() {
      if (!pushSupported) {
        pushText.textContent = 'This browser cannot receive background alerts. The alerts above still work while a page is open.';
        pushBtn.hidden = true;
        return;
      }
      pushBtn.hidden = false;
      if (Notification.permission === 'denied') {
        pushText.textContent = 'Notifications are blocked for Tube Media in this browser, so background alerts are off.';
        pushBtn.disabled = true;
        return;
      }
      pushBtn.disabled = false;
      pushText.textContent = pushOn
        ? 'On. A new dancehall story or creator news item reaches this device even when Tube Media is shut.'
        : 'Off. Turn this on and a new story reaches this device even when Tube Media is shut — nothing to install, no email.';
      pushBtn.textContent = pushOn ? 'Turn background alerts off' : 'Turn background alerts on';
    }
    pushBtn.addEventListener('click', () => {
      if (!pushSupported) return;
      pushBtn.disabled = true;
      const finish = () => { pushBtn.disabled = false; syncPush(); };
      const turnOn = () => Promise.resolve(worker()).then((reg) => {
        if (!reg) throw new Error('no worker');
        return pushApi('GET', null).then((d) => {
          if (!d || !d.key) throw new Error('no key');
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(d.key) });
        }).then((sub) => pushApi('POST', { subscription: sub.toJSON ? sub.toJSON() : sub }));
      });
      const turnOff = () => Promise.resolve(worker()).then((reg) => (reg ? reg.pushManager.getSubscription() : null)).then((sub) => {
        if (!sub) return null;
        const endpoint = sub.endpoint;
        return sub.unsubscribe().then(() => pushApi('POST', { unsubscribe: endpoint }));
      });
      (pushOn ? turnOff() : turnOn()).then(finish).catch(() => {
        pushText.textContent = 'Background alerts are not available right now — the push service did not answer. The alerts above still work while a page is open.';
        pushBtn.disabled = false;
      });
    });

    const render = () => {
      const perm = can ? Notification.permission : 'unsupported';
      const on = perm === 'granted' && read(KEY_ON) === '1';
      btn.classList.toggle('is-on', on);
      if (perm === 'unsupported') status.textContent = 'This browser does not offer site notifications. The home-screen app below is still worth adding.';
      else if (perm === 'denied') status.textContent = 'Notifications are blocked for Tube Media in this browser. Allow them in the site settings, then reload this page.';
      else if (on) status.textContent = 'On. A new dancehall story or creator news item pops up while Tube Media is open, and tapping it opens the story.';
      else if (ios && !standalone()) status.textContent = 'On iPhone, alerts arrive in the home-screen app. Add Tube Media below, open it from the icon, then turn alerts on.';
      else status.textContent = 'Off. Turn alerts on and a new dancehall story or creator news item pops up while Tube Media is open.';
      toggle.textContent = on ? 'Turn alerts off' : 'Turn alerts on';
      toggle.disabled = perm === 'unsupported' || perm === 'denied';
      renderPush();
      if (standalone()) {
        installText.textContent = 'Tube Media is open as the home-screen app on this device.';
        rowB.hidden = true;
      } else if (installEvent) {
        installText.textContent = 'Put Tube Media on your home screen: its own icon, opens without the browser bars.';
        rowB.hidden = false;
      } else if (ios) {
        installText.textContent = 'On iPhone or iPad: tap Share in Safari, then Add to Home Screen. Tube Media gets its own icon and opens full screen.';
        rowB.hidden = true;
      } else {
        installText.textContent = 'In Chrome or Edge open the browser menu and pick Install app, or Add to Home screen.';
        rowB.hidden = true;
      }
    };

    /* one turn-on for the panel button and the once-only card on the home page */
    const enableAlerts = (after) => {
      if (!can) { if (after) after(false); return; }
      const go = (perm) => {
        if (perm !== 'granted') { render(); if (after) after(false); return; }
        write(KEY_SEEN, new Date().toISOString());
        write(KEY_ON, '1');
        pollOn();
        render();
        show('Story alerts are on', 'New dancehall stories and creator news pop up here while Tube Media is open.', 'dancehall/');
        if (after) after(true);
      };
      if (Notification.permission === 'default') {
        let done = false;
        const once = (perm) => { if (done) return; done = true; go(perm); };
        try {
          const asked = Notification.requestPermission(once);
          if (asked && asked.then) asked.then(once).catch(() => { render(); if (after) after(false); });
        } catch (e) { render(); if (after) after(false); }
      } else go(Notification.permission);
    };
    toggle.addEventListener('click', () => {
      if (!can) return;
      if (read(KEY_ON) === '1') { write(KEY_ON, '0'); render(); return; }
      enableAlerts(null);
    });

    installBtn.addEventListener('click', () => {
      const p = installEvent;
      if (!p) return;
      installEvent = null;
      try {
        p.prompt();
        if (p.userChoice && p.userChoice.then) p.userChoice.then(render).catch(render);
        else render();
      } catch (e) { render(); }
    });

    btn.addEventListener('click', () => {
      const showing = panel.hidden;
      panel.hidden = !showing;
      btn.setAttribute('aria-expanded', String(showing));
      if (showing) { render(); syncPush(); }
    });
    document.addEventListener('click', (e) => {
      if (panel.hidden) return;
      if (wrap.contains(e.target)) return;
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !panel.hidden) {
        panel.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
      }
    });

    wrap.appendChild(btn);
    wrap.appendChild(panel);
    /* the links page has no header, so it names the place the bell goes */
    const slot = $('[data-alerts-mount]');
    if (slot) {
      wrap.classList.add('alerts--inline');
      slot.appendChild(wrap);
    } else {
      const header = $('.header-inner');
      if (header) header.insertBefore(wrap, header.querySelector('.nav-toggle'));
      else return;
    }
    render();

    /* one ask for alerts, on a return visit and never on the first; a card
       answered with "Not now" stays away, and turning alerts on takes it away */
    const KEY_NUDGE = 'tm_alerts_nudge';
    if (can && Notification.permission === 'default' && read(KEY_ON) !== '1' && read(KEY_NUDGE) !== 'off') {
      let newVisit = true;
      try { newVisit = !sessionStorage.getItem('tm_visit'); if (newVisit) sessionStorage.setItem('tm_visit', '1'); } catch (e) { newVisit = true; }
      if (newVisit) write('tm_visits', String((Number(read('tm_visits') || '0') || 0) + 1));
      const visits = Number(read('tm_visits') || '0') || 0;
      const mainEl = $('main');
      if (visits >= 2 && document.body.dataset.page === 'home' && mainEl) {
        const card = document.createElement('aside');
        card.className = 'card nudge-card';
        const h = document.createElement('h2');
        h.textContent = 'Get new stories as they land';
        const p = document.createElement('p');
        p.textContent = 'Turn alerts on and a new dancehall story or creator news item pops up while Tube Media is open. No account, no email.';
        const rowEl = document.createElement('p');
        rowEl.className = 'nudge-actions';
        const yes = document.createElement('button');
        yes.type = 'button';
        yes.className = 'btn btn--sm';
        yes.textContent = 'Turn alerts on';
        const no = document.createElement('button');
        no.type = 'button';
        no.className = 'btn btn--ghost btn--sm';
        no.textContent = 'Not now';
        const settle = () => { write(KEY_NUDGE, 'off'); if (card.parentNode) card.remove(); };
        yes.addEventListener('click', () => { enableAlerts(settle); });
        no.addEventListener('click', settle);
        rowEl.appendChild(yes);
        rowEl.appendChild(no);
        card.appendChild(h);
        card.appendChild(p);
        card.appendChild(rowEl);
        const anchor = document.getElementById('hot') || mainEl.firstElementChild;
        if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(card, anchor);
        else mainEl.insertBefore(card, mainEl.firstElementChild);
      }
    }
  };

  const initSharePage = () => {
    if (document.body.classList.contains('is-embed')) return;
    const path = location.pathname;
    /* the site answers at clean addresses too (no .html), so both forms count */
    const isStory = /\/posts\/[^/]+\/?$/.test(path);
    const isArtist = /\/dancehall\/artists\/[^/]+\/?$/.test(path) && !/\/artists\/?$/.test(path);
    const isChart = /\/(artist-100|spotify-top-100|itunes-top-100|artist-100-history|artist-100-movers|charts-data|artist-100-embed)(\.html)?\/?$/.test(path);
    const isGuide = /\/guides\/[^/]+\/?$/.test(path);
    const isWeekly = /\/this-week(\.html)?\/?$/.test(path);
    if (!isStory && !isArtist && !isChart && !isGuide && !isWeekly) return;
    const h1 = $('.page-hero h1') || $('h1');
    if (!h1) return;
    const row = document.createElement('p');
    row.className = 'share-row';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--ghost btn--sm share-page-btn';
    btn.textContent = 'Share this page';
    const note = document.createElement('span');
    note.className = 'form-note share-note';
    note.setAttribute('aria-live', 'polite');
    btn.addEventListener('click', () => {
      const url = location.href.split('#')[0];
      const og = document.querySelector('meta[property="og:title"]');
      const title = String((og && og.content) || document.title).replace(/\s*[—|]\s*Tube Media.*$/i, '').trim();
      if (navigator.share) {
        navigator.share({ title: title, url: url }).catch(() => { /* the reader closed the sheet */ });
        return;
      }
      const done = () => { note.textContent = 'Link copied'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(() => { note.textContent = url; });
      else note.textContent = url;
    });
    row.appendChild(btn);
    row.appendChild(note);
    const meta = $('.article-meta');
    const lead = $('.page-hero .lead');
    if (meta && meta.parentNode) meta.insertAdjacentElement('afterend', row);
    else if (lead && lead.parentNode) lead.insertAdjacentElement('afterend', row);
    else h1.insertAdjacentElement('afterend', row);
  };

  /* ---------------- run ---------------- */
  const page = document.body.dataset.page || '';
  /* what a page is for runs at once: a calculator's form, the search boxes,
     the news lists, the poll buttons — anything a reader may touch before the
     browser has a quiet moment */
  if (page === 'earnings') initEarnings();
  if (page === 'sponsorship') initSponsorship();
  if (page === 'engagement') initEngagement();
  if (page === 'tiktokcr') initTikTokRewards();
  initWorkspace();
  initWebVitals();
  if (page === 'ai') { initAi(); initAiDraft(); }
  if (page === 'news') initNews();
  if (page === 'home') { initHomeNews(); initHot(); initSince(); }
  if (page === 'downloader') initDownloader();
  if (page === 'forexrisk') initForexRisk();
  if (page === 'tax') initTaxSetAside();
  if (page === 'invoice') initInvoice();
  if (page === 'ratecard') initRateCard();
  if (page === 'mediakit') initMediaKit();
  if (page === 'pitch') initPitch();
  if (page === 'pitchtracker') initPitchTracker();
  if (page === 'calendar') initContentCalendar();
  if (page === 'checklist') initChecklist();
  if (page === 'speed') initSpeedTest();
  if (page === 'search') initSearch();
  if (page === 'web') initWebSearch();
  if (page === 'dancehall') initVote();
  initSharePage();
  initCarry();
  initInlineCalc();
  initShareCalc();
  /* the header is part of the first picture, so what draws it runs now: the
     name and menu, the bell and the translate button. Everything that sits
     further down the page, or that only matters once a reader acts, waits for
     the first paint to finish */
  initSiteLinks();
  initConsentChoice();
  initConsentBanner();
  initTranslate();
  initAlerts();
  initMotion();
  /* the optional pieces wait for the first paint to finish, so the text and the
     headline reach the screen as early as the browser can put them there */
  whenIdle(() => {
    initVideoEmbed();
    initCopy();
    initEmbed();
    initGuideShare();
    initAds();
    initWorkflow();
    initChannel();
    /* the web search page loads no analytics: a search stays off the record */
    if (page !== 'web') initAnalytics();
    initA11y();
    if (page === 'links' || page === 'dancehall') initLinks();
    if (page === 'dancehall') { initSlider(); initArtistChart(); }
    if (page === 'home') initHeroArt();
    if (page === 'ai') initAiNews();
  });
})();
