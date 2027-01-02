/* Tube Media — small technical SEO pass (guides, tools and the share card), run in CI (.github/workflows/seo.yml) or
   by hand with `node scripts/seo.mjs`. No dependencies. It is idempotent:
   1. the main menu and the static footer links (Tools, Guides — the full list of guides — and Site) on every
      HTML page, so crawlers that skip JavaScript still see them (the browser
      script already skips a link that is present);
   2. one 1200×630 share card — og:image, og:image:width/height/alt and
      twitter:image — on every HTML page;
   3. <lastmod> on every sitemap URL, from the file's last git commit date. */
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://youtubemedia.com';
const OG_IMAGE = SITE + '/images/og/tube-media.png';
const OG_ALT = 'Tube Media — free creator money tools';

const TOOLS = [
  ['tools/earnings-calculator.html', 'Earnings calculator'],
  ['tools/sponsorship-calculator.html', 'Brand deal calculator'],
  ['tools/engagement-calculator.html', 'Engagement rate'],
  ['tools/tiktok-creator-rewards-calculator.html', 'TikTok Creator Rewards calculator'],
  ['tools/forex-risk-calculator.html', 'Forex risk calculator'],
  ['tools/tax-set-aside-calculator.html', 'Tax set-aside calculator'],
  ['tools/brand-deal-invoice.html', 'Brand deal invoice generator'],
  ['tools/rate-card.html', 'Creator rate card generator'],
  ['tools/media-kit.html', 'Creator media kit generator'],
  ['tools/pitch-email.html', 'Creator pitch email generator'],
  ['tools/pitch-tracker.html', 'Creator pitch tracker'],
  ['tools/contract-checklist.html', 'Brand deal checklist'],
  ['tools/content-calendar.html', 'Creator content calendar'],
  ['tools/speed-test.html', 'Internet speed test']
];
const GUIDES = [
  ['guides/creator-money-guide.html', 'Complete creator money guide'],
  ['guides/youtube-earnings-by-subscribers.html', 'Earnings by subscribers'],
  ['guides/youtube-rpm-by-niche.html', 'YouTube RPM by niche'],
  ['guides/finance-youtuber-earnings.html', 'Finance YouTube earnings'],
  ['guides/brand-deal-rates-by-niche.html', 'Brand deal rates by niche'],
  ['guides/creator-tax-deductions.html', 'Creator tax deductions'],
  ['guides/tiktok-creator-rewards-payout.html', 'TikTok Creator Rewards'],
  ['guides/instagram-brand-deal-rates.html', 'Instagram brand deal rates'],
  ['guides/youtube-earnings-by-country.html', 'YouTube earnings by country'],
  ['guides/creator-payout-schedule.html', 'When creators get paid'],
  ['guides/brand-deal-contract-red-flags.html', 'Brand deal contract red flags'],
  ['guides/youtube-revenue-share.html', "YouTube's revenue split"],
  ['guides/budgeting-irregular-income.html', 'Budgeting irregular income'],
  ['guides/youtube-partner-program-requirements.html', 'YouTube Partner Program requirements'],
  ['guides/raise-brand-deal-rates.html', 'Raise your brand deal rates'],
  ['guides/youtube-monetisation-rules-2027.html', 'YouTube monetisation rules 2027']
];
const SITE_LINKS = [
  ['this-week.html', 'This week'],
  ['dancehall/index.html', 'Dancehall timeline'],
  ['search.html', 'Search'],
  ['web.html', 'Web search'],
  ['links.html', 'Links page'],
  ['answers.html', 'Answers'],
  ['editorial.html', 'Editorial standards'],
  ['resources.html', 'Resources'],
  ['embed.html', 'Embed a calculator'],
  ['tools/media-downloader.html', 'Media downloader'],
  ['sky/index.html', 'Sky'],
  ['love/index.html', 'Love'],
  ['market/index.html', 'Market'],
  ['forex/index.html', 'Forex'],
  ['world-university/index.html', 'World University']
];

async function htmlFiles(dir, out) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.name === '.git' || e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await htmlFiles(full, out);
    else if (/\.html$/i.test(e.name)) out.push(path.relative(ROOT, full).split(path.sep).join('/'));
  }
  return out;
}

/* find the footer nav block for one column, or -1 */
function navBlock(html, label) {
  const open = '<nav class="footer-col" aria-label="' + label + '">';
  const s = html.indexOf(open);
  if (s < 0) return null;
  const e = html.indexOf('</nav>', s);
  if (e < 0) return null;
  return { start: s, end: e + 6 };
}

function addLinks(html, label, list, prefix, before) {
  const b = navBlock(html, label);
  if (!b) return html;
  let block = html.slice(b.start, b.end);
  /* a link the column already carries twice — or once in each address form —
     is kept once, the first of them */
  const seen = new Set();
  block = block.replace(/[ \t]*<a href="([^"]*)"[^>]*>[^<]*<\/a>[ \t]*\n?/g, (m, href) => {
    let key = href;
    try {
      const u = new URL(href, 'https://youtubemedia.com/');
      if (u.origin === 'https://youtubemedia.com') key = cleanSitePath(u.pathname);
    } catch (err) { /* keep the address as written */ }
    if (seen.has(key)) return '';
    seen.add(key);
    return m;
  });
  const missing = list.filter((row) => !seen.has(cleanSitePath(row[0])));
  if (!missing.length) {
    return block === html.slice(b.start, b.end)
      ? html
      : html.slice(0, b.start) + block + html.slice(b.end);
  }
  const added = missing.map((row) => '<a href="' + cleanSitePath(row[0]) + '">' + row[1] + '</a>').join('\n      ');
  if (before) {
    const anchor = 'href="' + cleanSitePath(before.href) + '"';
    const at = block.indexOf(anchor);
    if (at > -1) {
      const ls = block.lastIndexOf('\n', at);
      block = block.slice(0, ls + 1) + '      ' + added + '\n' + block.slice(ls + 1);
    } else {
      block = block.slice(0, -6) + '\n      ' + added + '\n    ' + block.slice(-6);
    }
  } else {
    block = block.slice(0, -6) + '\n      ' + added + '\n    ' + block.slice(-6);
  }
  return html.slice(0, b.start) + block + html.slice(b.end);
}

/* the same short main menu the page script builds, written into the HTML so
   crawlers and browsers without JavaScript get it too */
const MAIN_MENU = [
  ['tools/earnings-calculator.html', 'Earnings'],
  ['tools/sponsorship-calculator.html', 'Brand deals'],
  ['guides.html', 'Guides'],
  ['news.html', 'News'],
  ['dancehall/index.html', 'Dancehall'],
  ['search.html', 'Search'],
  ['about.html', 'About']
];

function setMainMenu(html, prefix) {
  const open = '<nav class="site-nav" id="site-nav" aria-label="Main">';
  const s = html.indexOf(open);
  if (s < 0) return html;
  const e = html.indexOf('</nav>', s);
  if (e < 0) return html;
  const links = MAIN_MENU.map((row) => '      <a href="' + cleanSitePath(row[0]) + '">' + row[1] + '</a>').join('\n');
  const next = html.slice(0, s) + open + '\n' + links + '\n    ' + html.slice(e);
  return next === html ? html : next;
}

/* Google Consent Mode: advertising and analytics storage start off for
   readers the law asks about (the EEA, the UK and Switzerland, told by the
   device's time zone) and on everywhere else. A choice stored as tm_consent
   ("all" or "essential") — recorded by Google's consent message when it is
   turned on in AdSense, by the bar the site shows EEA readers, or by the
   buttons on the privacy page — turns them on
   or keeps them off, and ad units stay non-personalised while they are off. */
const CONSENT_SCRIPT = '<script>(function(){window.dataLayer=window.dataLayer||[];' +
  'window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};' +
  'var zone="";try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone||"";}catch(e){}' +
  'var eea=/^(Europe\\/|Atlantic\\/(Canary|Madeira|Faroe|Azores)|Africa\\/Ceuta|Arctic\\/Longyearbyen|Asia\\/Nicosia)/.test(zone);' +
  'var p={ad_storage:eea?"denied":"granted",ad_user_data:eea?"denied":"granted",ad_personalization:eea?"denied":"granted",analytics_storage:eea?"denied":"granted"};' +
  'try{window.gtag("consent","default",p);}catch(e){}' +
  'var choice="";try{choice=localStorage.getItem("tm_consent")||"";}catch(e){}' +
  'if(choice==="all"){try{window.gtag("consent","update",{ad_storage:"granted",ad_user_data:"granted",ad_personalization:"granted",analytics_storage:"granted"});}catch(e){}}' +
  'else if(choice==="essential"||eea){window.adsbygoogle=window.adsbygoogle||[];window.adsbygoogle.requestNonPersonalizedAds=1;if(choice==="essential"){try{window.gtag("consent","update",{ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",analytics_storage:"denied"});}catch(e){}}}' +
  '})();</script>';
function ensureConsent(html) {
  if (html.indexOf('tm_consent') > -1) return html;
  if (html.indexOf('<meta charset="utf-8">') > -1) {
    return html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + CONSENT_SCRIPT);
  }
  return html.replace('<head>', '<head>\n' + CONSENT_SCRIPT);
}

/* AdSense: the account meta tag, the preconnect and the loader that waits for
   the page to be idle. Every page carries them, so the site is verified by the
   ad code itself and ads can serve anywhere once the account is approved */
const ADSENSE_CLIENT = 'ca-pub-4854876269185064';const ADSENSE_META = '<meta name="google-adsense-account" content="' + ADSENSE_CLIENT + '">';
const ADSENSE_LOADER = '<script>(function(){var go=function(){var s=document.createElement(\'script\');s.async=true;' +
  's.src=\'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ADSENSE_CLIENT + '\';' +
  's.crossOrigin=\'anonymous\';document.head.appendChild(s);};if(window.requestIdleCallback)window.requestIdleCallback(go,{timeout:2500});' +
  'else setTimeout(go,1200);})();</script>';

function ensureAdsense(html) {
  let out = html;
  if (out.indexOf('name="google-adsense-account"') < 0) {
    out = addHeadTag(out, 'name="google-adsense-account"', ADSENSE_META);
  }
  if (out.indexOf('pagead2.googlesyndication.com/pagead/js/adsbygoogle.js') < 0) {
    out = addHeadTag(out, 'pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', ADSENSE_LOADER);
  }
  if (out.indexOf('href="https://pagead2.googlesyndication.com"') < 0) {
    out = out.replace(/<meta name="google-adsense-account"[^>]*>\n?/,
      (m) => m + '<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>\n');
  }
  if (out.indexOf('href="https://www.googletagmanager.com"') < 0) {
    out = out.replace(/<meta name="google-adsense-account"[^>]*>\n?/,
      (m) => m + '<link rel="preconnect" href="https://www.googletagmanager.com">\n');
  }
  return out;
}

function addOgImage(html) {
  if (html.indexOf('property="og:image"') > -1) return html;
  const tags = [
    '<meta property="og:image" content="' + OG_IMAGE + '">',
    '<meta property="og:image:type" content="image/png">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="' + OG_ALT + '">'
  ];
  if (html.indexOf('name="twitter:image"') < 0) {
    tags.push('<meta name="twitter:image" content="' + OG_IMAGE + '">');
    tags.push('<meta name="twitter:image:alt" content="' + OG_ALT + '">');
  }
  const block = tags.join('\n');
  const m = html.match(/<meta property="og:url"[^>]*>\n/);
  if (m && m.index != null) {
    const at = m.index + m[0].length;
    return html.slice(0, at) + block + '\n' + html.slice(at);
  }
  const head = html.indexOf('</head>');
  if (head < 0) return html;
  return html.slice(0, head) + block + '\n' + html.slice(head);
}

/* ---- page facts and the missing head tags every page should carry ---- */
const decodeEnt = (s) =>
  String(s || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const textOf = (s) => decodeEnt(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attrOf = (html, re) => {
  const m = html.match(re);
  return m ? decodeEnt(m[1]) : '';
};
const escAttr = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const jsonLd = (obj) => '<script type="application/ld+json">' + JSON.stringify(obj).replace(/</g, '\\u003c') + '</script>';

const pageUrlOf = (rel) => {
  if (rel.endsWith('/index.html')) return SITE + '/' + rel.replace(/index\.html$/, '');
  if (rel === 'index.html') return SITE + '/';
  return SITE + rel.replace(/\.html$/, '').replace(/^/, '/');
};

/* Cloudflare Pages answers every .html address with a redirect to the clean
   one it serves the page at (/tools/earnings-calculator.html →
   /tools/earnings-calculator). A canonical, sitemap entry or internal link
   that names the .html address therefore points at a redirect, which Search
   Console reports as "Page with redirect" and "Alternate page with proper
   canonical tag". Everything the site writes for itself uses the clean
   address. */
const cleanSitePath = (p) => {
  let s = String(p || '').replace(/^\/+/, '');
  if (/(^|\/)index\.html$/.test(s)) s = s.replace(/index\.html$/, '');
  else s = s.replace(/\.html$/, '');
  return '/' + s;
};
const cleanAbs = (u) => {
  const s = String(u);
  if (!/^https?:\/\/(?:www\.)?youtubemedia\.com\//i.test(s)) return s;
  return s.replace(/^([a-z]+:)?\/\/(?:www\.)?youtubemedia\.com(\/[^\s"'<>\\]*)/i, (m, proto, p) => {
    const q = p.search(/[?#]/);
    const pathPart = q > -1 ? p.slice(0, q) : p;
    const rest = q > -1 ? p.slice(q) : '';
    return SITE + cleanSitePath(pathPart) + rest;
  });
};
function cleanPageUrls(html, rel) {
  const notFound = /data-page="not-found"/.test(html);
  const base = 'https://youtubemedia.com/' + (notFound ? '' : rel);
  let out = html;
  /* absolute addresses to this site: canonical, og:url, structured data */
  out = out.replace(/https?:\/\/(?:www\.)?youtubemedia\.com(\/[^\s"'<>\\]*)/gi, (m, p) => {
    const q = p.search(/[?#]/);
    const pathPart = q > -1 ? p.slice(0, q) : p;
    const rest = q > -1 ? p.slice(q) : '';
    return SITE + cleanSitePath(pathPart) + rest;
  });
  /* internal links written with .html: the clean address, root-relative */
  out = out.replace(/href="([^"#?]*\.html(?:[?#][^"]*)?)"/g, (m, href) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return m;
    try {
      const u = new URL(href, base);
      if (u.origin !== 'https://youtubemedia.com') return m;
      return 'href="' + cleanSitePath(u.pathname) + u.search + u.hash + '"';
    } catch (err) { return m; }
  });
  return out;
}

/* words for the keyword tag: the page's own title and heading, its section and
   the plainest phrases a reader would search for */
const SECTION_TERMS = [
  ['tools/', ['free creator calculator', 'youtube earnings calculator', 'brand deal calculator', 'no sign-up tool']],
  ['guides/', ['creator money guide', 'how much does youtube pay', 'tiktok payout guide', '2026 creator rates']],
  ['world-university/', ['free online course', 'world university', 'free study notes pdf', 'open learning']],
  ['academy/', ['creator academy', 'free creator course', 'creator business training']],
  ['dancehall/posts/', ['dancehall news', 'dancehall today', 'reggae news']],
  ['dancehall/', ['dancehall news', 'dancehall artists', 'reggae releases', 'dancehall songs 2026']],
  ['news/', ['creator economy news', 'youtube news', 'tiktok news', 'instagram news']],
  ['reports/', ['creator pay report', 'creator rates 2026']],
  ['sky/', ['solar system 3d', 'moon phase today', 'flight radar live', 'free sky tool']],
  ['love/', ['free couples app', 'relationship questions', 'love coupon app']],
  ['market/', ['live stock market', 'market snapshot today']],
  ['forex/', ['live forex rates', 'forex risk calculator']]
];
function keywordsFor(rel, title, h1) {
  const out = [];
  const seen = new Set();
  const push = (k) => {
    const v = String(k || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!v || v.length < 3 || v.length > 70 || seen.has(v) || out.length >= 14) return;
    seen.add(v);
    out.push(v);
  };
  const clean = (s) => s.replace(/\s*[—|]\s*Tube Media.*$/i, '').replace(/\s*—\s*University Edition.*$/i, '').trim();
  /* the short head of the heading, before any dash, is the phrase people type */
  const head = clean(h1).split(/\s+[—|]\s+/)[0].trim();
  const titleClean = clean(title);
  const titleHead = titleClean.split(/\s+[—|]\s+/)[0].trim();
  push(head);
  push(titleHead);
  if (titleClean.length <= 60) push(titleClean);
  /* the middle words of the heading make the long-tail phrases, with the
     little joining words left off the ends so a phrase reads like a search */
  const EDGE = new Set(['the', 'a', 'an', 'of', 'to', 'in', 'on', 'and', 'or', 'for', 'with', 'your', 'you',
    'it', 'is', 'are', 'be', 'by', 'at', 'from', 'that', 'this', 'as', 'how', 'what', 'why', 'do', 'does']);
  const words = clean(head || title).toLowerCase().replace(/[^a-z0-9'’\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  for (let n = 2; n <= 3; n += 1) {
    for (let i = 0; i + n <= words.length && out.length < 7; i += 1) {
      if (EDGE.has(words[i]) || EDGE.has(words[i + n - 1])) continue;
      push(words.slice(i, i + n).join(' '));
    }
  }
  for (const [prefix, terms] of SECTION_TERMS) if (rel.startsWith(prefix)) terms.forEach(push);
  /* phrases built from the page's own subject, so a "Biology 101" page also
     answers "biology 101 notes", "learn biology" and the like */
  const topic = clean(head || title).replace(/\b101\b/gi, '').replace(/\buniversity edition\b/gi, '').trim().toLowerCase();
  if (topic) {
    if (rel.startsWith('world-university/')) {
      [`${topic} 101 notes`, `learn ${topic}`, `${topic} study notes pdf`, `free ${topic} course`].forEach(push);
    } else if (rel.startsWith('tools/')) {
      [`${topic} calculator`, `${topic} 2026`, `free ${topic} tool`].forEach(push);
    } else if (rel.startsWith('guides/')) {
      [`${topic} 2026`, `how much does ${topic} pay`].forEach(push);
    } else if (rel.startsWith('dancehall/') || rel.startsWith('news/')) {
      const short = topic.split(' ').slice(0, 4).join(' ');
      if (short) {
        push(short);
        if (!/\bnews$/.test(short)) push(short + ' today');
      }
    }
  }
  push('tube media');
  return out.slice(0, 12).join(', ');
}

/* the pages that earn: written by hand, aimed at the searches with the most
   intent and the highest-paying audiences (US, UK, Canada, Australia and the
   finance and business niches that pay the most per view) */
const KEYWORD_OVERRIDES = {
  'tools/earnings-calculator.html': 'youtube earnings calculator, how much does youtube pay, youtube rpm calculator, youtube money calculator, youtube pay per 1000 views, tiktok creator rewards calculator, instagram earnings calculator, creator ad revenue calculator, youtube earnings 2026, youtube earnings usa uk canada australia',
  'tools/sponsorship-calculator.html': 'sponsorship calculator, brand deal calculator, youtube sponsorship rates, influencer sponsorship rates, brand deal price calculator, sponsored video rates 2026, tiktok brand deal calculator, instagram sponsored post calculator',
  'tools/engagement-calculator.html': 'engagement rate calculator, instagram engagement rate calculator, tiktok engagement rate calculator, youtube engagement rate, influencer engagement rate benchmark 2026',
  'tools/tax-set-aside-calculator.html': 'creator tax calculator, tax set aside calculator, self employed tax calculator, youtube tax calculator, influencer tax calculator usa uk canada australia, quarterly tax set aside',
  'tools/brand-deal-invoice.html': 'brand deal invoice template, creator invoice template, influencer invoice generator, freelance invoice generator, invoice with tax and deposit, late fee invoice',
  'tools/rate-card.html': 'rate card generator, creator rate card template, influencer rate card, youtube rate card, sponsored post rate card 2026',
  'tools/media-kit.html': 'media kit generator, creator media kit template, influencer media kit, youtube media kit, media kit with engagement rate',
  'tools/pitch-email.html': 'brand pitch email template, sponsorship pitch email, influencer pitch email template, creator outreach email',
  'reports/creator-pay-report-2026.html': 'creator pay report 2026, youtube rpm 2026, tiktok creator rewards 2026, influencer rates 2026, creator economy report, youtube cpm 2026',
  'guides/youtube-earnings-by-country.html': 'youtube rpm by country, youtube rpm usa, youtube rpm uk, youtube rpm canada, youtube rpm australia, youtube rpm germany, youtube earnings by country 2026',
  'guides/tax-set-aside-by-country.html': 'creator tax by country, creator tax usa, creator tax uk, creator tax canada, creator tax australia, self employment tax for creators, how much tax do youtubers pay',
  'guides/youtube-rpm-by-niche.html': 'youtube rpm by niche, highest paying youtube niches, youtube rpm finance, youtube rpm business, youtube rpm tech, youtube cpm by niche 2026, high cpm niches'
};

const OG = (html) => ({
  title: attrOf(html, /<meta property="og:title" content="([^"]*)"/) || cleanTitle(html),
  description: attrOf(html, /<meta property="og:description" content="([^"]*)"/) || descriptionOf(html),
  url: attrOf(html, /<meta property="og:url" content="([^"]*)"/)
});
const cleanTitle = (html) => textOf((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
const descriptionOf = (html) => attrOf(html, /<meta name="description" content="([^"]*)"/);
const h1Of = (html) => textOf((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');

/* two bots can write the same head tag in the same hour (this pass and a page
   generator): an identical meta, link or JSON-LD line is kept once */
function dedupeHead(html) {
  const end = html.indexOf('</head>');
  if (end < 0) return html;
  const seen = new Set();
  const kept = [];
  for (const line of html.slice(0, end).split('\n')) {
    const t = line.trim();
    if (/^<(meta|link)\s/i.test(t) || /^<script type="application\/ld\+json">.*<\/script>$/i.test(t)) {
      const key = t.toLowerCase().replace(/\s+/g, ' ');
      if (seen.has(key)) continue;
      seen.add(key);
    }
    kept.push(line);
  }
  return kept.join('\n') + html.slice(end);
}

/* the accounts that belong to the site, for the Organization node */
const SAME_AS = [
  'https://www.youtube.com/@TuffChinofficial',
  'https://instagram.com/tuffchin_',
  'https://www.facebook.com/DancehallWorld',
  'https://x.com/tuffchinrecords'
];

/* a guide, a tool or a wire story says who stands behind it and when it was
   last checked: the byline names the writer and links to who they are, the
   date to the method */
function ensureByline(html, rel) {
  const cover = /^(guides|tools|reports)\//.test(rel) || /^news\/posts\//.test(rel);
  if (!cover) return html;
  const up = '../'.repeat(rel.split('/').length - 1);
  const author = '<a href="/about#sean-c" rel="author">Sean C.</a>';
  if (html.indexOf('rel="author"') > -1) {
    return html.replace(/<a href="[^"]*" rel="author">[^<]*<\/a>/, author);
  }
  const date = gitDate(rel) || today;
  const by = '<span class="byline">By ' + author
    + ' · checked against <a href="/methodology">the method</a>'
    + ' · updated <time datetime="' + date + '">' + date + '</time></span>';
  const meta = html.match(/<div class="article-meta">[\s\S]*?<\/div>/);
  if (meta) return html.replace(meta[0], meta[0].replace(/<\/div>\s*$/, '<span>·</span>' + by + '</div>'));
  return html.replace(/<\/h1>/, '</h1>\n      <p class="article-meta">' + by + '</p>');
}

function addHeadTag(html, marker, tag) {
  if (html.indexOf(marker) > -1) return html;
  const at = html.indexOf('</head>');
  if (at < 0) return html;
  return html.slice(0, at) + tag + '\n' + html.slice(at);
}

/* an entity left in a page's text — double-escaped by a wire ("&amp;rsquo;")
   or written as it came (&rsquo;) — reads as markup in the paragraph or the
   meta description: the character itself goes in its place */
const PAGE_ENTITIES = { rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', sbquo: '‚', bdquo: '„', mdash: '—', ndash: '–', hellip: '…', nbsp: ' ', trade: '™', copy: '©', reg: '®', middot: '·', bull: '•' };
function fixEntities(html) {
  const named = (name) => (Object.prototype.hasOwnProperty.call(PAGE_ENTITIES, String(name).toLowerCase()) ? PAGE_ENTITIES[String(name).toLowerCase()] : null);
  const numeric = (num) => {
    try {
      const code = /^#x/i.test(num) ? parseInt(num.slice(2), 16) : parseInt(num.slice(1), 10);
      return String.fromCodePoint(code);
    } catch (err) { return null; }
  };
  return html
    .replace(/&amp;(#\d+|#x[0-9a-f]+);/gi, (m, num) => numeric(num) || m)
    .replace(/&amp;([a-z]{2,12});/gi, (m, name) => { const ch = named(name); return ch === null ? m : ch; })
    .replace(/&(#\d+|#x[0-9a-f]+);/gi, (m, num) => numeric(num) || m)
    .replace(/&([a-z]{2,12});/gi, (m, name) => { const ch = named(name); return ch === null ? m : ch; });
}

/* A story page that carries only a line or two of the publisher's own text is
   thin in front of a reader or a reviewer: wire stories under 120 words of
   story text (not counting credits, key points or related links) are marked
   noindex, follow and left out of the sitemap, so the index leans on the full
   stories, the charts, the tools and the guides. */
const THIN_WORDS = 120;
function storyWords(html) {
  const m = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (!m) return null;
  const text = m[1]
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<p[^>]*\bclass="[^"]*"[^>]*>[\s\S]*?<\/p>/gi, ' ')
    .replace(/<ul[\s\S]*?<\/ul>/gi, ' ')
    .replace(/<h[1-6][\s\S]*?<\/h[1-6]>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.split(' ').filter(Boolean).length : 0;
}
function markThinStories(html) {
  if (/<meta name="robots"[^>]*>/i.test(html)) {
    return html.replace(/<meta name="robots" content="[^"]*"[^>]*>/i, '<meta name="robots" content="noindex,follow">');
  }
  return html.replace(/<\/head>/i, '<meta name="robots" content="noindex,follow">\n</head>');
}

function ensureHead(html, rel) {
  const notFound = /data-page="not-found"/.test(html);
  const url = pageUrlOf(rel);
  let out = html;
  /* a title past about 70 characters is cut in a result, so the tail after the
     last separator goes first: the words a searcher types sit at the front */
  const tMatch = out.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (tMatch) {
    /* measured and cut as plain text: cutting the escaped HTML could land
       inside an entity and leave "&amp" in the tab */
    let t = decodeEnt(tMatch[1]).trim();
    const was = t;
    for (let i = 0; i < 3 && t.length > 70; i += 1) {
      const sep = Math.max(t.lastIndexOf(' | '), t.lastIndexOf(' — '), t.lastIndexOf(' – '));
      if (sep < 25) break;
      t = t.slice(0, sep).trim();
    }
    /* a headline with no separator to cut at is trimmed at a word boundary, so
       the whole result line stays readable */
    if (t.length > 70) {
      const cut = t.slice(0, 69);
      const sp = cut.lastIndexOf(' ');
      if (sp > 40) t = cut.slice(0, sp).replace(/[\s,;:–—&-]+$/, '').trim();
    }
    if (t !== was) out = out.replace(tMatch[0], '<title>' + escAttr(t) + '</title>');
  }
  /* robots */
  const robots = notFound ? 'noindex,follow' : 'index,follow,max-image-preview:large';
  out = addHeadTag(out, 'name="robots"', '<meta name="robots" content="' + robots + '">');
  /* the browser's own prefetch when a tap or click starts, so the next page is
     already on its way before the navigation commits, while a phone does not
     download every page a hover or scroll merely passes over (Chrome and
     Android browsers; a browser without the rules simply ignores them) */
  const SPEC = '<script type="speculationrules">{"prefetch":[{"source":"document","where":{"and":[{"href_matches":"/*"},{"not":{"href_matches":"/api/*"}}]},"eagerness":"conservative"}]}</script>';
  if (/<script[^>]*type="speculationrules"[^>]*>[\s\S]*?<\/script>/i.test(out)) {
    out = out.replace(/<script[^>]*type="speculationrules"[^>]*>[\s\S]*?<\/script>/i, SPEC);
  } else {
    out = addHeadTag(out, 'type="speculationrules"', SPEC);
  }
  /* canonical */
  if (!notFound && out.indexOf('rel="canonical"') < 0) {
    out = addHeadTag(out, 'rel="canonical"', '<link rel="canonical" href="' + url + '">');
  }
  /* keywords: written once, and rewritten while it is one of ours (they end
     with the site's own name) so an improved phrase list replaces an old one;
     the money pages take their hand-written list instead */
  const kwRe = /<meta name="keywords" content="([^"]*)">/;
  const kwMatch = out.match(kwRe);
  const hand = KEYWORD_OVERRIDES[rel];
  if (hand) {
    if (!kwMatch) out = addHeadTag(out, 'name="keywords"', '<meta name="keywords" content="' + escAttr(hand) + '">');
    else if (kwMatch[1] !== hand) out = out.replace(kwRe, '<meta name="keywords" content="' + escAttr(hand) + '">');
  } else if (!kwMatch) {
    const kw = keywordsFor(rel, cleanTitle(out), h1Of(out));
    if (kw) out = addHeadTag(out, 'name="keywords"', '<meta name="keywords" content="' + escAttr(kw) + '">');
  } else if (/,\s*tube media$/.test(kwMatch[1])) {
    const kw = keywordsFor(rel, cleanTitle(out), h1Of(out));
    if (kw && kw !== kwMatch[1]) out = out.replace(kwRe, '<meta name="keywords" content="' + escAttr(kw) + '">');
  }
  /* social card */
  const og = OG(out);
  const desc = og.description || descriptionOf(out);
  if (out.indexOf('name="twitter:card"') < 0) {
    out = addHeadTag(out, 'name="twitter:card"', '<meta name="twitter:card" content="summary_large_image">');
  }
  if (out.indexOf('name="twitter:title"') < 0 && og.title) {
    out = addHeadTag(out, 'name="twitter:title"', '<meta name="twitter:title" content="' + escAttr(og.title) + '">');
  }
  if (out.indexOf('name="twitter:description"') < 0 && desc) {
    out = addHeadTag(out, 'name="twitter:description"', '<meta name="twitter:description" content="' + escAttr(desc) + '">');
  }
  if (out.indexOf('property="og:site_name"') < 0) {
    out = addHeadTag(out, 'property="og:site_name"', '<meta property="og:site_name" content="Tube Media">');
  }
  /* installable app: the manifest that gives the home-screen icon its name and
     colours, the icon itself, and the iPhone tags that open it without Safari's bars */
  const prefix = rel.includes('/') ? '../'.repeat(rel.split('/').length - 1) : '';
  if (out.indexOf('rel="manifest"') < 0) {
    out = addHeadTag(out, 'rel="manifest"', '<link rel="manifest" href="' + prefix + 'manifest.json">');
  }
  if (out.indexOf('rel="apple-touch-icon"') < 0) {
    out = addHeadTag(out, 'rel="apple-touch-icon"', '<link rel="apple-touch-icon" href="' + prefix + 'apple-touch-icon.png">');
  }
  if (out.indexOf('name="apple-mobile-web-app-capable"') < 0) {
    out = addHeadTag(out, 'name="apple-mobile-web-app-capable"', '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Tube Media">\n<meta name="apple-mobile-web-app-status-bar-style" content="black">');
  }
  if (out.indexOf('name="theme-color"') < 0) {
    out = addHeadTag(out, 'name="theme-color"', '<meta name="theme-color" content="#0a0a0c">');
  }
  return dedupeHead(out);
}

/* the questions a page already shows as an accordion, marked up so an answer
   engine can quote them */
function faqPairs(html) {
  const at = html.indexOf('class="faq"');
  if (at < 0) return [];
  const start = html.lastIndexOf('<div', at);
  if (start < 0) return [];
  let i = start;
  let depth = 0;
  while (i < html.length) {
    const open = html.indexOf('<div', i);
    const close = html.indexOf('</div>', i);
    if (close < 0) break;
    if (open > -1 && open < close) { depth += 1; i = open + 4; continue; }
    depth -= 1;
    i = close + 6;
    if (depth === 0) break;
  }
  const block = html.slice(start, i);
  const out = [];
  const re = /<details[\s\S]*?<\/details>/gi;
  let m;
  while ((m = re.exec(block))) {
    const q = (m[0].match(/<summary[^>]*>([\s\S]*?)<\/summary>/i) || [])[1] || '';
    const a = m[0].replace(/<summary[^>]*>[\s\S]*?<\/summary>/i, '');
    const qt = textOf(q);
    const at2 = textOf(a);
    if (qt.length > 6 && qt.length < 200 && at2.length > 20) out.push([qt, at2]);
  }
  return out;
}

function breadcrumbsOf(html, url, name) {
  const m = html.match(/<nav class="crumbs"[^>]*>([\s\S]*?)<\/nav>/i);
  if (!m) return null;
  const items = [];
  const re = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let x;
  while ((x = re.exec(m[1]))) {
    const label = textOf(x[2]);
    if (!label) continue;
    let href = '';
    try { href = new URL(x[1], url).href; } catch (err) { continue; }
    items.push({ '@type': 'ListItem', position: items.length + 1, name: label, item: href });
  }
  if (!items.length) return null;
  items.push({ '@type': 'ListItem', position: items.length + 1, name: name || 'Page', item: url });
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items };
}

function ensureSchema(html, rel) {
  const url = pageUrlOf(rel);
  /* every Organization node for the site names the accounts it runs, so the
     engines can tie the pages to one entity */
  const same = JSON.stringify(SAME_AS);
  html = html.replace(/\{"@type":"Organization","name":"Tube Media"(?:,"url":"https:\/\/youtubemedia\.com\/")?\}/g,
    (m) => m.replace(/\}$/, ',"sameAs":' + same + '}'));
  const name = cleanTitle(html).replace(/\s*[—|]\s*Tube Media.*$/i, '').trim() || 'Tube Media';
  const desc = descriptionOf(html);
  const date = gitDate(rel) || today;
  const add = [];
  if (html.indexOf('"FAQPage"') < 0) {
    const pairs = faqPairs(html);
    if (pairs.length) {
      add.push(jsonLd({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: pairs.slice(0, 10).map(([q, a]) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a }
        }))
      }));
    }
  }
  if (html.indexOf('"BreadcrumbList"') < 0) {
    const crumbs = breadcrumbsOf(html, url, name);
    if (crumbs) add.push(jsonLd(crumbs));
  }
  if (html.indexOf('application/ld+json') < 0) {
    const node = {
      '@context': 'https://schema.org',
      '@type': rel.startsWith('guides/') || rel.startsWith('reports/') ? 'Article' : 'WebPage',
      name,
      url,
      description: desc,
      inLanguage: 'en',
      isPartOf: { '@type': 'WebSite', name: 'Tube Media', url: SITE + '/' },
      publisher: { '@type': 'Organization', name: 'Tube Media', url: SITE + '/', sameAs: SAME_AS }
    };
    if (node['@type'] === 'Article') {
      node.author = { '@type': 'Organization', name: 'Tube Media', url: SITE + '/' };
      node.datePublished = date;
      node.dateModified = date;
      node.mainEntityOfPage = url;
    }
    add.push(jsonLd(node));
  }
  if (!add.length) return html;
  const at = html.indexOf('</head>');
  if (at < 0) return html;
  return html.slice(0, at) + add.join('\n') + '\n' + html.slice(at);
}

function gitDate(rel) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', rel], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : '';
  } catch (e) {
    return '';
  }
}

const today = new Date().toISOString().slice(0, 10);

/* search-console ownership tokens live in verify.json at the repository root:
   {"google": "…", "bing": "…"}. While a value is empty its tag is left off. */
let VERIFY = {};
try {
  VERIFY = JSON.parse(await readFile(path.join(ROOT, 'verify.json'), 'utf8')) || {};
} catch (err) {
  VERIFY = {};
}
const VERIFY_TAGS = [
  ['google-site-verification', String(VERIFY.google || '').trim()],
  ['msvalidate.01', String(VERIFY.bing || '').trim()]
].filter((row) => row[1]);
function ensureVerify(html) {
  let out = html;
  for (const [name, token] of VERIFY_TAGS) {
    if (out.indexOf('name="' + name + '"') > -1) continue;
    out = addHeadTag(out, 'name="' + name + '"', '<meta name="' + name + '" content="' + escAttr(token) + '">');
  }
  return out;
}

/* ---- the first screen inline: css/critical.css goes into every page's head,
   and the full stylesheet is fetched without blocking the first paint, with a
   noscript link for browsers that do not run the swap ---- */
let CRITICAL_CSS = '';
try { CRITICAL_CSS = (await readFile(path.join(ROOT, 'css', 'critical.css'), 'utf8')).replace(/\s+/g, ' ').trim(); } catch (err) { CRITICAL_CSS = ''; }
const CRITICAL_BLOCK_RE = /<style data-critical>[\s\S]*?<\/style>\n?/;
const CRITICAL_PRE_RE = /<link rel="preload" as="style" href="([^"]*css\/styles(?:\.min)?\.css(?:\?[^"]*)?)"[^>]*>/;
const CRITICAL_LINK_RE = /<link rel="stylesheet" href="([^"]*css\/styles(?:\.min)?\.css(?:\?[^"]*)?)"[^>]*>/;
function ensureCritical(html) {
  if (!CRITICAL_CSS) return html;
  const found = html.match(CRITICAL_PRE_RE) || html.match(CRITICAL_LINK_RE);
  if (!found) return html;
  const href = found[1];
  const block = '<style data-critical>' + CRITICAL_CSS + '</style>\n';
  const pre = '<link rel="preload" as="style" href="' + href + '" onload="this.onload=null;this.rel=\'stylesheet\'">';
  let out = html.replace(CRITICAL_BLOCK_RE, '');
  if (CRITICAL_PRE_RE.test(out)) {
    return out.replace(CRITICAL_PRE_RE, () => block + pre);
  }
  return out.replace(CRITICAL_LINK_RE, () => block + pre + '\n<noscript><link rel="stylesheet" href="' + href + '"></noscript>');
}

const files = await htmlFiles(ROOT, []);
let changed = 0;
const added = { robots: 0, canonical: 0, keywords: 0, twitter: 0, schema: 0 };
for (const rel of files) {
  const file = path.join(ROOT, rel);
  let html = await readFile(file, 'utf8');
  const before = html;
  /* an old address that only redirects to the current page stays bare: no
     script, no schema, nothing for a crawler to read on the way through */
  if (/http-equiv="refresh"/i.test(html)) continue;
  /* the embeddable chart table is a standalone page with inline styles and no
     script: other sites iframe it, so the SEO pass leaves it exactly as built */
  if (rel === 'dancehall/artist-100-embed.html') continue;
  const notFound = /data-page="not-found"/.test(html);
  /* the Facebook page carries one address everywhere: the www form of the page
     the site links to now, with the older address rewritten where it remains */
  html = html.replace(/https:\/\/(?:www\.)?facebook\.com\/(?:tuffchinrecords|DancehallWorld)\/?(?:#)?/g,
    'https://www.facebook.com/DancehallWorld');
  const prefix = notFound ? '/' : '../'.repeat(Math.max(0, rel.split('/').length - 1));
  html = addLinks(html, 'Tools', TOOLS, prefix, null);
  html = addLinks(html, 'Guides', GUIDES, prefix, null);
  html = addLinks(html, 'Site', SITE_LINKS, prefix, { href: 'terms.html' });
  html = setMainMenu(html, prefix);
  html = addOgImage(html);
  /* the head: robots, canonical, keywords, the social card, structured data */
  const had = (re) => re.test(html);
  const schemasBefore = (html.match(/application\/ld\+json/g) || []).length;
  const flags = {
    robots: had(/name="robots"/),
    canonical: had(/rel="canonical"/),
    keywords: had(/name="keywords"/),
    twitter: had(/name="twitter:title"/),
    schema: schemasBefore > 0
  };
  html = ensureHead(html, rel);
  html = ensureSchema(html, rel);
  /* the web search page carries no ad code, so a search stays off the record */
  html = ensureConsent(html);
  if (rel !== 'web.html') html = ensureAdsense(html);
  html = ensureVerify(html);
  html = ensureCritical(html);
  html = ensureByline(html, rel);
  html = fixEntities(html);
  /* every address the page names for itself or the site uses the clean form */
  html = cleanPageUrls(html, rel);
  /* a wire story with too little of its own text stays out of the index */
  if (/^(news|dancehall)\/posts\//.test(rel)) {
    const words = storyWords(html);
    if (words !== null && words < THIN_WORDS) html = markThinStories(html);
  }
  if (!flags.robots && /name="robots"/.test(html)) added.robots += 1;
  if (!flags.canonical && /rel="canonical"/.test(html)) added.canonical += 1;
  if (!flags.keywords && /name="keywords"/.test(html)) added.keywords += 1;
  if (!flags.twitter && /name="twitter:title"/.test(html)) added.twitter += 1;
  if ((html.match(/application\/ld\+json/g) || []).length > schemasBefore) added.schema += 1;
  if (html !== before) {
    await writeFile(file, html, 'utf8');
    changed += 1;
    console.log('[seo] updated ' + rel);
  }
}
console.log('[seo] footer links + share image: ' + changed + ' of ' + files.length + ' pages updated');
console.log('[seo] head tags added — robots: ' + added.robots + ', canonical: ' + added.canonical +
  ', keywords: ' + added.keywords + ', twitter card: ' + added.twitter + ', schema: ' + added.schema);

/* sitemap lastmod from each file's last commit date, locs in clean form */
const smFile = path.join(ROOT, 'sitemap.xml');
let sm = await readFile(smFile, 'utf8');
const smBefore = sm;
/* an address whose page says noindex is not offered to the crawler */
const noindexLocs = new Set();
for (const rel of files) {
  if (!/\.html$/i.test(rel)) continue;
  let page = '';
  try { page = await readFile(path.join(ROOT, rel), 'utf8'); } catch (err) { continue; }
  const robots = (page.match(/<meta name="robots" content="([^"]*)"/i) || [])[1] || '';
  if (/noindex/i.test(robots)) noindexLocs.add(pageUrlOf(rel));
}
sm = sm.replace(/<url>[\s\S]*?<\/url>/g, (block) => {
  const loc = (block.match(/<loc>([^<]+)<\/loc>/) || [])[1] || '';
  if (!loc) return block;
  if (noindexLocs.has(cleanAbs(loc))) return '';
  let rel = loc.replace(/^https?:\/\/[^/]+\/?/, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  else if (!/\.[a-z0-9]+$/i.test(rel)) rel += '.html';
  const date = gitDate(rel) || today;
  let out = block.replace(/\s*<lastmod>[^<]*<\/lastmod>/g, '');
  out = out.replace(/<loc>[^<]*<\/loc>/, '<loc>' + cleanAbs(loc) + '</loc>');
  return out.replace('</loc>', '</loc>\n    <lastmod>' + date + '</lastmod>');
});
/* one entry per address: a script that added a page twice leaves one */
const seenLoc = new Set();
sm = sm.replace(/(\s*)<url>[\s\S]*?<\/url>/g, (block) => {
  const loc = (block.match(/<loc>([^<]+)<\/loc>/) || [])[1] || '';
  if (!loc) return block;
  if (seenLoc.has(loc)) return '';
  seenLoc.add(loc);
  return block;
});
if (sm !== smBefore) {
  await writeFile(smFile, sm, 'utf8');
  console.log('[seo] updated sitemap');
} else {
  console.log('[seo] sitemap already up to date');
}

/* the news sitemap's entries are clean addresses too */
try {
  const nsFile = path.join(ROOT, 'news-sitemap.xml');
  const ns = await readFile(nsFile, 'utf8');
  const cleaned = ns.replace(/(<loc>)(https?:\/\/[^<]+)(<\/loc>)/g, (m, a, u, b) => a + cleanAbs(u) + b);
  if (cleaned !== ns) {
    await writeFile(nsFile, cleaned, 'utf8');
    console.log('[seo] updated news sitemap');
  }
} catch (err) { /* no news sitemap */ }

/* the plain summary kept for answer engines names the same clean addresses */
try {
  const llmsFile = path.join(ROOT, 'llms.txt');
  const llms = await readFile(llmsFile, 'utf8');
  const cleaned = llms.replace(/https?:\/\/(?:www\.)?youtubemedia\.com(\/[^\s)"'<>]*)/gi, (m, p) => {
    const q = p.search(/[?#]/);
    const pathPart = q > -1 ? p.slice(0, q) : p;
    const rest = q > -1 ? p.slice(q) : '';
    return SITE + cleanSitePath(pathPart) + rest;
  });
  if (cleaned !== llms) {
    await writeFile(llmsFile, cleaned, 'utf8');
    console.log('[seo] updated llms.txt');
  }
} catch (err) { /* no llms file */ }

/* ---- 404s Search Console still has on record ----
   A story page that was once on disk and has since gone (a duplicate folded
   into the kept copy, a post dropped by a cleanup) gets a 301 in _redirects,
   to the kept copy when there is one and otherwise to its section. The block
   between the markers is rebuilt each run; an address another block already
   redirects is left to it. */
try {
  const rPath = path.join(ROOT, '_redirects');
  let rtxt = '';
  try { rtxt = await readFile(rPath, 'utf8'); } catch (err) { rtxt = ''; }
  const OPEN = '# pages that left the site — managed by scripts/seo.mjs';
  const CLOSE = '# end seo redirects';
  const escReLine = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blockRe = new RegExp('\\n?' + escReLine(OPEN) + '[\\s\\S]*?' + escReLine(CLOSE) + '\\n?');
  /* this block is rebuilt from scratch each run, so its own lines do not count
     as another block's rules */
  const baseTxt = rtxt.replace(blockRe, '').replace(/\s+$/, '');
  const hasRule = new Set(
    baseTxt.split('\n').map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !/^https?:\/\//i.test(l))
      .map((l) => l.split(/\s+/)[0])
  );
  let deleted = [];
  try {
    deleted = execFileSync('git', ['log', '--diff-filter=D', '--name-only', '--pretty=format:', '--', 'news/posts', 'dancehall/posts'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 16 * 1024 * 1024
    }).split('\n').map((s) => s.trim()).filter(Boolean);
  } catch (err) { deleted = []; }
  const onDisk = new Map();
  for (const folder of ['news/posts', 'dancehall/posts']) {
    try {
      onDisk.set(folder, (await readdir(path.join(ROOT, folder))).filter((n) => /\.html$/i.test(n)));
    } catch (err) { onDisk.set(folder, []); }
  }
  const gone = Array.from(new Set(deleted)).filter((p) => /^(news|dancehall)\/posts\/[a-z0-9-]+\.html$/i.test(p));
  const lines = [];
  for (const rel of gone) {
    const ix = rel.indexOf('/posts/');
    const dir = rel.slice(0, ix);
    const folder = dir + '/posts';
    const file = rel.slice(ix + 7);
    const here = onDisk.get(folder) || [];
    if (here.includes(file)) continue;
    const stem = file.replace(/\.html$/, '');
    const base = stem.replace(/-\d+$/, '');
    const kin = here.filter((n) => {
      const ns = n.replace(/\.html$/, '');
      return ns === base || ns === stem || ns.replace(/-\d+$/, '') === stem || stem.replace(/-\d+$/, '') === ns;
    });
    const target = kin.length === 1 ? '/' + folder + '/' + kin[0].replace(/\.html$/, '') : '/' + dir;
    for (const from of ['/' + folder + '/' + stem + '.html', '/' + folder + '/' + stem]) {
      if (hasRule.has(from) || lines.some((l) => l.startsWith(from + ' '))) continue;
      lines.push(from + '  ' + target + '  301');
    }
  }
  while (lines.length > 300) lines.pop();
  const nextTxt = lines.length ? baseTxt + '\n\n' + OPEN + '\n' + lines.join('\n') + '\n' + CLOSE + '\n' : baseTxt + '\n';
  if (nextTxt !== rtxt) {
    await writeFile(rPath, nextTxt, 'utf8');
    console.log('[seo] redirects filed for ' + Math.round(lines.length / 2) + ' address(es) that left the site');
  }
} catch (err) {
  console.warn('[seo] redirects not updated: ' + err.message);
}
