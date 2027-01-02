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

  /* ---------------- tool 1: earnings ---------------- */
  const initEarnings = () => {
    const form = $('#earnings-form');
    if (!form) return;
    const id = (x) => $('#' + x);
    const els = {
      platform: $('#platform', form), views: $('#views', form), followers: $('#followers', form),
      format: $('#format', form), posts: $('#posts', form), niche: $('#niche', form), region: $('#region', form),
      monthLabel: id('res-month-label'), month: id('res-month'), monthSub: id('res-month-sub'),
      yearLabel: id('res-year-label'), year: id('res-year'),
      unitLabel: id('res-unit-label'), unit: id('res-unit'), unitSub: id('res-unit-sub'),
      goalLabel: id('res-goal-label'), goal: id('res-goal'), note: id('res-note')
    };
    const calc = () => {
      const platform = els.platform ? els.platform.value : 'youtube';
      const views = toNum(els.views);
      const followers = toNum(els.followers);
      const niche = els.niche ? els.niche.value : 'entertainment';
      const region = els.region ? els.region.value : 'tier1';
      const format = els.format ? els.format.value : 'long';
      const posts = Math.max(1, Math.round(toNum(els.posts, 2) || 2));

      if (platform === 'instagram') {
        const m = (BRAND_MULT[niche] ?? 1) * (REGION_BRAND[region] ?? 1);
        const base = DEALS['instagram:post'].range;
        const ppLo = followers / 1000 * base[0] * m;
        const ppHi = followers / 1000 * base[1] * m;
        const lo = ppLo * posts;
        const hi = ppHi * posts;
        const mid = (lo + hi) / 2 / posts;
        els.monthLabel.textContent = 'Brand deals / month';
        els.month.textContent = moneyRange(lo, hi);
        els.monthSub.textContent = followers > 0 ? posts + ' sponsored post' + (posts === 1 ? '' : 's') + ' · ' + compact(followers) + ' followers' : 'add your followers above';
        els.yearLabel.textContent = 'Brand deals / year';
        els.year.textContent = moneyRange(lo * 12, hi * 12);
        els.unitLabel.textContent = 'Per sponsored post';
        els.unit.textContent = moneyRange(ppLo, ppHi);
        els.unitSub.textContent = 'rough rate for one post or Reel';
        els.goalLabel.textContent = 'Posts to hit $1,000/mo';
        els.goal.textContent = mid > 0 ? Math.max(1, Math.ceil(1000 / mid)) + ' posts' : '—';
        els.note.textContent = 'Instagram does not share ad revenue per view with most creators, so this estimate is built from sponsored-post rates for your follower size, niche and audience. Your views figure is not used here.';
        const live = $('#live-result');
        if (live) live.textContent = followers > 0 ? moneyRange(lo, hi) + ' / month' : 'Add your followers above';
        return;
      }

      let lo = 0, hi = 0, rpmLo = 0, rpmHi = 0;
      if (platform === 'youtube') {
        const [lLo, lHi] = ytLongRpm(niche, region);
        const [sLo, sHi] = ytShortsRpm(niche, region);
        if (format === 'shorts') {
          lo = views / 1000 * sLo; hi = views / 1000 * sHi; rpmLo = sLo; rpmHi = sHi;
        } else if (format === 'mixed') {
          const k = views / 2000;
          lo = k * (lLo + sLo); hi = k * (lHi + sHi);
          rpmLo = (lLo + sLo) / 2; rpmHi = (lHi + sHi) / 2;
        } else {
          lo = views / 1000 * lLo; hi = views / 1000 * lHi; rpmLo = lLo; rpmHi = lHi;
        }
        els.note.textContent = 'Estimates assume you are in the YouTube Partner Program (1,000 subscribers plus 4,000 public watch hours in 12 months, or 10M public Shorts views in 90 days). Creators keep 55% of long-form ad revenue; Shorts pay out of a pooled 45% creator fund, which is why the Shorts rate is far lower.';
      } else {
        const [tLo, tHi] = ttRpm(niche, region);
        rpmLo = tLo; rpmHi = tHi;
        lo = views / 1000 * tLo; hi = views / 1000 * tHi;
        els.note.textContent = 'TikTok Creator Rewards pays for qualified views on original videos over one minute: 10,000 followers, 100,000 views in the last 30 days and age 18+. The program runs in selected countries and pays a share of ad revenue, so a viral video can pay very differently to the next one.';
      }
      const mid = (rpmLo + rpmHi) / 2;
      els.monthLabel.textContent = 'Ad revenue / month';
      els.month.textContent = moneyRange(lo, hi);
      els.monthSub.textContent = views > 0 ? 'at ' + compact(views) + ' monthly views' : 'add your views above';
      els.yearLabel.textContent = 'Ad revenue / year';
      els.year.textContent = moneyRange(lo * 12, hi * 12);
      els.unitLabel.textContent = 'Effective RPM';
      els.unit.textContent = rpmHi > 0 ? rateRange(rpmLo, rpmHi) : '$0';
      els.unitSub.textContent = 'per 1,000 views · your share';
      els.goalLabel.textContent = 'Views to hit $1,000/mo';
      els.goal.textContent = mid > 0 ? compact(1000 / mid * 1000) + ' views' : '—';
      const live = $('#live-result');
      if (live) live.textContent = views > 0 ? moneyRange(lo, hi) + ' / month · ' + rateRange(rpmLo, rpmHi) + ' RPM' : 'Add your views above';
    };
    wireShare(form);
    wireTabs(form, calc);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      calc();
      const panel = $('.results-panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    calc();
  };

  /* ---------------- tool 2: brand deals ---------------- */
  const initSponsorship = () => {
    const form = $('#sponsorship-form');
    if (!form) return;
    const id = (x) => $('#' + x);
    const els = {
      platform: $('#platform', form), format: $('#format', form), followers: $('#followers', form),
      views: $('#views', form), niche: $('#niche', form), region: $('#region', form), deals: $('#deals', form),
      dealLabel: id('res-deal-label'), deal: id('res-deal'), dealSub: id('res-deal-sub'),
      monthLabel: id('res-month-label'), month: id('res-month'), monthSub: id('res-month-sub'),
      yearLabel: id('res-year-label'), year: id('res-year'),
      unitLabel: id('res-unit-label'), unit: id('res-unit'), unitSub: id('res-unit-sub'),
      goalLabel: id('res-goal-label'), goal: id('res-goal'), note: id('res-note')
    };
    const calc = () => {
      const platform = els.platform ? els.platform.value : 'youtube';
      const followers = toNum(els.followers);
      const views = toNum(els.views);
      const niche = els.niche ? els.niche.value : 'entertainment';
      const region = els.region ? els.region.value : 'tier1';
      const deals = Math.max(0, Math.round(toNum(els.deals, 2)));
      const fb = DEFAULT_FORMAT[platform] || 'dedicated';
      let format = els.format ? els.format.value : fb;
      if (!DEALS[platform + ':' + format]) format = fb;
      const deal = DEALS[platform + ':' + format];
      const m = (BRAND_MULT[niche] ?? 1) * (REGION_BRAND[region] ?? 1);
      const uLo = deal.range[0] * m;
      const uHi = deal.range[1] * m;
      const basis = deal.basis === 'views' ? views : followers;
      const dLo = basis / 1000 * uLo;
      const dHi = basis / 1000 * uHi;
      const mid = (dLo + dHi) / 2;
      els.dealLabel.textContent = 'Per sponsored deal';
      els.deal.textContent = moneyRange(dLo, dHi);
      els.dealSub.textContent = basis > 0 ? 'based on ' + compact(basis) + (deal.basis === 'views' ? ' average views' : ' followers') : 'add your numbers above';
      els.monthLabel.textContent = 'Deals / month';
      els.month.textContent = moneyRange(dLo * deals, dHi * deals);
      els.monthSub.textContent = deals + ' deal' + (deals === 1 ? '' : 's') + ' a month';
      els.yearLabel.textContent = 'Deals / year';
      els.year.textContent = moneyRange(dLo * deals * 12, dHi * deals * 12);
      els.unitLabel.textContent = 'Rate per 1,000';
      els.unit.textContent = rateRange(uLo, uHi);
      els.unitSub.textContent = deal.basis === 'views' ? 'per 1,000 average views' : 'per 1,000 followers';
      els.goalLabel.textContent = 'Deals to hit $1,000/mo';
      els.goal.textContent = mid > 0 ? Math.max(1, Math.ceil(1000 / mid)) + ' deals' : '—';
      els.note.textContent = 'Brand deal rates move with format, exclusivity, usage rights and how well the brand knows you. Use this as the opening number in the conversation, not the final one — ' + (FORMAT_LABEL[platform + ':' + format] || 'sponsored') + ' rates are pegged to ' + (deal.basis === 'views' ? 'per 1,000 average views' : 'per 1,000 followers') + '.';
      const live = $('#live-result');
      if (live) live.textContent = basis > 0 ? moneyRange(dLo, dHi) + ' per deal · ' + deals + ' / month' : 'Add your numbers above';
    };
    wireShare(form);
    wireTabs(form, calc);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      calc();
      const panel = $('.results-panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    calc();
  };

  /* ---------------- tool 3: engagement ---------------- */
  const initEngagement = () => {
    const form = $('#engagement-form');
    if (!form) return;
    const id = (x) => $('#' + x);
    const els = {
      platform: $('#platform', form), followers: $('#followers', form), likes: $('#likes', form), comments: $('#comments', form),
      rate: id('res-rate'), bench: id('res-bench'), tier: id('res-tier'),
      verdict: id('res-verdict'), interactions: id('res-interactions'),
      verdictCard: id('res-verdict-card'), note: id('res-note')
    };
    const calc = () => {
      const platform = els.platform ? els.platform.value : 'instagram';
      const followers = toNum(els.followers);
      const interactions = toNum(els.likes) + toNum(els.comments);
      const er = followers > 0 ? interactions / followers * 100 : 0;
      const bench = benchFor(platform, followers);
      const tier = tierFor(followers);
      els.rate.textContent = followers > 0 ? pct(er) : '—';
      els.bench.textContent = pct(bench.lo) + ' – ' + pct(bench.hi);
      els.tier.textContent = followers > 0 ? tier[0] + ' (' + tier[1] + ')' : '—';
      els.interactions.textContent = followers > 0 ? compact(interactions) : '—';
      let verdict = 'Add your numbers', tone = '';
      if (followers > 0) {
        if (er >= bench.hi) { verdict = 'Above benchmark'; tone = 'good'; }
        else if (er >= bench.lo) { verdict = 'Inside the benchmark'; tone = 'mid'; }
        else { verdict = 'Below benchmark'; tone = 'warn'; }
      }
      els.verdict.textContent = verdict;
      if (els.verdictCard) {
        els.verdictCard.classList.remove('result-card--good', 'result-card--warn', 'result-card--mid');
        if (tone) els.verdictCard.classList.add('result-card--' + tone);
      }
      els.note.textContent = platform === 'youtube'
        ? 'Engagement here is (likes + comments) ÷ subscribers. YouTube average is roughly 2–6%, and brands happily pay more for a small channel with a loud audience than a big quiet one.'
        : platform === 'tiktok'
          ? 'Engagement here is (likes + comments) ÷ followers. TikTok averages are higher than other platforms (roughly 3–10%), so a below-benchmark TikTok still looks healthy anywhere else.'
          : 'Engagement here is (likes + comments) ÷ followers. Instagram benchmark sits around 1–5% depending on size, and nano and micro creators usually sit at the top of that range.';
      const live = $('#live-result');
      if (live) live.textContent = followers > 0 ? pct(er) + ' · ' + verdict : 'Add followers, likes and comments';
      if (followers > 0 && er > 100) els.note.textContent = 'Likes + comments are higher than your followers, so this rate is over 100% — check you entered average likes per post, not total likes. ' + els.note.textContent;
    };
    wireShare(form);
    wireTabs(form, calc);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      calc();
      const panel = $('.results-panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    calc();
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
  const initNews = () => {
    const list = $('#news-list'), filters = $('#news-filters'), search = $('#news-search');
    if (!list) return;
    let items = [];
    const render = () => {
      const btn = filters ? filters.querySelector('[aria-pressed="true"]') : null;
      const active = btn ? btn.dataset.filter || 'all' : 'all';
      const q = search ? search.value.trim().toLowerCase() : '';
      const visible = items.filter((it) => {
        if (active !== 'all' && (it.category || 'creator') !== active) return false;
        if (!q) return true;
        return ((it.title || '') + ' ' + (it.excerpt || '') + ' ' + (it.source || '')).toLowerCase().includes(q);
      });
      list.textContent = '';
      if (!visible.length) {
        const empty = document.createElement('p');
        empty.className = 'news-note';
        empty.textContent = 'No stories match that filter yet. Try another category or clear the search.';
        list.appendChild(empty);
        return;
      }
      visible.slice(0, 48).forEach((it) => list.appendChild(newsCard(it)));
    };
    if (filters) {
      $$('[data-filter]', filters).forEach((b) => b.addEventListener('click', () => {
        $$('[data-filter]', filters).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        render();
      }));
    }
    if (search) search.addEventListener('input', render);
    loadNews().then((loaded) => { items = loaded; render(); });
  };
  const whenIdle = (fn) => {
    if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 2500 });
    else setTimeout(fn, 250);
  };
  const initHomeNews = () => {
    const list = $('#home-news-list');
    if (!list) return;
    whenIdle(() => loadNews().then((items) => {
      list.textContent = '';
      items.slice(0, 3).forEach((it) => list.appendChild(newsCard(it)));
    }));
  };
  const initAiNews = () => {
    const list = $('#ai-news-list');
    if (!list) return;
    whenIdle(() => loadAiNews().then((items) => {
      list.textContent = '';
      items.slice(0, 6).forEach((it) => list.appendChild(newsCard(it)));
    }));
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

  /* ---------------- AI video analyzer ---------------- */
  const initAi = () => {
    const form = $('#ai-form');
    if (!form) return;
    const gate = $('#ai-gate');
    const app = $('#ai-app');
    const KEY = 'tm_ai_unlocked';
    const hasKey = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
    const showApp = () => { if (gate) gate.hidden = true; if (app) app.hidden = false; };
    if (gate) {
      const btn = $('#ai-unlock');
      if (btn) btn.addEventListener('click', () => {
        try { localStorage.setItem(KEY, '1'); } catch (e) { /* ignore */ }
        showApp();
      });
    }
    if (hasKey()) showApp();

    const el = (x) => document.getElementById(x);
    const out = {
      results: el('ai-results'), title: el('ai-video-title'), meta: el('ai-video-meta'),
      score: el('ai-score'), scoreNote: el('ai-score-note'), earn: el('ai-earn'),
      earnSub: el('ai-earn-sub'), rpm: el('ai-rpm'), points: el('ai-points'),
      ideas: el('ai-ideas'), prompt: el('ai-prompt'), card: el('ai-video-card'),
      url: el('ai-url'), niche: el('ai-niche'), region: el('ai-region')
    };

    const STOP = /^(the|a|an|and|or|of|to|in|on|for|with|my|your|how|why|what|is|are|i|this|that|it|at|by|from|you|we|best|new|top|vs|me|get|got|do|does|did|can|will|not|no|so|but|if)$/i;
    const POWER = /\b(secret|free|best|worst|honest|actually|tested|stop|mistake|mistakes|proven|easy|fast|quick|truth|real|never|must|ultimate|complete|guide|review|how|why|money|first|last|new|2026|2025)\b|\$|\d/i;

    const parseId = (v) => {
      const s = String(v || '').trim();
      const m = s.match(/(?:v=|\/shorts\/|youtu\.be\/|\/embed\/|\/live\/)([\w-]{11})/) || s.match(/^([\w-]{11})$/);
      return m ? m[1] : '';
    };

    const scoreTitle = (t) => {
      const s = String(t || '').trim();
      const len = s.length;
      const notes = [];
      let score = 40;
      if (len >= 35 && len <= 65) { score += 20; notes.push('Length: ' + len + ' characters — good, it fits a phone without being cut off.'); }
      else if (len < 35) { score -= 5; notes.push('Length: ' + len + ' characters — short. Add the specific result or a number.'); }
      else { score -= 10; notes.push('Length: ' + len + ' characters — long. The end gets cut off on phones; aim for 40–65.'); }
      if (/\d/.test(s)) { score += 12; notes.push('Has a number — numbers set expectations and lift click-through.'); }
      else notes.push('No number — add one (days, steps, dollars, a year).');
      if (POWER.test(s)) { score += 10; notes.push('Uses a power word or hook — good.'); }
      else notes.push('No power word — try: how, actually, tested, honest, worst, $ or a year.');
      if (/[([|]/.test(s) || /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(s)) { score += 8; notes.push('Uses brackets or an emoji — breaks the pattern in the feed.'); }
      if (/^[A-Z0-9\s!?.$&%]{14,}$/.test(s)) { score -= 10; notes.push('Mostly ALL CAPS — reads like spam and gets cut off.'); }
      if (/\b(how|why|what|stop|never|actually|tested)\b/i.test(s)) { score += 6; notes.push('Opens with a hook word — good for search and the feed.'); }
      if (/\?$/.test(s)) { score -= 4; notes.push('Ends in a question mark — a statement usually out-clicks a question.'); }
      score = Math.max(0, Math.min(100, score));
      return { score, notes };
    };

    const keywordsOf = (t) => {
      const words = String(t || '').replace(/[^\w\s$']/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.test(w));
      return words.slice(0, 4).join(' ').trim() || 'your topic';
    };

    const safeTitle = (v) => String(v || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 140).trim();

    const loadMeta = (url) => new Promise((resolve) => {
      const cb = 'tmMeta' + Math.random().toString(36).slice(2);
      let done = false;
      const finish = (data) => {
        if (done) return;
        done = true;
        try { delete window[cb]; } catch (e) { /* ignore */ }
        resolve(data || null);
      };
      window[cb] = (data) => finish(data);
      const s = document.createElement('script');
      s.src = 'https://noembed.com/embed?url=' + encodeURIComponent(url) + '&callback=' + cb;
      s.async = true;
      s.onerror = () => finish(null);
      document.head.appendChild(s);
      setTimeout(() => finish(null), 6000);
    });

    const analyze = async () => {
      const raw = out.url ? out.url.value.trim() : '';
      const id = parseId(raw);
      const niche = out.niche ? out.niche.value : 'entertainment';
      const region = out.region ? out.region.value : 'tier1';
      const link = id ? 'https://www.youtube.com/watch?v=' + id : raw;

      if (out.results) out.results.hidden = false;
      if (!id && !raw) {
        if (out.title) out.title.textContent = 'Paste a YouTube link first';
        if (out.meta) out.meta.textContent = 'Example: https://www.youtube.com/watch?v=… — a full link, a Shorts link or just the 11-character video ID.';
        if (out.score) out.score.textContent = '—';
        if (out.earn) out.earn.textContent = '—';
        if (out.rpm) out.rpm.textContent = '—';
        if (out.points) out.points.textContent = '';
        if (out.ideas) out.ideas.textContent = '';
        if (out.prompt) out.prompt.value = '';
        return;
      }

      const data = raw ? await loadMeta(link) : null;
      const title = data ? safeTitle(data.title) : '';
      const channel = data ? safeTitle(data.author_name) : '';

      if (out.title) out.title.textContent = title || (id ? 'Video ' + id : 'Video');
      if (out.meta) out.meta.textContent = channel
        ? channel + (title ? ' · public title read' : ' · title unavailable')
        : (title ? 'Public title read' : 'Title unavailable — private, age-restricted or the lookup timed out. The earnings range below still works.');

      const t = scoreTitle(title || 'Video');
      if (out.score) out.score.textContent = t.score + '/100';
      if (out.scoreNote) out.scoreNote.textContent = title
        ? (t.score >= 75 ? 'strong packaging' : t.score >= 55 ? 'solid — a couple of fixes' : 'needs work before you post')
        : 'title could not be read — earnings range only';
      if (out.card) out.card.classList.remove('result-card--good', 'result-card--warn', 'result-card--mid');

      const isShort = /\/shorts\//.test(raw) || /#shorts/i.test(title);
      const [rLo, rHi] = isShort ? ytShortsRpm(niche, region) : ytLongRpm(niche, region);
      const earnLo = rLo * 100;
      const earnHi = rHi * 100;
      if (out.earn) out.earn.textContent = moneyRange(earnLo, earnHi);
      if (out.earnSub) out.earnSub.textContent = 'at 100,000 views · ' + (isShort ? 'Shorts' : 'long-form') + ' · 2026 rates';
      if (out.rpm) out.rpm.textContent = rateRange(rLo, rHi);

      if (out.points) {
        out.points.textContent = '';
        t.notes.forEach((n) => {
          const li = document.createElement('li');
          li.textContent = n;
          out.points.appendChild(li);
        });
      }

      const kw = keywordsOf(title);
      const ideas = [
        'I tested ' + kw + ' for 30 days — here is what happened',
        kw + ': the honest 2026 guide',
        '3 ' + kw + ' mistakes costing you views',
        'How much ' + kw + ' actually pays in 2026'
      ];
      if (out.ideas) {
        out.ideas.textContent = '';
        ideas.forEach((idea) => {
          const li = document.createElement('li');
          li.textContent = idea;
          out.ideas.appendChild(li);
        });
      }

      if (out.prompt) {
        out.prompt.value =
          'You are a YouTube growth editor. Analyse this video and give specific, practical notes.\n\n' +
          'Video: ' + link + '\n' +
          'Title: ' + (title || '(could not read)') + '\n' +
          'Channel: ' + (channel || '(unknown)') + '\n' +
          'Niche: ' + niche + ' · Main audience region: ' + region + '\n' +
          'Estimated RPM range: ' + rateRange(rLo, rHi) + ' · at 100,000 views: ' + moneyRange(earnLo, earnHi) + '\n\n' +
          '1. Was this title as good as it could be? Give 3 rewrites that keep the promise and add a specific number or result.\n' +
          '2. What should the thumbnail show to earn the click this title did not get? Describe it in one sentence.\n' +
          '3. What should the first 30 seconds do, in order, to keep people watching?\n' +
          '4. Name the one thing in the video description that is most likely to be missing.\n' +
          '5. What follow-up video should be made next, and what title should it have?\n';
      }
    };

    form.addEventListener('submit', (e) => { e.preventDefault(); analyze(); });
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

  /* ---------------- media downloader: the right download link from any link ---------------- */
  const initDownloader = () => {
    const form = $('#dl-form');
    if (!form) return;
    const input = $('#dl-url');
    const live = $('#dl-live');
    const panel = $('#dl-results');
    const kindEl = $('#dl-kind');
    const titleEl = $('#dl-title');
    const linksEl = $('#dl-links');
    const noteEl = $('#dl-note');
    if (!input || !linksEl) return;

    const EXT = {
      image: 'jpg jpeg png gif webp bmp avif svg ico heic tif tiff',
      video: 'mp4 mov webm mkv m4v avi 3gp',
      audio: 'mp3 m4a wav ogg flac aac opus',
      doc: 'pdf epub doc docx ppt pptx xls xlsx csv txt zip rar gz apk'
    };
    const extKind = (ext) => {
      const e = String(ext || '').toLowerCase();
      if (!e) return '';
      if (EXT.image.split(' ').indexOf(e) > -1) return 'image';
      if (EXT.video.split(' ').indexOf(e) > -1) return 'video';
      if (EXT.audio.split(' ').indexOf(e) > -1) return 'audio';
      if (EXT.doc.split(' ').indexOf(e) > -1) return 'doc';
      return '';
    };
    const safeName = (s) => String(s || '').replace(/[^\w\-.]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'tube-media-file';
    const mediaHref = (url, name) => '/api/media?url=' + encodeURIComponent(url) + '&name=' + encodeURIComponent(name || 'tube-media-file');
    const clean = (s) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 150).trim();

    const meta = (url) => new Promise((resolve) => {
      const cb = 'tmDl' + Math.random().toString(36).slice(2);
      let done = false;
      const fin = (d) => {
        if (done) return;
        done = true;
        try { delete window[cb]; } catch (e) { /* ignore */ }
        resolve(d || null);
      };
      window[cb] = (d) => fin(d);
      const s = document.createElement('script');
      s.src = 'https://noembed.com/embed?url=' + encodeURIComponent(url) + '&callback=' + cb;
      s.async = true;
      s.onerror = () => fin(null);
      document.head.appendChild(s);
      setTimeout(() => fin(null), 6000);
    });

    const exists = (url) => new Promise((resolve) => {
      const img = new Image();
      let done = false;
      const fin = (v) => { if (done) return; done = true; resolve(v); };
      img.onload = () => fin(true);
      img.onerror = () => fin(false);
      img.src = url;
      setTimeout(() => fin(false), 4000);
    });

    const outKind = (t) => { if (kindEl) kindEl.textContent = t; };
    const outTitle = (t) => { if (titleEl) titleEl.textContent = t; };
    const setNote = (t) => {
      if (!noteEl) return;
      noteEl.textContent = t || '';
      noteEl.hidden = !t;
    };

    const addItem = (item) => {
      const card = document.createElement('div');
      card.className = 'dl-item';
      if (item.tag) {
        const tag = document.createElement('span');
        tag.className = 'dl-meta';
        tag.textContent = item.tag;
        card.appendChild(tag);
      }
      if (item.title) {
        const h = document.createElement('h3');
        h.textContent = item.title;
        card.appendChild(h);
      }
      if (item.text) {
        const p = document.createElement('p');
        p.textContent = item.text;
        card.appendChild(p);
      }
      const actions = document.createElement('div');
      actions.className = 'dl-actions';
      if (item.url && item.save) {
        if (item.stream) {
          const a = document.createElement('a');
          a.className = 'btn btn--sm';
          a.href = mediaHref(item.url, item.name);
          a.download = item.name || 'tube-media-file';
          a.rel = 'noopener';
          a.textContent = item.save;
          actions.appendChild(a);
        } else {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn btn--sm';
          b.textContent = item.save;
          b.dataset.dl = item.url;
          b.dataset.name = item.name || 'tube-media-file';
          actions.appendChild(b);
        }
      }
      if (item.url && item.open) {
        const a = document.createElement('a');
        a.className = item.save ? 'btn btn--sm btn--ghost' : 'btn btn--sm';
        a.href = item.url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = item.open === true ? 'Open' : item.open;
        actions.appendChild(a);
      }
      if (item.url && item.copy) {
        const c = document.createElement('button');
        c.type = 'button';
        c.className = 'btn btn--sm btn--ghost';
        c.textContent = 'Copy link';
        c.dataset.copyUrl = item.url;
        actions.appendChild(c);
      }
      card.appendChild(actions);
      linksEl.appendChild(card);
    };

    linksEl.addEventListener('click', async (e) => {
      const b = e.target && e.target.closest ? e.target.closest('button[data-dl], button[data-copy-url]') : null;
      if (!b) return;
      if (b.dataset.copyUrl) {
        const ok = await copyText(b.dataset.copyUrl);
        const oldCopy = b.textContent;
        b.textContent = ok ? 'Copied' : 'Copy failed';
        setTimeout(() => { b.textContent = oldCopy; }, 1600);
        return;
      }
      const url = b.dataset.dl;
      const name = b.dataset.name || 'tube-media-file';
      const old = b.textContent;
      b.disabled = true;
      b.textContent = 'Preparing…';
      let ok = false;
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (res.ok) {
          const blob = await res.blob();
          const href = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = href;
          a.download = name;
          a.rel = 'noopener';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(href), 5000);
          ok = true;
        }
      } catch (err) { ok = false; }
      if (ok) {
        b.textContent = 'Saved';
        if (live) live.textContent = 'Saved — check your downloads';
      } else {
        window.open(url, '_blank', 'noopener');
        b.textContent = 'Opened — save it';
        if (live) live.textContent = 'Opened in a new tab — long-press (phone) or right-click (computer) and choose Save';
      }
      setTimeout(() => { b.disabled = false; b.textContent = old; }, 2400);
    });

    const run = async () => {
      const raw = input.value.trim();
      linksEl.textContent = '';
      setNote('');
      if (panel) panel.hidden = false;
      if (!raw) {
        outKind('Paste a link');
        outTitle('Paste a link above, then tap “Get download link”.');
        if (live) live.textContent = 'Paste a link first';
        return;
      }
      let u = null;
      try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw); } catch (e) { u = null; }
      if (!u || !/^https?:$/i.test(u.protocol)) {
        outKind('Paste a link');
        outTitle('That is not a full link. Try https://… (or a link that ends in .jpg, .mp3 or .pdf).');
        if (live) live.textContent = 'Check the link and try again';
        return;
      }
      if (live) live.textContent = 'Reading your link…';

      const host = u.hostname.replace(/^www\./i, '').toLowerCase();
      const path = u.pathname;
      const file = decodeURIComponent(path.split('/').pop() || '');
      const ext = (path.toLowerCase().match(/\.([a-z0-9]{2,5})$/) || [])[1] || '';
      const ytHost = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(host);
      const ytId = (() => {
        if (!ytHost) return '';
        if (/(^|\.)youtu\.be$/.test(host)) return (path.split('/')[1] || '').slice(0, 11);
        const v = u.searchParams.get('v');
        if (v && /^[\w-]{11}$/.test(v)) return v;
        const m = path.match(/\/(shorts|live|embed|v)\/([\w-]{11})/);
        return m ? m[2] : '';
      })();

      if (ytId) {
        const isShort = /\/shorts\//i.test(path);
        const isLive = /\/live\//i.test(path);
        outKind(isShort ? 'YouTube Short' : isLive ? 'YouTube live' : 'YouTube video');
        outTitle('Reading the title…');
        const watchUrl = isShort ? 'https://www.youtube.com/shorts/' + ytId : 'https://www.youtube.com/watch?v=' + ytId;
        const info = await meta(watchUrl);
        const title = info && info.title ? clean(info.title) : '';
        const author = info && info.author_name ? clean(info.author_name).slice(0, 80) : '';
        outTitle(title ? title + (author ? ' · ' + author : '') : 'The thumbnail is what this link makes downloadable — pick a size below.');

        const sizes = [
          ['maxresdefault.jpg', 'Full-size thumbnail (up to 1280×720)'],
          ['sddefault.jpg', 'Wide thumbnail (640×480)'],
          ['hqdefault.jpg', 'Standard thumbnail (480×360)'],
          ['mqdefault.jpg', 'Small thumbnail (320×180)']
        ];
        const urls = sizes.map(([f]) => 'https://i.ytimg.com/vi/' + ytId + '/' + f);
        const checks = await Promise.all(urls.map((x) => exists(x)));
        let any = false;
        sizes.forEach(([f, label], i) => {
          if (!checks[i]) return;
          any = true;
          addItem({
            tag: 'Thumbnail · JPG',
            title: label,
            text: urls[i],
            url: urls[i],
            save: 'Download JPG',
            name: safeName('youtube-' + ytId + '-' + f),
            open: 'Open',
            copy: true
          });
        });
        if (!any) {
          addItem({
            tag: 'Thumbnail · JPG',
            title: 'Standard thumbnail (480×360)',
            text: urls[2],
            url: urls[2],
            save: 'Download JPG',
            name: safeName('youtube-' + ytId + '-hqdefault.jpg'),
            open: 'Open',
            copy: true
          });
        }
        addItem({
          tag: 'Watch or save the video · official',
          title: 'Open it on YouTube',
          text: 'YouTube does not hand other sites the video file. Watch it here, or save it offline in the YouTube app with Premium.',
          url: watchUrl,
          open: 'Open on YouTube'
        });
        addItem({
          tag: 'Your own upload · official',
          title: 'Download your original in YouTube Studio',
          text: 'If this video is on your channel, YouTube Studio lets you download the file you uploaded.',
          url: 'https://studio.youtube.com/video/' + ytId + '/edit',
          open: 'Open YouTube Studio'
        });
        setNote('A YouTube link publishes its images, not its video file — so the thumbnails above are the real downloads. This page does not rip videos or break YouTube’s terms: watch it, or use YouTube Premium offline downloads; channel owners can download their own upload in YouTube Studio.');
        if (live) live.textContent = 'Download links ready — pick a size above';
        return;
      }

      if (ytHost) {
        const isList = !!u.searchParams.get('list');
        const isChannel = /^\/(@|channel\/|c\/|user\/)/.test(path);
        outKind(isList ? 'YouTube playlist' : isChannel ? 'YouTube channel' : 'YouTube link');
        outTitle('Open it on YouTube, or paste one video link to get its downloads.');
        addItem({
          tag: 'Open',
          title: isList ? 'Open the playlist on YouTube' : isChannel ? 'Open the channel on YouTube' : 'Open the link on YouTube',
          text: u.href,
          url: u.href,
          open: 'Open on YouTube'
        });
        setNote('A playlist or channel link holds many videos. Paste one video link (watch, youtu.be, Shorts or live) to get the thumbnail downloads for that video.');
        if (live) live.textContent = 'Playlist or channel link — paste one video link for downloads';
        return;
      }

      if (/(^|\.)tiktok\.com$/.test(host)) {
        outKind('TikTok link');
        outTitle('TikTok does not publish a downloadable file for other sites.');
        addItem({ tag: 'Open', title: 'Open the post on TikTok', text: u.href, url: u.href, open: 'Open on TikTok' });
        addItem({
          tag: 'Your own upload · official',
          title: 'Save your own video in TikTok Studio',
          text: 'TikTok Studio lets creators download their own uploads.',
          url: 'https://www.tiktok.com/tiktokstudio',
          open: 'Open TikTok Studio'
        });
        setNote('This page cannot pull a video out of TikTok. For your own videos, TikTok Studio gives you the file; for anyone else’s, open the post.');
        if (live) live.textContent = 'TikTok link — open the post or TikTok Studio';
        return;
      }

      if (/(^|\.)instagram\.com$/.test(host)) {
        outKind('Instagram link');
        outTitle('Instagram does not publish a downloadable file for other sites.');
        addItem({ tag: 'Open', title: 'Open the post on Instagram', text: u.href, url: u.href, open: 'Open on Instagram' });
        setNote('Instagram gives other sites no download link. If this is your own post or reel and your account is eligible, open it on Instagram and use the … menu to download it.');
        if (live) live.textContent = 'Instagram link — open the post';
        return;
      }

      const ek = extKind(ext);
      if (ek) {
        const labels = { image: 'Image file', video: 'Video file', audio: 'Audio file', doc: 'Document or file' };
        outKind(labels[ek]);
        outTitle(file || host);
        addItem({
          tag: 'Direct file · .' + ext,
          title: 'The file behind your link',
          text: u.href,
          url: u.href,
          save: 'Download .' + ext,
          name: safeName(file || ('tube-media.' + ext)),
          open: 'Open in new tab',
          copy: true,
          stream: true
        });
        setNote('This link points straight at a file, so the download is the file itself — Tube Media’s media proxy fetches it and saves it straight to your downloads, with no app and no account. If the site refuses the proxy, use Open in new tab and save from there.');
        if (live) live.textContent = 'Direct file — download it above';
        return;
      }

      outKind(host + ' page');
      outTitle('Reading the page…');
      const info = await meta(u.href);
      const title = info && info.title ? clean(info.title) : '';
      const thumb = info && info.thumbnail_url ? String(info.thumbnail_url) : '';

      /* ask our media proxy which video files this page publishes itself */
      let vids = [];
      try {
        const pr = await fetch('/api/media?probe=' + encodeURIComponent(u.href), { headers: { accept: 'application/json' } });
        if (pr.ok) {
          const pd = await pr.json();
          vids = pd && Array.isArray(pd.videos) ? pd.videos : [];
        }
      } catch (err) { vids = []; }
      vids.slice(0, 6).forEach((v) => {
        const vUrl = String((v && v.url) || '');
        if (!/^https?:\/\//i.test(vUrl)) return;
        const vPath = vUrl.split('?')[0];
        const vExt = ((vPath.match(/\.([a-z0-9]{2,5})$/i) || [])[1] || 'mp4').toLowerCase();
        const vLabel = v && v.label ? clean(v.label) : '';
        addItem({
          tag: 'Video · .' + vExt,
          title: vLabel || 'The video this page plays',
          text: vUrl,
          url: vUrl,
          save: 'Download video',
          name: safeName((title || host) + (vLabel ? '-' + vLabel : '') + '.' + vExt),
          open: 'Open',
          copy: true,
          stream: true
        });
      });
      const hasVid = vids.length > 0;

      outTitle(title ? title + (hasVid ? ' — video found' : '') : 'This link is a web page, not a media file.');
      let hasImg = false;
      if (/^https?:\/\//i.test(thumb)) {
        hasImg = true;
        const tExt = (thumb.split('?')[0].match(/\.([a-z0-9]{2,5})$/i) || [])[1] || 'jpg';
        addItem({
          tag: 'Image · .' + tExt,
          title: 'The image this page shows for sharing',
          text: thumb,
          url: thumb,
          save: 'Download image',
          name: safeName(host + '-image.' + tExt),
          open: 'Open',
          copy: true
        });
      }
      addItem({ tag: 'Open', title: 'Open the page', text: u.href, url: u.href, open: 'Open page' });
      setNote(hasVid
        ? 'This page plays its own video file, so the download above is that video — fetched through Tube Media’s media proxy and saved straight to your downloads. YouTube, TikTok and Instagram videos are not published to other sites and are not ripped here.'
        : hasImg
          ? 'This is a web page, so the share image is what can be downloaded here. For a video, music or a document, paste a link that ends in the file — .mp4, .mp3, .jpg or .pdf.'
          : 'This is a web page, not a media file. If it holds an image or a file, long-press (phone) or right-click (computer) it and choose Save. For a file download, paste a link that ends in .jpg, .mp3, .mp4 or .pdf.');
      if (live) live.textContent = hasVid ? 'Video found — download it above' : (hasImg ? 'Share image ready — open the page for the rest' : 'That is a web page — open it, or paste a direct file link');
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      run();
    });

    let pre = '';
    try { pre = new URLSearchParams(location.search).get('url') || ''; } catch (e) { pre = ''; }
    if (pre) {
      input.value = pre;
      run();
    }
  };

  /* ---------------- tool: TikTok Creator Rewards calculator ---------------- */
  const initTikTokRewards = () => {
    const form = $('#tcr-form');
    if (!form) return;
    const views = $('#tcr-views', form);
    const rate = $('#tcr-rate', form);
    const out = {
      low: $('#res-low'), est: $('#res-est'), high: $('#res-high'), year: $('#res-year'), verdict: $('#res-verdict')
    };
    const numOf = (el, fb) => {
      if (!el) return fb;
      const v = parseFloat(String(el.value || '').replace(/[^0-9.]/g, ''));
      return Number.isFinite(v) && v >= 0 ? v : fb;
    };
    const cash = (n) => {
      if (!Number.isFinite(n)) return '—';
      return n >= 1000 ? '$' + Math.round(n).toLocaleString('en-US') : '$' + n.toFixed(2);
    };
    const calc = () => {
      const v = numOf(views, 0);
      const r = numOf(rate, 0.5);
      const est = (v / 1000) * r;
      if (out.low) out.low.textContent = cash((v / 1000) * 0.30);
      if (out.est) out.est.textContent = cash(est);
      if (out.high) out.high.textContent = cash((v / 1000) * 0.80);
      if (out.year) out.year.textContent = cash(est * 12);
      if (out.verdict) {
        out.verdict.textContent = !v ? 'Add your qualified views' : est < 10 ? 'Under the ~$10 minimum' : 'Above the ~$10 minimum';
      }
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      calc();
      const panel = $('.results-panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    calc();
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

  /* ---------------- tool: creator tax set-aside calculator ---------------- */
  const initTaxSetAside = () => {
    const form = $('#tax-form');
    if (!form) return;
    const countryEl = $('#tax-country'), incomeEl = $('#tax-income'), costsEl = $('#tax-costs');
    const outMonth = $('#tax-out-month'), outSub = $('#tax-out-sub'), outYear = $('#tax-out-year');
    const outHome = $('#tax-out-home'), outRate = $('#tax-out-rate'), outNote = $('#tax-out-note');
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const numOr = (el, blank) => {
      if (!el) return blank;
      const raw = String(el.value ?? '').trim();
      if (!raw) return blank;
      const v = parseFloat(raw);
      return Number.isFinite(v) && v >= 0 ? v : blank;
    };
    const taxOn = (amount, bands) => {
      let tax = 0, prev = 0;
      for (let i = 0; i < bands.length; i += 1) {
        const cap = bands[i][0], rate = bands[i][1];
        if (amount > prev) tax += (Math.min(amount, cap) - prev) * rate;
        prev = cap;
        if (amount <= cap) break;
      }
      return tax;
    };
    const CTRY = {
      US: { sym: '$', note: 'US federal tax for a single filer, including self-employment tax; state tax is not included.' },
      UK: { sym: '£', note: 'UK income tax and Class 4 National Insurance for England, Wales and Northern Ireland; Scotland has different bands.' },
      CA: { sym: 'CA$', note: 'Canadian federal tax and self-employed CPP; provincial or territorial tax is not included.' },
      AU: { sym: 'A$', note: 'Australian resident income tax plus the 2% Medicare levy; offsets are not included.' },
      OTHER: { sym: '', note: 'No estimate for other countries — this page only carries plain brackets for the US, UK, Canada and Australia.' }
    };
    const fmtMoney = (v, sym) => {
      if (!Number.isFinite(v)) return '—';
      try { return (v < 0 ? '−' : '') + sym + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
      catch (e) { return (v < 0 ? '−' : '') + sym + Math.abs(v).toFixed(2); }
    };
    const calc = () => {
      const code = countryEl ? countryEl.value : 'US';
      const c = CTRY[code] || CTRY.US;
      const income = numOr(incomeEl, NaN);
      const costs = numOr(costsEl, 0);
      if (code === 'OTHER') {
        setTxt(outMonth, '—');
        setTxt(outSub, 'no brackets for other countries');
        setTxt(outYear, '—');
        setTxt(outHome, '—');
        setTxt(outRate, '—');
        setTxt(outNote, c.note);
        return;
      }
      if (!Number.isFinite(income)) {
        setTxt(outMonth, '—');
        setTxt(outSub, 'Enter your yearly income to see the set-aside');
        setTxt(outYear, '—');
        setTxt(outHome, '—');
        setTxt(outRate, '—');
        setTxt(outNote, c.note);
        return;
      }
      const net = Math.max(0, income - costs);
      let tax = 0;
      if (code === 'US') {
        const taxable = Math.max(0, net - 15000);
        tax = taxOn(taxable, [[11925, 0.10], [48475, 0.12], [103350, 0.22], [197300, 0.24], [250525, 0.32], [626350, 0.35], [Infinity, 0.37]]);
        const seBase = net * 0.9235;
        if (seBase > 0) tax += 0.029 * seBase + 0.124 * Math.min(seBase, 176100);
      } else if (code === 'UK') {
        let allowance = 12570;
        if (net > 100000) allowance = Math.max(0, 12570 - (net - 100000) / 2);
        const taxable = Math.max(0, net - allowance);
        tax = taxOn(taxable, [[37700, 0.20], [150000, 0.40], [Infinity, 0.45]]);
        if (net > 12570) tax += (Math.min(net, 50270) - 12570) * 0.06;
        if (net > 50270) tax += (net - 50270) * 0.02;
      } else if (code === 'CA') {
        const taxable = Math.max(0, net - 16129);
        tax = taxOn(taxable, [[57375, 0.15], [114750, 0.205], [177882, 0.26], [253414, 0.29], [Infinity, 0.33]]);
        if (net > 3500) tax += (Math.min(net, 71300) - 3500) * 0.119;
      } else {
        tax = taxOn(net, [[18200, 0], [45000, 0.16], [135000, 0.30], [190000, 0.37], [Infinity, 0.45]]);
        tax += net * 0.02;
      }
      const monthly = tax / 12;
      const home = net - tax;
      const rate = net > 0 ? tax / net * 100 : NaN;
      setTxt(outMonth, fmtMoney(monthly, c.sym));
      setTxt(outSub, 'each month · on ' + fmtMoney(net, c.sym) + ' net after costs');
      setTxt(outYear, fmtMoney(tax, c.sym));
      setTxt(outHome, fmtMoney(home, c.sym));
      setTxt(outRate, Number.isFinite(rate) ? rate.toFixed(1) + '%' : '—');
      let note = c.note;
      if (net <= 0 && income > 0) note = 'Your business costs are as much as or more than your income, so the estimate shows no tax. ' + c.note;
      setTxt(outNote, note);
    };
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      calc();
      const panel = $('.results-panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    calc();
  };

  /* ---------------- tool: brand deal invoice generator ---------------- */
  const initInvoice = () => {
    const form = $('#inv-form');
    if (!form) return;
    const brandEl = $('#inv-brand'), creatorEl = $('#inv-creator'), itemEl = $('#inv-deliverable');
    const feeEl = $('#inv-fee'), curEl = $('#inv-currency'), termsEl = $('#inv-terms'), taxEl = $('#inv-tax'), overdueEl = $('#inv-overdue');
    const depEl = $('#inv-deposit'), lateEl = $('#inv-latefee');
    const outTotal = $('#inv-total'), outSub = $('#inv-total-sub'), outNum = $('#inv-number');
    const outIssued = $('#inv-issued'), outDue = $('#inv-due'), outBrand = $('#inv-brand-out');
    const outCreator = $('#inv-creator-out'), outItem = $('#inv-item'), outSubtotal = $('#inv-sub');
    const outTax = $('#inv-tax-out'), noteEl = $('#inv-note');
    const depRow = $('#inv-dep-row'), balRow = $('#inv-bal-row'), outDep = $('#inv-dep-out'), outBal = $('#inv-bal-out');
    const lateRow = $('#inv-late-row'), lateLabel = $('#inv-late-label'), outLate = $('#inv-late-out');
    const overdueRow = $('#inv-overdue-row'), outOverdueAmt = $('#inv-overdue-out');
    const newRow = $('#inv-newpay-row'), outNewPay = $('#inv-newpay-out');
    const copyBtn = $('#inv-copy'), printBtn = $('#inv-print'), msgEl = $('#inv-msg'), boxEl = $('#inv-box');
    const remindBtn = $('#inv-remind');
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const SYM = { USD: '$', GBP: '£', EUR: '€', CAD: 'CA$', AUD: 'A$' };
    const ITEMS = {
      'yt-dedicated': 'Dedicated YouTube video',
      'yt-integration': 'YouTube integration (60–90 seconds)',
      'yt-short': 'YouTube Short',
      'tiktok-video': 'TikTok video',
      'ig-post': 'Instagram post',
      'ig-reel': 'Instagram Reel'
    };
    const numOr = (el, blank) => {
      if (!el) return blank;
      const raw = String(el.value ?? '').trim();
      if (!raw) return blank;
      const v = parseFloat(raw);
      return Number.isFinite(v) && v >= 0 ? v : blank;
    };
    const money = (v, cur) => {
      if (!Number.isFinite(v)) return '—';
      const s = SYM[cur] || '$';
      try { return s + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
      catch (e) { return s + v.toFixed(2); }
    };
    const dstr = (d) => {
      try { return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); }
      catch (e) { return d.toISOString().slice(0, 10); }
    };
    const pctTxt = (v) => String(Math.round(v * 100) / 100);
    const read = () => {
      const brand = brandEl ? String(brandEl.value || '').trim().slice(0, 80) : '';
      const creator = creatorEl ? String(creatorEl.value || '').trim().slice(0, 80) : '';
      const itemKey = itemEl ? itemEl.value : 'yt-dedicated';
      const item = ITEMS[itemKey] || ITEMS['yt-dedicated'];
      const cur = curEl ? curEl.value : 'USD';
      const fee = numOr(feeEl, NaN);
      let terms = numOr(termsEl, 14);
      if (!Number.isFinite(terms)) terms = 14;
      terms = Math.max(0, Math.min(365, Math.round(terms)));
      let taxPct = numOr(taxEl, 0);
      if (!Number.isFinite(taxPct)) taxPct = 0;
      taxPct = Math.max(0, Math.min(100, taxPct));
      const today = new Date();
      const issue = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const due = new Date(issue.getFullYear(), issue.getMonth(), issue.getDate() + terms);
      const y = issue.getFullYear();
      const mo = issue.getMonth() + 1;
      const dd = issue.getDate();
      const num = 'INV-' + y + (mo < 10 ? '0' + mo : mo) + (dd < 10 ? '0' + dd : dd);
      const subtotal = Number.isFinite(fee) ? fee : NaN;
      const taxAmt = Number.isFinite(subtotal) ? subtotal * taxPct / 100 : NaN;
      const total = Number.isFinite(subtotal) ? subtotal + taxAmt : NaN;
      let depPct = numOr(depEl, 0);
      if (!Number.isFinite(depPct)) depPct = 0;
      depPct = Math.max(0, Math.min(100, depPct));
      const depAmt = Number.isFinite(total) && depPct > 0 ? total * depPct / 100 : NaN;
      const balDue = Number.isFinite(depAmt) ? total - depAmt : NaN;
      let overdue = numOr(overdueEl, NaN);
      if (Number.isFinite(overdue)) overdue = Math.max(0, Math.min(3650, Math.round(overdue)));
      let latePct = numOr(lateEl, 0);
      if (!Number.isFinite(latePct)) latePct = 0;
      latePct = Math.max(0, Math.min(100, latePct));
      /* the amount overdue is the balance due on the due date when a deposit was set, otherwise the total */
      const overdueAmt = Number.isFinite(total) ? (Number.isFinite(balDue) ? balDue : total) : NaN;
      const lateAmt = Number.isFinite(overdueAmt) && latePct > 0 && Number.isFinite(overdue) && overdue > 0
        ? overdueAmt * latePct / 100 * overdue / 30
        : NaN;
      const newPay = Number.isFinite(lateAmt) ? overdueAmt + lateAmt : NaN;
      return { brand: brand, creator: creator, itemKey: itemKey, item: item, cur: cur, fee: fee, terms: terms, taxPct: taxPct, issue: issue, due: due, num: num, subtotal: subtotal, taxAmt: taxAmt, total: total, depPct: depPct, depAmt: depAmt, balDue: balDue, overdue: overdue, latePct: latePct, overdueAmt: overdueAmt, lateAmt: lateAmt, newPay: newPay };
    };
    const lateFeeLabel = (o) => 'Late fee (' + pctTxt(o.latePct) + '% per month, ' + o.overdue + ' day' + (o.overdue === 1 ? '' : 's') + ' overdue)';
    const invoiceText = (o) => {
      const lines = [];
      lines.push('INVOICE ' + o.num);
      lines.push('Issue date: ' + dstr(o.issue));
      lines.push('Due date: ' + dstr(o.due));
      lines.push('');
      lines.push('From: ' + (o.creator || '—'));
      lines.push('Bill to: ' + (o.brand || '—'));
      lines.push('Deliverable: ' + o.item);
      lines.push('');
      lines.push('Subtotal: ' + money(o.subtotal, o.cur));
      lines.push('Tax' + (o.taxPct > 0 ? ' (' + pctTxt(o.taxPct) + '%)' : '') + ': ' + money(o.taxAmt, o.cur));
      lines.push('Total due: ' + money(o.total, o.cur));
      if (Number.isFinite(o.depAmt)) {
        lines.push('Deposit due up front (' + pctTxt(o.depPct) + '%): ' + money(o.depAmt, o.cur));
        lines.push('Balance due on ' + dstr(o.due) + ': ' + money(o.balDue, o.cur));
      }
      if (Number.isFinite(o.lateAmt)) {
        lines.push('Amount overdue: ' + money(o.overdueAmt, o.cur));
        lines.push(lateFeeLabel(o) + ': ' + money(o.lateAmt, o.cur));
        lines.push('New amount payable: ' + money(o.newPay, o.cur));
      }
      lines.push('');
      lines.push(Number.isFinite(o.total)
        ? 'Payable within ' + o.terms + ' day' + (o.terms === 1 ? '' : 's') + ' — due ' + dstr(o.due) + '.'
        : 'Enter the fee to see the total and due amount.');
      if (Number.isFinite(o.lateAmt)) lines.push('Late fee is an estimate, not legal advice.');
      return lines.join('\n');
    };
    const reminderText = (o) => {
      const lines = [];
      lines.push('Subject: Payment reminder — invoice ' + o.num);
      lines.push('');
      lines.push(o.brand ? 'Hi ' + o.brand + ' team,' : 'Hi there,');
      lines.push('');
      lines.push('Invoice: ' + o.num);
      lines.push('Brand: ' + (o.brand || '—'));
      lines.push('Amount due: ' + (Number.isFinite(o.total) ? money(o.total, o.cur) : '—'));
      lines.push('Due date: ' + dstr(o.due));
      lines.push('Days overdue: ' + (Number.isFinite(o.overdue) ? String(o.overdue) : '—'));
      lines.push('');
      lines.push('Could you let me know when payment will be made?');
      lines.push('');
      lines.push('Thanks,');
      lines.push(o.creator || 'Your name');
      return lines.join('\n');
    };
    const calc = () => {
      const o = read();
      setTxt(outTotal, Number.isFinite(o.total) ? money(o.total, o.cur) : '—');
      setTxt(outSub, Number.isFinite(o.total)
        ? o.taxPct > 0
          ? 'incl. ' + money(o.taxAmt, o.cur) + ' tax · due ' + dstr(o.due)
          : o.item + ' · due ' + dstr(o.due)
        : 'Enter the fee to see the invoice');
      setTxt(outNum, o.num);
      setTxt(outIssued, dstr(o.issue));
      setTxt(outDue, dstr(o.due));
      setTxt(outBrand, o.brand || '—');
      setTxt(outCreator, o.creator || '—');
      setTxt(outItem, o.item);
      setTxt(outSubtotal, money(o.subtotal, o.cur));
      setTxt(outTax, Number.isFinite(o.taxAmt)
        ? (o.taxPct > 0 ? money(o.taxAmt, o.cur) + ' (' + pctTxt(o.taxPct) + '%)' : money(o.taxAmt, o.cur))
        : '—');
      const showDep = Number.isFinite(o.depAmt);
      if (depRow) depRow.hidden = !showDep;
      if (balRow) balRow.hidden = !showDep;
      setTxt(outDep, showDep ? money(o.depAmt, o.cur) + ' (' + pctTxt(o.depPct) + '%)' : '—');
      setTxt(outBal, showDep ? money(o.balDue, o.cur) : '—');
      const showLate = Number.isFinite(o.lateAmt);
      if (lateRow) lateRow.hidden = !showLate;
      if (overdueRow) overdueRow.hidden = !showLate;
      if (newRow) newRow.hidden = !showLate;
      setTxt(lateLabel, showLate ? lateFeeLabel(o) : 'Late fee');
      setTxt(outLate, showLate ? money(o.lateAmt, o.cur) : '—');
      setTxt(outOverdueAmt, showLate ? money(o.overdueAmt, o.cur) : '—');
      setTxt(outNewPay, showLate ? money(o.newPay, o.cur) : '—');
      let noteTxt = Number.isFinite(o.total)
        ? 'Payable within ' + o.terms + ' day' + (o.terms === 1 ? '' : 's') + ' — due ' + dstr(o.due) + '. Paid for: ' + o.item + (o.brand ? ' for ' + o.brand : '') + '.'
        : 'Enter the fee to see the total and due amount.';
      if (showLate) noteTxt += ' Late fee is an estimate, not legal advice.';
      else if (o.latePct > 0 && Number.isFinite(o.total)) noteTxt += ' Enter the days overdue to work out the late fee.';
      setTxt(noteEl, noteTxt);
      if (msgEl && msgEl.textContent) { setTxt(msgEl, ''); msgEl.className = 'inv-msg'; }
      if (boxEl && !boxEl.hidden) boxEl.hidden = true;
    };
    const showBox = (text, what) => {
      if (boxEl) {
        boxEl.value = text;
        boxEl.hidden = false;
        try { boxEl.focus(); boxEl.select(); } catch (e) { /* ignore */ }
      }
      if (msgEl) {
        msgEl.textContent = 'Clipboard is blocked here — the ' + (what || 'invoice') + ' text is in the box below; select it and copy.';
        msgEl.className = 'inv-msg is-bad';
      }
    };
    const copyInvoice = () => {
      const text = invoiceText(read());
      if (boxEl) boxEl.hidden = true;
      if (msgEl) { msgEl.textContent = ''; msgEl.className = 'inv-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (msgEl) { msgEl.textContent = 'Invoice copied to the clipboard.'; msgEl.className = 'inv-msg'; }
            }, () => { showBox(text); });
          } else if (msgEl) {
            msgEl.textContent = 'Invoice copied to the clipboard.';
            msgEl.className = 'inv-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox(text);
    };
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    form.addEventListener('submit', (e) => { e.preventDefault(); calc(); });
    if (copyBtn) copyBtn.addEventListener('click', copyInvoice);
    const copyReminder = () => {
      const text = reminderText(read());
      if (boxEl) boxEl.hidden = true;
      if (msgEl) { msgEl.textContent = ''; msgEl.className = 'inv-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (msgEl) { msgEl.textContent = 'Payment reminder copied to the clipboard.'; msgEl.className = 'inv-msg'; }
            }, () => { showBox(text, 'reminder'); });
          } else if (msgEl) {
            msgEl.textContent = 'Payment reminder copied to the clipboard.';
            msgEl.className = 'inv-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox(text, 'reminder');
    };
    if (remindBtn) remindBtn.addEventListener('click', copyReminder);
    if (printBtn) printBtn.addEventListener('click', () => { try { window.print(); } catch (e) { /* ignore */ } });
    /* a link from the rate card or the pitch tracker fills the brand, deliverable, fee and currency */
    try {
      const q = new URLSearchParams(location.search);
      const qb = q.get('brand');
      if (brandEl && qb) brandEl.value = qb.trim().slice(0, 80);
      const qi = q.get('item');
      if (itemEl && qi && ITEMS[qi]) itemEl.value = qi;
      const qf = q.get('fee');
      if (feeEl && qf != null) {
        const v = parseFloat(qf);
        if (Number.isFinite(v) && v >= 0) feeEl.value = String(v);
      }
      const qc = q.get('currency');
      if (curEl && qc && SYM[qc]) curEl.value = qc;
    } catch (e) { /* ignore a bad link */ }
    calc();
  };

  /* ---------------- creator rate card generator ---------------- */
  const initRateCard = () => {
    const form = $('#rc-form');
    if (!form) return;
    const nameEl = $('#rc-name'), contactEl = $('#rc-contact'), curEl = $('#rc-currency');
    const ROWS = [
      ['yt-video', 'Dedicated YouTube video', $('#rc-yt-video'), $('#rc-o-yt-video'), 'yt-dedicated'],
      ['yt-integration', 'YouTube integration (60–90 seconds)', $('#rc-yt-integration'), $('#rc-o-yt-integration'), 'yt-integration'],
      ['short', 'YouTube Short', $('#rc-short'), $('#rc-o-short'), 'yt-short'],
      ['tiktok', 'TikTok video', $('#rc-tiktok-video'), $('#rc-o-tiktok-video'), 'tiktok-video'],
      ['ig-post', 'Instagram post', $('#rc-ig-post'), $('#rc-o-ig-post'), 'ig-post'],
      ['ig-reel', 'Instagram Reel', $('#rc-ig-reel'), $('#rc-o-ig-reel'), 'ig-reel']
    ];
    const whoOut = $('#rc-who'), contactOut = $('#rc-contact-out'), noteEl = $('#rc-note');
    const copyBtn = $('#rc-copy'), printBtn = $('#rc-print'), msgEl = $('#rc-msg'), boxEl = $('#rc-box');
    const offerItemEl = $('#rc-offer-item'), offerAmtEl = $('#rc-offer-amt'), offerOut = $('#rc-offer-out');
    const bundleItemEl = $('#rc-bundle-item'), bundleCountEl = $('#rc-bundle-count'), bundleDiscEl = $('#rc-bundle-discount'), bundleOut = $('#rc-bundle-out');
    const mkLink = $('#rc-mk-link');
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const SYM = { USD: '$', GBP: '£', EUR: '€', CAD: 'CA$', AUD: 'A$' };
    const numOr = (el, blank) => {
      if (!el) return blank;
      const raw = String(el.value ?? '').trim();
      if (!raw) return blank;
      const v = parseFloat(raw);
      return Number.isFinite(v) && v >= 0 ? v : blank;
    };
    const money = (v, cur) => {
      if (!Number.isFinite(v)) return '—';
      const s = SYM[cur] || '$';
      try { return s + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
      catch (e) { return s + String(v); }
    };
    const read = () => {
      const name = nameEl ? String(nameEl.value || '').trim().slice(0, 80) : '';
      const contact = contactEl ? String(contactEl.value || '').trim().slice(0, 120) : '';
      const cur = curEl ? curEl.value : 'USD';
      const prices = {};
      ROWS.forEach((r) => { prices[r[0]] = numOr(r[2], NaN); });
      return { name: name, contact: contact, cur: cur, prices: prices };
    };
    const cardText = (o) => {
      const lines = [];
      lines.push('RATE CARD');
      lines.push(o.name || 'Your name');
      if (o.contact) lines.push(o.contact);
      lines.push('');
      ROWS.forEach((r) => {
        lines.push(r[1] + ': ' + money(o.prices[r[0]], o.cur));
      });
      lines.push('');
      lines.push('All prices in ' + o.cur + '.');
      return lines.join('\n');
    };
    const renderOffer = (o) => {
      if (!offerOut) return;
      const key = offerItemEl ? offerItemEl.value : 'yt-video';
      let row = ROWS[0];
      ROWS.forEach((r) => { if (r[0] === key) row = r; });
      const rate = row ? o.prices[row[0]] : NaN;
      const offer = numOr(offerAmtEl, NaN);
      offerOut.textContent = '';
      if (!Number.isFinite(offer)) {
        offerOut.className = 'rc-offer-out is-quiet';
        offerOut.textContent = 'Enter the brand\'s offer' + (Number.isFinite(rate) ? '' : ' and your price for that deliverable above') + ' to see the gap.';
        return;
      }
      if (!Number.isFinite(rate)) {
        offerOut.className = 'rc-offer-out is-quiet';
        offerOut.textContent = 'Add your price for ' + (row ? row[1] : 'this deliverable') + ' above to check the offer against it.';
        return;
      }
      const diff = offer - rate;
      const pct = rate > 0 ? diff / rate * 100 : NaN;
      offerOut.className = 'rc-offer-out' + (diff < 0 ? ' is-low' : diff > 0 ? ' is-high' : '');
      const strong = document.createElement('strong');
      strong.textContent = (diff > 0 ? '+' : diff < 0 ? '−' : '') + money(Math.abs(diff), o.cur) + (Number.isFinite(pct)
        ? ' · ' + (pct > 0 ? '+' : pct < 0 ? '−' : '') + Math.abs(pct).toFixed(1).replace(/\.0$/, '') + '%'
        : '');
      const msg = document.createElement('span');
      msg.textContent = diff < 0
        ? 'The brand\'s offer of ' + money(offer, o.cur) + ' is ' + money(Math.abs(diff), o.cur) + ' below your ' + money(rate, o.cur) + ' rate for ' + row[1] + '.'
        : diff > 0
          ? 'The brand\'s offer of ' + money(offer, o.cur) + ' is ' + money(Math.abs(diff), o.cur) + ' above your ' + money(rate, o.cur) + ' rate for ' + row[1] + '.'
          : 'The brand\'s offer of ' + money(offer, o.cur) + ' matches your ' + money(rate, o.cur) + ' rate for ' + row[1] + '.';
      offerOut.appendChild(strong);
      offerOut.appendChild(msg);
    };
    const renderBundle = (o) => {
      if (!bundleOut) return;
      const key = bundleItemEl ? bundleItemEl.value : 'yt-video';
      let row = ROWS[0];
      ROWS.forEach((r) => { if (r[0] === key) row = r; });
      const rate = row ? o.prices[row[0]] : NaN;
      let count = NaN;
      if (bundleCountEl) {
        const rawC = String(bundleCountEl.value ?? '').trim();
        if (rawC !== '') {
          const cv = parseInt(rawC, 10);
          if (Number.isFinite(cv) && cv >= 1) count = cv;
        }
      }
      let discPct = 0;
      if (bundleDiscEl) {
        const rawD = String(bundleDiscEl.value ?? '').trim();
        if (rawD !== '') {
          const dv = parseFloat(rawD);
          if (Number.isFinite(dv)) discPct = Math.max(0, Math.min(100, dv));
        }
      }
      bundleOut.textContent = '';
      if (!Number.isFinite(rate)) {
        bundleOut.className = 'rc-offer-out is-quiet';
        bundleOut.textContent = 'Add your price for ' + (row ? row[1] : 'this deliverable') + ' above to see the bundle.';
        return;
      }
      if (!Number.isFinite(count)) {
        bundleOut.className = 'rc-offer-out is-quiet';
        bundleOut.textContent = 'Enter how many videos are in the bundle.';
        return;
      }
      const full = rate * count;
      const bundle = full * (1 - discPct / 100);
      const saves = full - bundle;
      bundleOut.className = 'rc-offer-out' + (saves > 0 ? ' is-high' : '');
      const strong = document.createElement('strong');
      strong.textContent = money(bundle, o.cur);
      const msg = document.createElement('span');
      msg.textContent = count + ' × ' + row[1] + ': full price ' + money(full, o.cur)
        + (discPct > 0 ? ' · ' + String(Math.round(discPct * 100) / 100) + '% off' : '')
        + ' · bundle price ' + money(bundle, o.cur)
        + ' · the brand saves ' + money(saves, o.cur) + '.';
      bundleOut.appendChild(strong);
      bundleOut.appendChild(msg);
    };
    const calc = () => {
      const o = read();
      setTxt(whoOut, o.name || 'Your name');
      setTxt(contactOut, o.contact || 'Your contact line appears here');
      ROWS.forEach((r) => {
        const dd = r[3];
        if (!dd) return;
        const v = o.prices[r[0]];
        const txt = money(v, o.cur);
        const fee = Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '';
        const key = fee
          ? 'brand-deal-invoice?item=' + r[4] + '&fee=' + fee + '&currency=' + o.cur
          : '';
        if (dd.dataset.rcKey === txt + '|' + key) return;
        dd.dataset.rcKey = txt + '|' + key;
        dd.textContent = '';
        const price = document.createElement('span');
        price.className = 'rc-price';
        price.textContent = txt;
        dd.appendChild(price);
        if (key) {
          const a = document.createElement('a');
          a.className = 'rc-inv-link';
          a.href = key;
          a.textContent = 'Invoice this rate';
          dd.appendChild(a);
        }
      });
      setTxt(noteEl, 'All prices in ' + o.cur + ' — set by you, ready to send to a brand.');
      if (mkLink) {
        const parts = [];
        ROWS.forEach((r) => {
          const v = o.prices[r[0]];
          if (Number.isFinite(v)) parts.push(encodeURIComponent(r[0]) + '=' + encodeURIComponent(String(Math.round(v * 100) / 100)));
        });
        if (o.contact) parts.push('contact=' + encodeURIComponent(o.contact));
        mkLink.href = 'media-kit' + (parts.length ? '?' + parts.join('&') : '');
      }
      renderOffer(o);
      renderBundle(o);
      if (msgEl && msgEl.textContent) { setTxt(msgEl, ''); msgEl.className = 'inv-msg'; }
      if (boxEl && !boxEl.hidden) boxEl.hidden = true;
    };
    const showBox = (text) => {
      if (boxEl) {
        boxEl.value = text;
        boxEl.hidden = false;
        try { boxEl.focus(); boxEl.select(); } catch (e) { /* ignore */ }
      }
      if (msgEl) {
        msgEl.textContent = 'Clipboard is blocked here — the rate card text is in the box below; select it and copy.';
        msgEl.className = 'inv-msg is-bad';
      }
    };
    const copyCard = () => {
      const text = cardText(read());
      if (boxEl) boxEl.hidden = true;
      if (msgEl) { msgEl.textContent = ''; msgEl.className = 'inv-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (msgEl) { msgEl.textContent = 'Rate card copied to the clipboard.'; msgEl.className = 'inv-msg'; }
            }, () => { showBox(text); });
          } else if (msgEl) {
            msgEl.textContent = 'Rate card copied to the clipboard.';
            msgEl.className = 'inv-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox(text);
    };
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    form.addEventListener('submit', (e) => { e.preventDefault(); calc(); });
    if (copyBtn) copyBtn.addEventListener('click', copyCard);
    if (printBtn) printBtn.addEventListener('click', () => { try { window.print(); } catch (e) { /* ignore */ } });
    calc();
  };

  /* ---------------- creator media kit generator ---------------- */
  const initMediaKit = () => {
    const form = $('#mk-form');
    if (!form) return;
    const nameEl = $('#mk-name'), handleEl = $('#mk-handle'), platformEl = $('#mk-platform');
    const subsEl = $('#mk-subs'), viewsEl = $('#mk-views'), engEl = $('#mk-eng');
    const aboutEl = $('#mk-about'), contactEl = $('#mk-contact');
    const PRICES = [
      ['yt-video', 'Dedicated YouTube video', $('#mk-yt-video'), $('#mk-o-yt-video')],
      ['yt-integration', 'YouTube integration (60–90 seconds)', $('#mk-yt-integration'), $('#mk-o-yt-integration')],
      ['short', 'YouTube Short', $('#mk-short'), $('#mk-o-short')],
      ['tiktok', 'TikTok video', $('#mk-tiktok-video'), $('#mk-o-tiktok-video')],
      ['ig-post', 'Instagram post', $('#mk-ig-post'), $('#mk-o-ig-post')],
      ['ig-reel', 'Instagram Reel', $('#mk-ig-reel'), $('#mk-o-ig-reel')]
    ];
    const nameOut = $('#mk-name-out'), subOut = $('#mk-sub-out');
    const subsOut = $('#mk-o-subs'), viewsOut = $('#mk-o-views'), engOut = $('#mk-o-eng');
    const aboutOut = $('#mk-about-out'), contactOut = $('#mk-contact-out');
    const copyBtn = $('#mk-copy'), printBtn = $('#mk-print'), msgEl = $('#mk-msg'), boxEl = $('#mk-box');
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const numOr = (el, blank) => {
      if (!el) return blank;
      const raw = String(el.value ?? '').trim();
      if (!raw) return blank;
      const v = parseFloat(raw);
      return Number.isFinite(v) && v >= 0 ? v : blank;
    };
    const countTxt = (v) => {
      if (!Number.isFinite(v)) return '—';
      try { return v.toLocaleString('en-US', { maximumFractionDigits: 2 }); }
      catch (e) { return String(v); }
    };
    const pctTxt = (v) => {
      if (!Number.isFinite(v)) return '—';
      return String(Math.round(v * 100) / 100) + '%';
    };
    const priceTxt = (v) => {
      if (!Number.isFinite(v)) return '—';
      try { return '$' + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
      catch (e) { return '$' + String(v); }
    };
    const read = () => {
      const name = nameEl ? String(nameEl.value || '').trim().slice(0, 80) : '';
      const handle = handleEl ? String(handleEl.value || '').trim().slice(0, 60) : '';
      const platform = platformEl ? platformEl.value : 'YouTube';
      const subs = numOr(subsEl, NaN), views = numOr(viewsEl, NaN), eng = numOr(engEl, NaN);
      const about = aboutEl ? String(aboutEl.value || '').trim().slice(0, 160) : '';
      const contact = contactEl ? String(contactEl.value || '').trim().slice(0, 120) : '';
      const prices = {};
      PRICES.forEach((r) => { prices[r[0]] = numOr(r[2], NaN); });
      return { name: name, handle: handle, platform: platform, subs: subs, views: views, eng: eng, about: about, contact: contact, prices: prices };
    };
    const subLine = (o) => o.platform + (o.handle ? ' · ' + o.handle : '');
    const kitText = (o) => {
      const lines = [];
      lines.push('MEDIA KIT');
      lines.push(o.name || 'Your name');
      lines.push(subLine(o));
      lines.push('');
      lines.push('Subscribers or followers: ' + countTxt(o.subs));
      lines.push('Average views: ' + countTxt(o.views));
      lines.push('Engagement rate: ' + pctTxt(o.eng));
      if (o.about) {
        lines.push('');
        lines.push('About: ' + o.about);
      }
      lines.push('');
      lines.push('Rates');
      PRICES.forEach((r) => { lines.push(r[1] + ': ' + priceTxt(o.prices[r[0]])); });
      if (o.contact) {
        lines.push('');
        lines.push('Contact: ' + o.contact);
      }
      return lines.join('\n');
    };
    const calc = () => {
      const o = read();
      setTxt(nameOut, o.name || 'Your name');
      setTxt(subOut, subLine(o));
      setTxt(subsOut, countTxt(o.subs));
      setTxt(viewsOut, countTxt(o.views));
      setTxt(engOut, pctTxt(o.eng));
      setTxt(aboutOut, o.about);
      setTxt(contactOut, o.contact);
      PRICES.forEach((r) => { setTxt(r[3], priceTxt(o.prices[r[0]])); });
      if (msgEl && msgEl.textContent) { setTxt(msgEl, ''); msgEl.className = 'inv-msg'; }
      if (boxEl && !boxEl.hidden) boxEl.hidden = true;
    };
    const showBox = (text) => {
      if (boxEl) {
        boxEl.value = text;
        boxEl.hidden = false;
        try { boxEl.focus(); boxEl.select(); } catch (e) { /* ignore */ }
      }
      if (msgEl) {
        msgEl.textContent = 'Clipboard is blocked here — the media kit text is in the box below; select it and copy.';
        msgEl.className = 'inv-msg is-bad';
      }
    };
    const copyKit = () => {
      const text = kitText(read());
      if (boxEl) boxEl.hidden = true;
      if (msgEl) { msgEl.textContent = ''; msgEl.className = 'inv-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (msgEl) { msgEl.textContent = 'Media kit copied to the clipboard.'; msgEl.className = 'inv-msg'; }
            }, () => { showBox(text); });
          } else if (msgEl) {
            msgEl.textContent = 'Media kit copied to the clipboard.';
            msgEl.className = 'inv-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox(text);
    };
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    form.addEventListener('submit', (e) => { e.preventDefault(); calc(); });
    if (copyBtn) copyBtn.addEventListener('click', copyKit);
    if (printBtn) printBtn.addEventListener('click', () => { try { window.print(); } catch (e) { /* ignore */ } });
    /* a link from the rate card fills the contact line and the six prices */
    try {
      const q = new URLSearchParams(location.search);
      const qc = q.get('contact');
      if (contactEl && qc) contactEl.value = qc.trim().slice(0, 120);
      PRICES.forEach((r) => {
        const qv = q.get(r[0]);
        if (!r[2] || qv == null) return;
        const v = parseFloat(qv);
        if (Number.isFinite(v) && v >= 0) r[2].value = String(v);
      });
    } catch (e) { /* ignore a bad link */ }
    calc();
  };

  /* ---------------- creator pitch email generator ---------------- */
  const initPitch = () => {
    const form = $('#pe-form');
    if (!form) return;
    const itemEl = $('#pe-item'), brandEl = $('#pe-brand'), nameEl = $('#pe-name'), feeEl = $('#pe-fee');
    const fitEl = $('#pe-fit'), audEl = $('#pe-audience');
    const subjOut = $('#pe-subject'), bodyOut = $('#pe-body');
    const copyBtn = $('#pe-copy'), printBtn = $('#pe-print'), msgEl = $('#pe-msg'), boxEl = $('#pe-box');
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const ITEMS = {
      'yt-dedicated': 'Dedicated YouTube video',
      'yt-integration': 'YouTube integration (60–90 seconds)',
      'yt-short': 'YouTube Short',
      'tiktok-video': 'TikTok video',
      'ig-post': 'Instagram post',
      'ig-reel': 'Instagram Reel'
    };
    const numOr = (el, blank) => {
      if (!el) return blank;
      const raw = String(el.value ?? '').trim();
      if (!raw) return blank;
      const v = parseFloat(raw);
      return Number.isFinite(v) && v >= 0 ? v : blank;
    };
    const money = (v) => {
      if (!Number.isFinite(v)) return '[your fee]';
      try { return '$' + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
      catch (e) { return '$' + String(v); }
    };
    const read = () => {
      const key = itemEl ? itemEl.value : 'yt-dedicated';
      const brand = brandEl ? String(brandEl.value || '').trim().slice(0, 80) : '';
      const name = nameEl ? String(nameEl.value || '').trim().slice(0, 80) : '';
      const fee = numOr(feeEl, NaN);
      const fit = fitEl ? String(fitEl.value || '').trim().slice(0, 160) : '';
      const aud = audEl ? String(audEl.value || '').trim().slice(0, 160) : '';
      return { item: ITEMS[key] || ITEMS['yt-dedicated'], brand: brand, name: name, fee: fee, fit: fit, aud: aud };
    };
    const subject = (o) => (o.brand ? 'Sponsorship idea for ' + o.brand + ' — ' + o.item : 'Sponsorship idea — ' + o.item);
    const bodyText = (o) => {
      const lines = [];
      lines.push(o.brand ? 'Hi ' + o.brand + ' team,' : 'Hi [brand] team,');
      lines.push('');
      lines.push(o.name ? 'I\'m ' + o.name + '.' : 'I\'m [your name].');
      lines.push(o.fit || '[why this brand fits]');
      lines.push(o.aud || '[a line about your channel and audience]');
      lines.push('');
      lines.push('The format I have in mind: ' + o.item + '. My fee: ' + money(o.fee) + '.');
      lines.push('');
      lines.push('Would you be open to a quick chat this week?');
      lines.push('');
      lines.push(o.name || '[your name]');
      return lines.join('\n');
    };
    const calc = () => {
      const o = read();
      setTxt(subjOut, subject(o));
      setTxt(bodyOut, bodyText(o));
      if (msgEl && msgEl.textContent) { setTxt(msgEl, ''); msgEl.className = 'inv-msg'; }
      if (boxEl && !boxEl.hidden) boxEl.hidden = true;
    };
    const showBox = (text) => {
      if (boxEl) {
        boxEl.value = text;
        boxEl.hidden = false;
        try { boxEl.focus(); boxEl.select(); } catch (e) { /* ignore */ }
      }
      if (msgEl) {
        msgEl.textContent = 'Clipboard is blocked here — the email text is in the box below; select it and copy.';
        msgEl.className = 'inv-msg is-bad';
      }
    };
    const copyEmail = () => {
      const o = read();
      const text = 'Subject: ' + subject(o) + '\n\n' + bodyText(o);
      if (boxEl) boxEl.hidden = true;
      if (msgEl) { msgEl.textContent = ''; msgEl.className = 'inv-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (msgEl) { msgEl.textContent = 'Email copied to the clipboard.'; msgEl.className = 'inv-msg'; }
            }, () => { showBox(text); });
          } else if (msgEl) {
            msgEl.textContent = 'Email copied to the clipboard.';
            msgEl.className = 'inv-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox(text);
    };
    form.addEventListener('input', calc);
    form.addEventListener('change', calc);
    form.addEventListener('submit', (e) => { e.preventDefault(); calc(); });
    if (copyBtn) copyBtn.addEventListener('click', copyEmail);
    if (printBtn) printBtn.addEventListener('click', () => { try { window.print(); } catch (e) { /* ignore */ } });
    calc();
  };

  /* ---------------- creator pitch tracker ---------------- */
  const initPitchTracker = () => {
    const form = $('#pt-form');
    if (!form) return;
    const KEY = 'tm_pt_v1';
    const brandEl = $('#pt-brand'), itemEl = $('#pt-item'), feeEl = $('#pt-fee');
    const dateEl = $('#pt-date'), statusEl = $('#pt-status'), noteEl = $('#pt-note'), followEl = $('#pt-follow');
    const countOut = $('#pt-count'), agreedOut = $('#pt-agreed'), listEl = $('#pt-list');
    const copyBtn = $('#pt-copy'), printBtn = $('#pt-print');
    const msgEl = $('#pt-msg'), cmsgEl = $('#pt-cmsg'), boxEl = $('#pt-box');
    const ITEMS = {
      'yt-dedicated': 'Dedicated YouTube video',
      'yt-integration': 'YouTube integration (60–90 seconds)',
      'yt-short': 'YouTube Short',
      'tiktok-video': 'TikTok video',
      'ig-post': 'Instagram post',
      'ig-reel': 'Instagram Reel'
    };
    const STATUS = [['pitched', 'Pitched'], ['replied', 'Replied'], ['negotiating', 'Negotiating'], ['agreed', 'Agreed'], ['passed', 'Passed']];
    const STATUS_LABEL = { pitched: 'Pitched', replied: 'Replied', negotiating: 'Negotiating', agreed: 'Agreed', passed: 'Passed' };
    let rows = [];
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const todayStr = () => {
      const d = new Date();
      const m = d.getMonth() + 1;
      const dd = d.getDate();
      return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (dd < 10 ? '0' + dd : dd);
    };
    const dayTxt = (s) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return '';
      const p = String(s).split('-');
      const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
      try { return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); }
      catch (e) { return String(s); }
    };
    const money = (v) => {
      if (!Number.isFinite(v)) return '—';
      try { return '$' + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
      catch (e) { return '$' + String(v); }
    };
    const clean = (e) => {
      if (!e || typeof e !== 'object') return null;
      const brand = String(e.brand == null ? '' : e.brand).trim().slice(0, 80);
      if (!brand) return null;
      const item = ITEMS[e.item] ? e.item : 'yt-dedicated';
      const rawFee = e.fee;
      const feeNum = rawFee == null || String(rawFee).trim() === '' ? NaN : Number(rawFee);
      const fee = Number.isFinite(feeNum) && feeNum >= 0 ? feeNum : NaN;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) ? String(e.date) : '';
      const follow = /^\d{4}-\d{2}-\d{2}$/.test(String(e.follow || '')) ? String(e.follow) : '';
      const status = STATUS_LABEL[e.status] ? e.status : 'pitched';
      const note = String(e.note == null ? '' : e.note).trim().slice(0, 160);
      const id = String(e.id || '') || ('p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      const at = Number(e.at) || Date.now();
      return { id: id, brand: brand, item: item, fee: fee, date: date, status: status, note: note, follow: follow, at: at };
    };
    const load = () => {
      rows = [];
      try {
        const raw = JSON.parse(window.localStorage.getItem(KEY) || '[]');
        if (Array.isArray(raw)) raw.forEach((e) => { const c = clean(e); if (c) rows.push(c); });
      } catch (e) { rows = []; }
    };
    const save = () => {
      try { window.localStorage.setItem(KEY, JSON.stringify(rows)); } catch (e) { /* storage off */ }
    };
    const sortRows = () => {
      rows.sort((a, b) => {
        if (a.date && b.date && a.date !== b.date) return a.date < b.date ? 1 : -1;
        if (a.date && !b.date) return -1;
        if (!a.date && b.date) return 1;
        return b.at - a.at;
      });
    };
    const setMsg = (t, bad) => {
      if (!msgEl) return;
      msgEl.textContent = t || '';
      msgEl.classList.toggle('is-bad', !!bad);
    };
    const agreedSum = () => {
      let sum = 0;
      rows.forEach((r) => { if (r.status === 'agreed' && Number.isFinite(r.fee)) sum += r.fee; });
      return sum;
    };
    /* follow-ups are due once their date is today or has passed */
    const dueCount = () => {
      const today = todayStr();
      let n = 0;
      rows.forEach((r) => { if (r.follow && r.follow <= today) n += 1; });
      return n;
    };
    const listText = () => {
      const lines = [];
      lines.push('Tube Media — brand pitch list');
      lines.push(rows.length + ' pitch' + (rows.length === 1 ? '' : 'es') + ' · Agreed value ' + money(agreedSum()));
      lines.push('');
      if (!rows.length) {
        lines.push('No pitches yet.');
        return lines.join('\n');
      }
      rows.forEach((r) => {
        const bits = [r.brand + ' — ' + ITEMS[r.item]];
        bits.push(Number.isFinite(r.fee) ? money(r.fee) : 'fee —');
        bits.push(STATUS_LABEL[r.status]);
        if (r.date) bits.push('pitched ' + dayTxt(r.date));
        lines.push(bits.join(' · '));
        if (r.note) lines.push('Note: ' + r.note);
      });
      return lines.join('\n');
    };
    const render = () => {
      sortRows();
      const today = todayStr();
      const dueN = dueCount();
      setTxt(countOut, rows.length + ' pitch' + (rows.length === 1 ? '' : 'es'));
      setTxt(agreedOut, rows.length
        ? 'Agreed value ' + money(agreedSum()) + (dueN ? ' · ' + dueN + ' follow-up' + (dueN === 1 ? '' : 's') + ' due' : '')
        : 'No pitches yet');
      if (!listEl) return;
      listEl.textContent = '';
      if (!rows.length) {
        const p = document.createElement('p');
        p.className = 'pt-empty';
        p.textContent = 'No pitches yet — add a brand pitch above.';
        listEl.appendChild(p);
      }
      rows.forEach((r) => {
        const item = document.createElement('div');
        item.className = 'pt-item';
        item.dataset.id = r.id;
        const head = document.createElement('div');
        head.className = 'pt-head';
        const brand = document.createElement('strong');
        brand.className = 'pt-brand-out';
        brand.textContent = r.brand;
        const chip = document.createElement('span');
        chip.className = 'pt-status-chip is-' + r.status;
        chip.textContent = STATUS_LABEL[r.status];
        head.appendChild(brand);
        head.appendChild(chip);
        item.appendChild(head);
        const meta = document.createElement('p');
        meta.className = 'pt-meta';
        const mbits = [ITEMS[r.item], Number.isFinite(r.fee) ? money(r.fee) : 'fee —'];
        if (r.date) mbits.push('pitched ' + dayTxt(r.date));
        meta.textContent = mbits.join(' · ');
        item.appendChild(meta);
        if (r.note) {
          const note = document.createElement('p');
          note.className = 'pt-note';
          note.textContent = r.note;
          item.appendChild(note);
        }
        const mark = document.createElement('div');
        mark.className = 'pt-mark';
        mark.setAttribute('role', 'group');
        mark.setAttribute('aria-label', 'Status for ' + r.brand);
        STATUS.forEach((s) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.dataset.ptStatus = s[0];
          b.setAttribute('aria-pressed', String(r.status === s[0]));
          b.textContent = s[1];
          mark.appendChild(b);
        });
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.dataset.ptRemove = r.id;
        rm.className = 'pt-remove';
        rm.textContent = 'Remove';
        mark.appendChild(rm);
        if (r.status === 'agreed') {
          const parts = ['item=' + encodeURIComponent(r.item), 'brand=' + encodeURIComponent(r.brand)];
          if (Number.isFinite(r.fee)) parts.push('fee=' + encodeURIComponent(String(Math.round(r.fee * 100) / 100)));
          const inv = document.createElement('a');
          inv.className = 'pt-inv-link';
          inv.href = 'brand-deal-invoice?' + parts.join('&');
          inv.textContent = 'Invoice this deal';
          mark.appendChild(inv);
        }
        item.appendChild(mark);
        const frow = document.createElement('div');
        frow.className = 'pt-follow';
        const flbl = document.createElement('label');
        const fid = 'ptf-' + r.id;
        flbl.className = 'pt-follow-lbl';
        flbl.htmlFor = fid;
        flbl.textContent = 'Follow up';
        const finp = document.createElement('input');
        finp.type = 'date';
        finp.id = fid;
        finp.className = 'pt-follow-input';
        finp.dataset.ptFollow = r.id;
        finp.value = r.follow;
        finp.setAttribute('aria-label', 'Follow-up date for ' + r.brand);
        frow.appendChild(flbl);
        frow.appendChild(finp);
        if (r.follow) {
          const fcl = document.createElement('button');
          fcl.type = 'button';
          fcl.className = 'pt-follow-clear';
          fcl.dataset.ptFollowClear = r.id;
          fcl.textContent = 'Clear';
          frow.appendChild(fcl);
        }
        item.appendChild(frow);
        if (r.follow && r.follow <= today) {
          const fnote = document.createElement('p');
          fnote.className = 'pt-follow-note' + (r.follow < today ? ' is-late' : '');
          fnote.textContent = r.follow < today ? 'Follow up overdue' : 'Follow up today';
          item.appendChild(fnote);
        }
        listEl.appendChild(item);
      });
    };
    const showBox = (text) => {
      if (boxEl) {
        boxEl.value = text;
        boxEl.hidden = false;
        try { boxEl.focus(); boxEl.select(); } catch (e) { /* ignore */ }
      }
      if (cmsgEl) {
        cmsgEl.textContent = 'Clipboard is blocked here — the pitch list is in the box below; select it and copy.';
        cmsgEl.className = 'inv-msg is-bad';
      }
    };
    const copyList = () => {
      const text = listText();
      if (boxEl) boxEl.hidden = true;
      if (cmsgEl) { cmsgEl.textContent = ''; cmsgEl.className = 'inv-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (cmsgEl) { cmsgEl.textContent = 'Pitch list copied to the clipboard.'; cmsgEl.className = 'inv-msg'; }
            }, () => { showBox(text); });
          } else if (cmsgEl) {
            cmsgEl.textContent = 'Pitch list copied to the clipboard.';
            cmsgEl.className = 'inv-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox(text);
    };
    const addPitch = () => {
      const brand = brandEl ? String(brandEl.value || '').trim().slice(0, 80) : '';
      if (!brand) {
        setMsg('Add the brand name first.', true);
        try { if (brandEl) brandEl.focus(); } catch (e) { /* ignore */ }
        return;
      }
      const e = clean({
        brand: brand,
        item: itemEl ? itemEl.value : 'yt-dedicated',
        fee: feeEl ? String(feeEl.value ?? '').trim() : '',
        date: dateEl ? dateEl.value : '',
        status: statusEl ? statusEl.value : 'pitched',
        note: noteEl ? noteEl.value : '',
        follow: followEl ? followEl.value : '',
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        at: Date.now()
      });
      if (!e) return;
      rows.push(e);
      save();
      render();
      setMsg('Added ' + e.brand + ' to your pitch list — kept in this browser only.', false);
      if (brandEl) brandEl.value = '';
      if (noteEl) noteEl.value = '';
      if (followEl) followEl.value = '';
      if (feeEl) feeEl.value = '';
      if (statusEl) statusEl.value = 'pitched';
      if (itemEl) itemEl.selectedIndex = 0;
      if (brandEl) { try { brandEl.focus(); } catch (err) { /* ignore */ } }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); addPitch(); });
    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const t = e.target && e.target.closest ? e.target : null;
        if (!t) return;
        const sb = t.closest('button[data-pt-status]');
        if (sb) {
          const host = sb.closest('.pt-item');
          const id = host && host.dataset ? host.dataset.id : '';
          const st = sb.dataset.ptStatus;
          if (!id || !STATUS_LABEL[st]) return;
          rows.forEach((r) => { if (r.id === id) r.status = st; });
          save();
          render();
          setMsg('', false);
          return;
        }
        const rb = t.closest('button[data-pt-remove]');
        if (rb) {
          const id = rb.dataset.ptRemove;
          rows = rows.filter((r) => r.id !== id);
          save();
          render();
          setMsg('', false);
          return;
        }
        const cb = t.closest('button[data-pt-follow-clear]');
        if (cb) {
          const id = cb.dataset.ptFollowClear;
          rows.forEach((r) => { if (r.id === id) r.follow = ''; });
          save();
          render();
          setMsg('', false);
        }
      });
      listEl.addEventListener('change', (e) => {
        const t = e.target;
        if (!t || !t.dataset || !t.dataset.ptFollow) return;
        const id = t.dataset.ptFollow;
        const v = /^\d{4}-\d{2}-\d{2}$/.test(String(t.value || '')) ? String(t.value) : '';
        rows.forEach((r) => { if (r.id === id) r.follow = v; });
        save();
        render();
        setMsg('', false);
      });
    }
    if (copyBtn) copyBtn.addEventListener('click', copyList);
    if (printBtn) printBtn.addEventListener('click', () => { try { window.print(); } catch (e) { /* ignore */ } });
    load();
    if (dateEl && !dateEl.value) dateEl.value = todayStr();
    render();
  };

  /* ---------------- creator content calendar ---------------- */
  const initContentCalendar = () => {
    const form = $('#cc-form');
    if (!form) return;
    const KEY = 'tm_cc_v1';
    const platformEl = $('#cc-platform'), titleEl = $('#cc-title'), dateEl = $('#cc-date');
    const statusEl = $('#cc-status'), noteEl = $('#cc-note');
    const countOut = $('#cc-count'), weekOut = $('#cc-week'), nextOut = $('#cc-next'), listEl = $('#cc-list');
    const copyBtn = $('#cc-copy'), printBtn = $('#cc-print');
    const msgEl = $('#cc-msg'), cmsgEl = $('#cc-cmsg'), boxEl = $('#cc-box');
    const PLATFORMS = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' };
    const STATUS = [['idea', 'Idea'], ['drafting', 'Drafting'], ['filming', 'Filming'], ['editing', 'Editing'], ['scheduled', 'Scheduled'], ['posted', 'Posted']];
    const STATUS_LABEL = { idea: 'Idea', drafting: 'Drafting', filming: 'Filming', editing: 'Editing', scheduled: 'Scheduled', posted: 'Posted' };
    let rows = [];
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const todayStr = () => {
      const d = new Date();
      const m = d.getMonth() + 1;
      const dd = d.getDate();
      return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (dd < 10 ? '0' + dd : dd);
    };
    const dayTxt = (s) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return '';
      const p = String(s).split('-');
      const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
      try { return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); }
      catch (e) { return String(s); }
    };
    const clean = (e) => {
      if (!e || typeof e !== 'object') return null;
      const title = String(e.title == null ? '' : e.title).trim().slice(0, 100);
      if (!title) return null;
      const platform = PLATFORMS[e.platform] ? e.platform : 'youtube';
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) ? String(e.date) : '';
      const status = STATUS_LABEL[e.status] ? e.status : 'idea';
      const note = String(e.note == null ? '' : e.note).trim().slice(0, 160);
      const id = String(e.id || '') || ('c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      const at = Number(e.at) || Date.now();
      return { id: id, platform: platform, title: title, date: date, status: status, note: note, at: at };
    };
    const load = () => {
      rows = [];
      try {
        const raw = JSON.parse(window.localStorage.getItem(KEY) || '[]');
        if (Array.isArray(raw)) raw.forEach((e) => { const c = clean(e); if (c) rows.push(c); });
      } catch (e) { rows = []; }
    };
    const save = () => {
      try { window.localStorage.setItem(KEY, JSON.stringify(rows)); } catch (e) { /* storage off */ }
    };
    const sortRows = () => {
      rows.sort((a, b) => {
        if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
        if (a.date && !b.date) return -1;
        if (!a.date && b.date) return 1;
        return b.at - a.at;
      });
    };
    const setMsg = (t, bad) => {
      if (!msgEl) return;
      msgEl.textContent = t || '';
      msgEl.classList.toggle('is-bad', !!bad);
    };
    const nextRow = () => {
      let n = null;
      rows.forEach((r) => { if (!n && r.date) n = r; });
      return n;
    };
    const nextLine = () => {
      const n = nextRow();
      if (!rows.length) return 'No posts yet';
      if (!n) return 'No dates yet';
      return 'Soonest post: ' + n.title + ' · ' + dayTxt(n.date);
    };
    const listText = () => {
      const lines = [];
      lines.push('Tube Media — content calendar');
      const n = nextRow();
      lines.push(rows.length + ' post' + (rows.length === 1 ? '' : 's') + (n ? ' · soonest ' + dayTxt(n.date) : ''));
      lines.push('');
      if (!rows.length) {
        lines.push('No posts yet.');
        return lines.join('\n');
      }
      rows.forEach((r) => {
        const bits = [PLATFORMS[r.platform] + ' — ' + r.title];
        if (r.date) bits.push(dayTxt(r.date));
        bits.push(STATUS_LABEL[r.status]);
        lines.push(bits.join(' · '));
        if (r.note) lines.push('Note: ' + r.note);
      });
      return lines.join('\n');
    };
    const render = () => {
      sortRows();
      /* this week runs from today to Sunday in local time */
      const today = todayStr();
      const now = new Date();
      const toSun = (7 - now.getDay()) % 7;
      const sun = new Date(now.getFullYear(), now.getMonth(), now.getDate() + toSun);
      const weekEnd = sun.getFullYear() + '-' + (sun.getMonth() + 1 < 10 ? '0' : '') + (sun.getMonth() + 1) + '-' + (sun.getDate() < 10 ? '0' : '') + sun.getDate();
      let weekN = 0, weekOpen = 0;
      rows.forEach((r) => {
        if (r.date && r.date >= today && r.date <= weekEnd) {
          weekN += 1;
          if (r.status !== 'posted') weekOpen += 1;
        }
      });
      setTxt(countOut, rows.length + ' post' + (rows.length === 1 ? '' : 's'));
      setTxt(weekOut, weekN
        ? 'This week: ' + weekN + ' post' + (weekN === 1 ? '' : 's') + ' · ' + (weekOpen ? weekOpen + ' still unposted' : 'all posted')
        : 'This week: no posts');
      setTxt(nextOut, nextLine());
      /* the list changed, so any copied text in the box is out of date */
      if (boxEl) boxEl.hidden = true;
      if (cmsgEl) { cmsgEl.textContent = ''; cmsgEl.className = 'inv-msg'; }
      if (!listEl) return;
      listEl.textContent = '';
      if (!rows.length) {
        const p = document.createElement('p');
        p.className = 'cc-empty';
        p.textContent = 'No posts yet — add a planned post above.';
        listEl.appendChild(p);
      }
      rows.forEach((r) => {
        const item = document.createElement('div');
        item.className = 'cc-item';
        item.dataset.id = r.id;
        const head = document.createElement('div');
        head.className = 'cc-head';
        const title = document.createElement('strong');
        title.className = 'cc-title-out';
        title.textContent = r.title;
        const chip = document.createElement('span');
        chip.className = 'cc-status-chip is-' + r.status;
        chip.textContent = STATUS_LABEL[r.status];
        head.appendChild(title);
        head.appendChild(chip);
        item.appendChild(head);
        const meta = document.createElement('p');
        meta.className = 'cc-meta';
        meta.textContent = PLATFORMS[r.platform] + ' · ' + (r.date ? dayTxt(r.date) : 'no date yet');
        item.appendChild(meta);
        if (r.note) {
          const note = document.createElement('p');
          note.className = 'cc-note';
          note.textContent = r.note;
          item.appendChild(note);
        }
        const mark = document.createElement('div');
        mark.className = 'cc-mark';
        mark.setAttribute('role', 'group');
        mark.setAttribute('aria-label', 'Status for ' + r.title);
        STATUS.forEach((s) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.dataset.ccStatus = s[0];
          b.setAttribute('aria-pressed', String(r.status === s[0]));
          b.textContent = s[1];
          mark.appendChild(b);
        });
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.dataset.ccRemove = r.id;
        rm.className = 'cc-remove';
        rm.textContent = 'Remove';
        mark.appendChild(rm);
        item.appendChild(mark);
        listEl.appendChild(item);
      });
    };
    const showBox = (text) => {
      if (boxEl) {
        boxEl.value = text;
        boxEl.hidden = false;
        try { boxEl.focus(); boxEl.select(); } catch (e) { /* ignore */ }
      }
      if (cmsgEl) {
        cmsgEl.textContent = 'Clipboard is blocked here — the calendar is in the box below; select it and copy.';
        cmsgEl.className = 'inv-msg is-bad';
      }
    };
    const copyList = () => {
      const text = listText();
      if (boxEl) boxEl.hidden = true;
      if (cmsgEl) { cmsgEl.textContent = ''; cmsgEl.className = 'inv-msg'; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (cmsgEl) { cmsgEl.textContent = 'Calendar copied to the clipboard.'; cmsgEl.className = 'inv-msg'; }
            }, () => { showBox(text); });
          } else if (cmsgEl) {
            cmsgEl.textContent = 'Calendar copied to the clipboard.';
            cmsgEl.className = 'inv-msg';
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox(text);
    };
    const addPost = () => {
      const title = titleEl ? String(titleEl.value || '').trim().slice(0, 100) : '';
      if (!title) {
        setMsg('Add the post title first.', true);
        try { if (titleEl) titleEl.focus(); } catch (e) { /* ignore */ }
        return;
      }
      const date = dateEl ? String(dateEl.value || '') : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        setMsg('Add the date the post goes live first.', true);
        try { if (dateEl) dateEl.focus(); } catch (e) { /* ignore */ }
        return;
      }
      const e = clean({
        platform: platformEl ? platformEl.value : 'youtube',
        title: title,
        date: date,
        status: statusEl ? statusEl.value : 'idea',
        note: noteEl ? noteEl.value : '',
        id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        at: Date.now()
      });
      if (!e) return;
      rows.push(e);
      save();
      render();
      setMsg('Added ' + e.title + ' to your calendar — kept in this browser only.', false);
      if (titleEl) titleEl.value = '';
      if (noteEl) noteEl.value = '';
      if (statusEl) statusEl.value = 'idea';
      if (platformEl) platformEl.selectedIndex = 0;
      if (titleEl) { try { titleEl.focus(); } catch (err) { /* ignore */ } }
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); addPost(); });
    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const t = e.target && e.target.closest ? e.target : null;
        if (!t) return;
        const sb = t.closest('button[data-cc-status]');
        if (sb) {
          const host = sb.closest('.cc-item');
          const id = host && host.dataset ? host.dataset.id : '';
          const st = sb.dataset.ccStatus;
          if (!id || !STATUS_LABEL[st]) return;
          rows.forEach((r) => { if (r.id === id) r.status = st; });
          save();
          render();
          setMsg('', false);
          return;
        }
        const rb = t.closest('button[data-cc-remove]');
        if (rb) {
          const id = rb.dataset.ccRemove;
          rows = rows.filter((r) => r.id !== id);
          save();
          render();
          setMsg('', false);
        }
      });
    }
    if (copyBtn) copyBtn.addEventListener('click', copyList);
    if (printBtn) printBtn.addEventListener('click', () => { try { window.print(); } catch (e) { /* ignore */ } });
    load();
    if (dateEl && !dateEl.value) dateEl.value = todayStr();
    render();
  };

  /* ---------------- creator brand deal checklist ---------------- */
  const initChecklist = () => {
    const listEl = $('#ck-list');
    if (!listEl) return;
    const KEY = 'tm_ck_v1';
    const ITEMS = [
      ['deliverable', 'Deliverable and due date', 'The format — a dedicated YouTube video, an integration, a Short, a TikTok video, an Instagram post or a Reel — and the date the finished video is due.'],
      ['fee', 'Fee and payment terms', 'The fee, the currency you invoice in, and when you are paid — a deposit before you film, or payment within an agreed number of days.'],
      ['approval', 'Approval of the final cut', 'How many rounds of changes the brand gets, and how many days they have to review the final cut before it goes live.'],
      ['usage', 'Usage rights', 'Where the brand may use the video — organic only, or paid ads and whitelisting too — for how long and in which countries.'],
      ['exclusivity', 'Exclusivity', 'Whether you agree not to work with a competitor in the same category, and for how long that lasts.'],
      ['takedown', 'Takedown or removal clause', 'What happens if the brand asks for the video to come down or to be changed after it is live — who does the work and who pays for it.']
    ];
    const countOut = $('#ck-count'), subOut = $('#ck-sub');
    const copyBtn = $('#ck-copy'), resetBtn = $('#ck-reset');
    const msgEl = $('#ck-msg'), boxEl = $('#ck-box');
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    let done = {};
    const load = () => {
      done = {};
      try {
        const raw = JSON.parse(window.localStorage.getItem(KEY) || '[]');
        if (Array.isArray(raw)) raw.forEach((k) => { if (ITEMS.some((it) => it[0] === k)) done[k] = true; });
      } catch (e) { done = {}; }
    };
    const save = () => {
      try {
        const keys = ITEMS.filter((it) => done[it[0]]).map((it) => it[0]);
        if (keys.length) window.localStorage.setItem(KEY, JSON.stringify(keys));
        else window.localStorage.removeItem(KEY);
      } catch (e) { /* storage off */ }
    };
    const count = () => ITEMS.filter((it) => done[it[0]]).length;
    const listText = () => {
      const lines = [];
      lines.push('Tube Media — brand deal checklist');
      lines.push(count() + ' of ' + ITEMS.length + ' agreed in writing');
      lines.push('');
      ITEMS.forEach((it) => {
        lines.push((done[it[0]] ? '[x] ' : '[ ] ') + it[1] + ' — ' + it[2]);
      });
      lines.push('');
      lines.push('For planning only — not legal advice.');
      return lines.join('\n');
    };
    const setMsg = (t, bad) => {
      if (!msgEl) return;
      msgEl.textContent = t || '';
      msgEl.classList.toggle('is-bad', !!bad);
    };
    const render = () => {
      const n = count();
      setTxt(countOut, n + ' of ' + ITEMS.length + ' agreed');
      setTxt(subOut, n === ITEMS.length
        ? 'Every point is agreed in writing — ready to film.'
        : 'Tick each point once it is agreed in writing');
      listEl.textContent = '';
      ITEMS.forEach((it) => {
        const on = !!done[it[0]];
        const row = document.createElement('div');
        row.className = 'ck-item' + (on ? ' is-done' : '');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ck-tick';
        btn.dataset.ckItem = it[0];
        btn.setAttribute('aria-pressed', String(on));
        btn.setAttribute('aria-label', (on ? 'Untick ' : 'Tick ') + it[1]);
        btn.textContent = '✓';
        const txt = document.createElement('div');
        txt.className = 'ck-txt';
        const h = document.createElement('strong');
        h.textContent = it[1];
        const p = document.createElement('p');
        p.textContent = it[2];
        txt.appendChild(h);
        txt.appendChild(p);
        row.appendChild(btn);
        row.appendChild(txt);
        listEl.appendChild(row);
      });
    };
    const showBox = (text) => {
      if (boxEl) {
        boxEl.value = text;
        boxEl.hidden = false;
        try { boxEl.focus(); boxEl.select(); } catch (e) { /* ignore */ }
      }
      setMsg('Clipboard is blocked here — the checklist text is in the box below; select it and copy.', true);
    };
    const copyList = () => {
      const text = listText();
      if (boxEl) boxEl.hidden = true;
      setMsg('', false);
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => { setMsg('Checklist copied to the clipboard.', false); }, () => { showBox(text); });
          } else {
            setMsg('Checklist copied to the clipboard.', false);
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox(text);
    };
    listEl.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('button[data-ck-item]') : null;
      if (!b || !b.dataset.ckItem) return;
      const k = b.dataset.ckItem;
      if (!ITEMS.some((it) => it[0] === k)) return;
      if (done[k]) delete done[k]; else done[k] = true;
      save();
      render();
      setMsg('', false);
      if (boxEl && !boxEl.hidden) boxEl.hidden = true;
    });
    if (copyBtn) copyBtn.addEventListener('click', copyList);
    if (resetBtn) resetBtn.addEventListener('click', () => {
      done = {};
      save();
      render();
      if (boxEl) boxEl.hidden = true;
      setMsg('Checklist reset — no points are ticked.', false);
    });
    load();
    render();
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

  /* a guide's own row at the foot: a Pinterest pin of the page (the image search
     this audience uses) and the embed snippet of the calculator it is built on,
     so a creator page that uses it links back to the tool */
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

  /* ---------------- home "hot right now": our newest dancehall clips and headlines ---------------- */
  const initHot = () => {
    const list = $('#hot-list');
    if (!list) return;
    whenIdle(() => loadNewsFile('dancehall.json', []).then((items) => {
      if (!items.length) return;
      const promo = items.find((it) => it.promo);
      const news = items.filter((it) => !it.promo).slice(0, 4);
      const frag = document.createDocumentFragment();
      if (promo) {
        const card = document.createElement('a');
        card.className = 'hot-card hot-card--video';
        const promoPost = promo.post ? String(promo.post).replace(/^\/+/, '') : '';
        if (promoPost) {
          card.href = 'dancehall/' + promoPost;
        } else {
          card.href = promo.link || '#';
          card.target = '_blank';
          card.rel = 'noopener noreferrer';
        }
        const img = document.createElement('img');
        img.src = promo.thumb || '';
        img.alt = cleanText(promo.title);
        img.width = 640;
        img.height = 360;
        img.loading = 'lazy';
        img.decoding = 'async';
        card.appendChild(img);
        const play = document.createElement('span');
        play.className = 'hot-play';
        play.setAttribute('aria-hidden', 'true');
        card.appendChild(play);
        const body = document.createElement('span');
        body.className = 'hot-body';
        const tag = document.createElement('span');
        tag.className = 'hot-tag';
        tag.textContent = 'New on YouTube · our label';
        const title = document.createElement('strong');
        title.textContent = cleanText(promo.title);
        body.appendChild(tag);
        body.appendChild(title);
        card.appendChild(body);
        frag.appendChild(card);
      }
      news.forEach((it) => {
        const card = document.createElement('a');
        card.className = 'hot-card';
        /* a story with a page of its own opens on Tube Media; only a feed item
           with no page yet sends the reader to the publisher */
        const post = it.post ? String(it.post).replace(/^\/+/, '') : '';
        if (post) {
          card.href = 'dancehall/' + post;
        } else {
          card.href = it.link || '#';
          card.target = '_blank';
          card.rel = 'noopener noreferrer';
        }
        const tag = document.createElement('span');
        tag.className = 'hot-tag';
        tag.textContent = (cleanText(it.source) || 'Wire') + (it.date ? ' · ' + timeAgo(it.date) : '');
        const title = document.createElement('strong');
        title.textContent = cleanText(it.title) || 'Untitled story';
        const more = document.createElement('span');
        more.className = 'hot-more';
        more.textContent = post ? 'Read the story →' : 'Read at source ↗';
        card.appendChild(tag);
        card.appendChild(title);
        card.appendChild(more);
        frag.appendChild(card);
      });
      if (!frag.childNodes.length) return;
      list.textContent = '';
      list.appendChild(frag);
    }).catch(() => {}));
  };

  /* ---------------- video embeds: a poster that becomes the player when it is
     tapped, so a page with a video costs one picture until someone asks ---------------- */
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

  /* ---------------- the dancehall slide: arrows step one card along ---------------- */
  const initSlider = () => {
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    $$('[data-slider]').forEach((box) => {
      const track = $('.sd-track', box);
      const prev = $('.sd-prev', box);
      const next = $('.sd-next', box);
      if (!track || !prev || !next) return;
      const step = () => {
        const card = track.querySelector('.sd-slide');
        if (!card) return Math.round(track.clientWidth * 0.8);
        const gap = parseFloat(window.getComputedStyle(track).columnGap || '0') || 0;
        return Math.round(card.getBoundingClientRect().width + gap);
      };
      const update = () => {
        const max = track.scrollWidth - track.clientWidth;
        prev.disabled = track.scrollLeft <= 2;
        next.disabled = track.scrollLeft >= max - 2;
      };
      const go = (dir) => track.scrollBy({ left: dir * step(), behavior: calm ? 'auto' : 'smooth' });
      prev.addEventListener('click', () => go(-1));
      next.addEventListener('click', () => go(1));
      track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
      track.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      });
      window.addEventListener('resize', update);
      update();
    });
  };

  /* ---------------- home hero: the art cards tilt in 3D ---------------- */
  const initHeroArt = () => {
    const stage = document.querySelector('.hero-art .art-stage');
    const hero = document.querySelector('.hero');
    if (!stage || !hero) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    let tx = 0, ty = 0, cx = 0, cy = 0;
    const apply = () => {
      raf = 0;
      cx += (tx - cx) * 0.22;
      cy += (ty - cy) * 0.22;
      if (Math.abs(tx - cx) < 0.05 && Math.abs(ty - cy) < 0.05) { cx = tx; cy = ty; }
      stage.style.setProperty('--rx', cx.toFixed(2));
      stage.style.setProperty('--ry', cy.toFixed(2));
      if (cx !== tx || cy !== ty) queue();
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(apply); };
    hero.addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const r = hero.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      ty = (px - 0.5) * 15;
      tx = (0.5 - py) * 11;
      queue();
    }, { passive: true });
    const rest = () => { tx = 0; ty = 0; queue(); };
    hero.addEventListener('pointerleave', rest);
    document.addEventListener('pointercancel', rest);
    window.addEventListener('blur', rest);
  };

  /* ---------------- the dancehall Artist 100 chart: the top ten are already on the page,
     the other ninety load from dancehall/artists.json when the reader asks ---------------- */
  const initArtistChart = () => {
    const list = $('#a100-list');
    const btn = $('#a100-more');
    if (!list || !btn) return;
    let full = null;
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rowsOf = (data) => {
      const wiki = data.wiki || {};
      return data.rows.slice(10).map((r) => {
        const rank = r[0], move = r[1], name = r[2], real = r[3], town = r[4], peak = r[5], weeks = r[6];
        const mv = move === 'N' ? '<span class="a100-move a100-move--new">NEW</span>'
          : move > 0 ? '<span class="a100-move a100-move--up">▲ ' + move + '</span>'
          : move < 0 ? '<span class="a100-move a100-move--down">▼ ' + Math.abs(move) + '</span>'
          : '<span class="a100-move a100-move--flat">—</span>';
        return '<li class="a100-row"><span class="a100-rank">' + rank + '</span><div class="a100-body">'
          + '<p class="a100-name">' + esc(name) + mv + '</p>'
          + '<p class="a100-meta">' + esc(real) + ' · ' + esc(town) + ' · peak ' + peak + ' · ' + weeks + ' week' + (weeks === 1 ? '' : 's') + ' on</p>'
          + '</div></li>';
      }).join('');
    };
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') === 'true';
      if (open) {
        Array.from(list.querySelectorAll('.a100-row--more')).forEach((n) => n.remove());
        btn.setAttribute('aria-expanded', 'false');
        btn.textContent = 'Show all 100 artists';
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Loading the other 90…';
      const ready = full ? Promise.resolve(full) : (window.fetch ? window.fetch('artists.json').then((r) => r.json()) : Promise.reject(new Error('no fetch')));
      ready.then((data) => {
        full = data;
        const holder = document.createElement('div');
        holder.innerHTML = rowsOf(data);
        const frag = document.createDocumentFragment();
        Array.from(holder.children).forEach((li) => { li.classList.add('a100-row--more'); frag.appendChild(li); });
        list.appendChild(frag);
        btn.disabled = false;
        btn.setAttribute('aria-expanded', 'true');
        btn.textContent = 'Hide the rest';
      }).catch(() => {
        btn.disabled = false;
        btn.textContent = 'The chart did not load — tap to try again';
      });
    });
  };

  /* ---------------- alerts and home-screen app ----------------
     the bell in the header: a pop-up when a new dancehall story or creator
     news item lands while the site is open, and the home-screen icon. Android
     and desktop browsers offer an install prompt; the iPhone has none, so there
     the panel gives the Share > Add to Home Screen steps instead */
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

  /* ---------------- since your last visit ----------------
     the browser remembers when this device last opened the site, and the home
     page names the stories that landed since then; nothing leaves the device */
  const initSince = () => {
    const mainEl = $('main');
    if (!mainEl) return;
    const KEY_LAST = 'tm_last_visit';
    let last = 0;
    try { last = Number(localStorage.getItem(KEY_LAST) || '0') || 0; } catch (e) { last = 0; }
    try { localStorage.setItem(KEY_LAST, String(Date.now())); } catch (e) { /* the strip is optional */ }
    if (!last) return;
    const gap = Date.now() - last;
    if (gap < 20 * 60 * 1000 || gap > 60 * 24 * 3600 * 1000) return;
    const feeds = ['news.json', 'dancehall.json'];
    Promise.all(feeds.map((f) => fetch(f, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)))
      .then((data) => {
        const rows = [];
        const take = (feed, base, where) => {
          const items = feed && Array.isArray(feed.items) ? feed.items : [];
          items.forEach((it) => {
            if (!it || !it.post || !it.title || it.promo) return;
            const t = Date.parse(it.date || '') || 0;
            if (t > last) rows.push({ t: t, title: String(it.title).replace(/\s+/g, ' ').trim(), href: base + String(it.post).replace(/^\/+/, ''), where: where });
          });
        };
        take(data[0], 'news/', 'News');
        take(data[1], 'dancehall/', 'Dancehall');
        rows.sort((a, b) => b.t - a.t);
        if (!rows.length) return;
        const days = Math.max(1, Math.round(gap / 86400000));
        const when = days === 1 ? 'yesterday' : days + ' days ago';
        const sec = document.createElement('section');
        sec.className = 'section since-band';
        const wrap = document.createElement('div');
        wrap.className = 'wrap';
        const head = document.createElement('div');
        head.className = 'section-head';
        const kick = document.createElement('span');
        kick.className = 'kicker';
        kick.textContent = 'Since your last visit';
        const h2 = document.createElement('h2');
        h2.textContent = rows.length + ' new ' + (rows.length === 1 ? 'story' : 'stories') + ' since ' + when;
        head.appendChild(kick);
        head.appendChild(h2);
        wrap.appendChild(head);
        const ul = document.createElement('ul');
        ul.className = 'link-grid since-list';
        rows.slice(0, 6).forEach((r) => {
          const li = document.createElement('li');
          const a = document.createElement('a');
          a.href = r.href;
          a.textContent = r.title;
          const tag = document.createElement('span');
          tag.className = 'since-where';
          tag.textContent = r.where;
          li.appendChild(a);
          li.appendChild(tag);
          ul.appendChild(li);
        });
        wrap.appendChild(ul);
        sec.appendChild(wrap);
        const anchor = document.getElementById('hot');
        if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor);
        else mainEl.appendChild(sec);
      })
      .catch(() => { /* the strip is optional */ });
  };

  /* ---------------- share this page ----------------
     the phone's own share sheet on stories, artist pages and the charts, and a
     copied link where the browser has no share sheet */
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

  /* ---------------- story rail: every post, scrolling on its own ----------------
     the link page's Latest row and the More stories row under a story page are
     both built from dancehall.json, so they always hold every story with its
     own page. The row steps along by itself, stops while a finger, pointer or
     wheel is on it, and the arrows step it one card at a time. A static link
     stays in the row if the feed cannot be read. */
  const initLinks = () => {
    const rails = $$('[data-posts-rail], #lk-latest');
    if (!rails.length) return;
    const at404 = document.body.dataset.page === 'not-found';
    const segs = (location.pathname.endsWith('/') ? location.pathname.slice(0, -1) : location.pathname).split('/').filter(Boolean);
    const depth = location.pathname.endsWith('/') ? segs.length : Math.max(0, segs.length - 1);
    const root = at404 ? '/' : '../'.repeat(depth);
    const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const holds = new WeakMap();
    const pause = (rail, ms) => { holds.set(rail, Date.now() + ms); };
    const step = (rail, dir) => {
      const max = rail.scrollWidth - rail.clientWidth;
      if (max <= 8) return;
      const first = rail.firstElementChild;
      const by = first ? first.getBoundingClientRect().width + 14 : Math.max(240, rail.clientWidth * 0.8);
      const how = reduce ? 'auto' : 'smooth';
      if (dir > 0 && rail.scrollLeft >= max - 8) rail.scrollTo({ left: 0, behavior: how });
      else if (dir < 0 && rail.scrollLeft <= 8) rail.scrollTo({ left: max, behavior: how });
      else rail.scrollBy({ left: by * dir, behavior: how });
    };
    const wire = (rail) => {
      ['pointerdown', 'touchstart', 'wheel'].forEach((ev) => {
        rail.addEventListener(ev, () => pause(rail, 12000), { passive: true });
      });
      rail.addEventListener('pointerenter', () => pause(rail, 6000));
      rail.addEventListener('focusin', () => pause(rail, 20000));
      if (reduce) return;
      window.setInterval(() => {
        if (document.hidden) return;
        if (Date.now() < (holds.get(rail) || 0)) return;
        step(rail, 1);
      }, 4000);
    };
    rails.forEach(wire);
    $$('[data-rail-wrap]').forEach((box) => {
      const rail = box.querySelector('.lk-rail');
      if (!rail) return;
      const prev = box.querySelector('[data-rail-prev]');
      const next = box.querySelector('[data-rail-next]');
      if (prev) prev.addEventListener('click', () => { pause(rail, 12000); step(rail, -1); });
      if (next) next.addEventListener('click', () => { pause(rail, 12000); step(rail, 1); });
    });

    window.fetch(root + 'dancehall.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const items = (data && Array.isArray(data.items) ? data.items : [])
          .filter((it) => it && it.post && it.title);
        if (!items.length) return;
        const herePath = location.pathname;
        rails.forEach((rail) => {
          const frag = document.createDocumentFragment();
          let added = 0;
          items.forEach((it) => {
            const post = String(it.post);
            const href = /^https?:/i.test(post) ? post : root + 'dancehall/' + post;
            let path = href;
            try { path = new URL(href, location.href).pathname; } catch (e) { /* keep href */ }
            if (!at404 && path === herePath) return;
            const card = document.createElement('a');
            card.className = 'lk-story';
            card.href = href;
            const ph = document.createElement('span');
            ph.className = 'lk-story-img lk-story-ph';
            ph.setAttribute('aria-hidden', 'true');
            card.appendChild(ph);
            if (it.image) {
              const img = document.createElement('img');
              img.className = 'lk-story-img';
              img.alt = '';
              img.loading = added < 3 ? 'eager' : 'lazy';
              img.decoding = 'async';
              img.width = 640;
              img.height = 400;
              img.referrerPolicy = 'no-referrer';
              img.onerror = () => { if (img.parentNode) img.parentNode.replaceChild(ph, img); };
              img.src = String(it.image);
              card.replaceChild(img, ph);
            }
            const body = document.createElement('span');
            body.className = 'lk-story-body';
            const title = document.createElement('strong');
            title.className = 'lk-story-title';
            title.textContent = String(it.title).replace(/\s+/g, ' ').trim();
            const desc = document.createElement('span');
            desc.className = 'lk-story-desc';
            desc.textContent = String(it.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 140);
            const view = document.createElement('span');
            view.className = 'lk-story-btn';
            view.textContent = 'View';
            body.appendChild(title);
            if (desc.textContent) body.appendChild(desc);
            body.appendChild(view);
            card.appendChild(body);
            frag.appendChild(card);
            added += 1;
          });
          if (!added) return;
          rail.textContent = '';
          rail.appendChild(frag);
          /* the arrows have something to move now, and the row has a width */
          pause(rail, 1500);
        });

        /* the story page: the sidebar list and the story that follows this one.
           Reading to the very bottom and stopping there fades over to it. */
        const rows = items.map((it) => {
          const post = String(it.post);
          const href = /^https?:/i.test(post) ? post : root + 'dancehall/' + post;
          let path = href;
          try { path = new URL(href, location.href).pathname; } catch (e) { /* keep href */ }
          return { it: it, href: href, path: path };
        });
        const hereAt = rows.findIndex((row) => row.path === herePath);
        const side = $('[data-side-list]');
        if (side) {
          const list = document.createDocumentFragment();
          rows.filter((row) => row.path !== herePath).slice(0, 6).forEach((row) => {
            const li = document.createElement('li');
            const a = document.createElement('a');
            a.href = row.href;
            const thumb = document.createElement('span');
            thumb.className = 'side-thumb lk-story-ph lk-story-ph--sm';
            thumb.setAttribute('aria-hidden', 'true');
            if (row.it.image) {
              const img = document.createElement('img');
              img.className = 'side-thumb';
              img.alt = '';
              img.loading = 'lazy';
              img.decoding = 'async';
              img.width = 84;
              img.height = 56;
              img.referrerPolicy = 'no-referrer';
              img.onerror = () => { if (img.parentNode) img.parentNode.replaceChild(thumb, img); };
              img.src = String(row.it.image);
              a.appendChild(img);
            } else {
              a.appendChild(thumb);
            }
            const body = document.createElement('span');
            body.className = 'side-body';
            const title = document.createElement('strong');
            title.textContent = String(row.it.title).replace(/\s+/g, ' ').trim();
            const src = document.createElement('span');
            src.className = 'side-src';
            src.textContent = String(row.it.source || 'Dancehall').trim();
            body.appendChild(title);
            body.appendChild(src);
            a.appendChild(body);
            li.appendChild(a);
            list.appendChild(li);
          });
          if (list.childNodes.length) {
            side.textContent = '';
            side.appendChild(list);
          }
        }
        const nextCard = $('[data-next-story]');
        if (nextCard && rows.length > 1) {
          const pick = rows[(hereAt >= 0 ? hereAt + 1 : 0) % rows.length];
          if (pick && pick.path !== herePath) {
            nextCard.href = pick.href;
            const title = nextCard.querySelector('.next-title');
            if (title) title.textContent = String(pick.it.title).replace(/\s+/g, ' ').trim();
            const kicker = nextCard.querySelector('.next-kicker');
            if (kicker) kicker.textContent = 'Next story · ' + String(pick.it.source || 'Dancehall').trim();
            const old = nextCard.querySelector('.next-story-img');
            if (old) old.remove();
            if (pick.it.image) {
              const img = document.createElement('img');
              img.className = 'next-story-img';
              img.alt = '';
              img.loading = 'lazy';
              img.decoding = 'async';
              img.width = 800;
              img.height = 450;
              img.referrerPolicy = 'no-referrer';
              img.src = String(pick.it.image);
              const first = nextCard.firstElementChild;
              nextCard.insertBefore(img, first);
            }
            /* the card sits at the very foot of the page, after the channel
               block this script adds, so scrolling to the end lands on it */
            const sec = nextCard.closest('section');
            const footer = $('.site-footer');
            if (sec && footer && footer.parentNode) {
              window.setTimeout(() => { footer.parentNode.insertBefore(sec, footer); }, 0);
            }
            /* at the end of the page, with the card in view and the reader
               stopped there, the page fades over to it; a tap goes at once */
            let left = false, timer = 0, ticking = false;
            nextCard.addEventListener('click', () => { left = true; });
            if (!reduce) {
              const arm = () => {
                if (left) return;
                const r = nextCard.getBoundingClientRect();
                const seen = r.height > 0 && (Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0)) > r.height * 0.85;
                if (seen) {
                  if (timer) return;
                  nextCard.classList.add('is-arming');
                  timer = window.setTimeout(() => {
                    if (left) return;
                    left = true;
                    document.body.classList.add('is-leaving');
                    window.setTimeout(() => { location.href = pick.href; }, 300);
                  }, 2200);
                } else if (timer) {
                  window.clearTimeout(timer);
                  timer = 0;
                  nextCard.classList.remove('is-arming');
                }
              };
              window.addEventListener('scroll', () => {
                if (ticking) return;
                ticking = true;
                window.requestAnimationFrame(() => { ticking = false; arm(); });
              }, { passive: true });
              arm();
            }
          }
        }
      })
      .catch(() => { /* the static link in the row stays */ });
  };

  /* ---------------- internet speed test ---------------- */
  const initSpeedTest = () => {
    const startBtn = $('#st-start');
    if (!startBtn) return;
    const bar = $('#st-bar');
    const status = $('#st-status');
    const sizeEl = $('#st-size');
    const out = {
      down: $('#st-down'), up: $('#st-up'), ping: $('#st-ping'), jitter: $('#st-jitter'),
      time: $('#st-upload-time'), uploadRate: $('#st-upload-rate'),
      uploadSub: $('#st-upload-sub'), verdict: $('#st-verdict'), note: $('#st-note')
    };
    const DOWN_BYTES = 12000000;
    const UP_BYTES = 2000000;
    const BASE = 'https://speed.cloudflare.com/__down?bytes=';
    const UP_URL = 'https://speed.cloudflare.com/__up';
    let running = false;
    let lastUp = 0;

    const setBar = (v) => { if (bar) bar.style.transform = 'scaleX(' + Math.max(0, Math.min(1, v)) + ')'; };
    const say = (t) => { if (status) status.textContent = t; };
    const mbps = (bytes, ms) => ms > 0 ? (bytes * 8) / ms / 1000 : 0;
    const one = (n) => Number.isFinite(n) ? n.toFixed(1) : '—';

    const fmtDuration = (sec) => {
      if (!Number.isFinite(sec) || sec <= 0) return '—';
      if (sec < 60) return Math.max(1, Math.round(sec)) + ' sec';
      if (sec < 3600) {
        const m = Math.floor(sec / 60);
        const s = Math.round(sec - m * 60);
        return s ? m + ' min ' + s + ' sec' : m + ' min';
      }
      const h = Math.floor(sec / 3600);
      const m = Math.round((sec - h * 3600) / 60);
      return m ? h + ' hr ' + m + ' min' : h + ' hr';
    };

    const updateUpload = () => {
      const sizeMB = toNum(sizeEl);
      const up = lastUp;
      if (out.time) out.time.textContent = '—';
      if (out.uploadRate) out.uploadRate.textContent = up > 0 ? one(up) : '—';
      if (!(up > 0)) {
        if (out.uploadSub) out.uploadSub.textContent = 'run the test first';
        if (out.verdict) out.verdict.textContent = 'Run the speed test above and this fills in with the time your video needs.';
        return;
      }
      if (!(sizeMB > 0)) {
        if (out.uploadSub) out.uploadSub.textContent = 'enter a file size in MB';
        if (out.verdict) out.verdict.textContent = 'Enter the video size in megabytes to see how long the upload takes at ' + one(up) + ' Mbps.';
        return;
      }
      const sec = (sizeMB * 8) / up;
      if (out.time) out.time.textContent = fmtDuration(sec);
      if (out.uploadSub) out.uploadSub.textContent = sizeMB + ' MB at ' + one(up) + ' Mbps';
      if (out.verdict) {
        const tip = up >= 20
          ? 'That is plenty for uploading 1080p video and running a 1080p live stream.'
          : up >= 10
            ? 'That is enough for 1080p uploads, though a 4K file will take a while.'
            : up >= 6
              ? 'A 1080p live stream needs about 6–10 Mbps, so you are at the bottom of that range.'
              : 'Uploads will be slow at this speed — a 1080p live stream needs about 6–10 Mbps.';
        out.verdict.textContent = 'A ' + sizeMB + ' MB file at ' + one(up) + ' Mbps takes about ' + fmtDuration(sec) + '. ' + tip;
      }
    };

    const pingOnce = async () => {
      const t0 = performance.now();
      const res = await fetch(BASE + '0&t=' + Math.random(), { cache: 'no-store' });
      if (!res.ok) throw new Error('ping ' + res.status);
      await res.arrayBuffer();
      return performance.now() - t0;
    };

    const withTimeout = async (limit, work) => {
      const ctrl = window.AbortController ? new AbortController() : null;
      const timer = ctrl ? window.setTimeout(() => ctrl.abort(), limit) : 0;
      try {
        return await work(ctrl ? ctrl.signal : undefined);
      } finally {
        if (timer) window.clearTimeout(timer);
      }
    };

    const measureDown = () => withTimeout(45000, async (signal) => {
      const t0 = performance.now();
      const res = await fetch(BASE + DOWN_BYTES + '&t=' + Math.random(), { cache: 'no-store', signal: signal });
      if (!res.ok) throw new Error('download ' + res.status);
      let got = 0;
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          got += chunk.value ? chunk.value.byteLength : 0;
          const pc = Math.min(1, got / DOWN_BYTES);
          setBar(0.25 + 0.5 * pc);
          say('Measuring download… ' + Math.round(pc * 100) + '%');
        }
      } else {
        const buf = await res.arrayBuffer();
        got = buf.byteLength;
        setBar(0.75);
      }
      return { bytes: got || DOWN_BYTES, ms: performance.now() - t0 };
    });

    const measureUp = () => withTimeout(45000, async (signal) => {
      const body = new Uint8Array(UP_BYTES);
      if (window.crypto && crypto.getRandomValues) {
        for (let i = 0; i < body.length; i += 65536) {
          crypto.getRandomValues(body.subarray(i, Math.min(i + 65536, body.length)));
        }
      }
      const t0 = performance.now();
      const res = await fetch(UP_URL, { method: 'POST', body: body, cache: 'no-store', signal: signal });
      if (!res.ok) throw new Error('upload ' + res.status);
      await res.arrayBuffer();
      return { bytes: UP_BYTES, ms: performance.now() - t0 };
    });

    const run = async () => {
      if (running) return;
      running = true;
      const label = startBtn.textContent;
      startBtn.disabled = true;
      startBtn.textContent = 'Testing…';
      setBar(0.02);
      ['down', 'up', 'ping', 'jitter'].forEach((k) => { if (out[k]) out[k].textContent = '—'; });
      try {
        say('Checking ping…');
        const pings = [];
        for (let i = 0; i < 3; i += 1) {
          pings.push(await pingOnce());
          setBar(0.08 + i * 0.05);
        }
        const avg = pings.reduce((a, b) => a + b, 0) / pings.length;
        let jit = 0;
        for (let i = 1; i < pings.length; i += 1) jit += Math.abs(pings[i] - pings[i - 1]);
        jit = pings.length > 1 ? jit / (pings.length - 1) : 0;
        if (out.ping) out.ping.textContent = one(avg);
        if (out.jitter) out.jitter.textContent = one(jit);

        say('Measuring download… 0%');
        const down = await measureDown();
        const d = mbps(down.bytes, down.ms);
        if (out.down) out.down.textContent = one(d);
        setBar(0.8);

        say('Measuring upload…');
        const up = await measureUp();
        const u = mbps(up.bytes, up.ms);
        if (out.up) out.up.textContent = one(u);
        lastUp = u;
        updateUpload();
        setBar(1);
        say('Done — download ' + one(d) + ' Mbps, upload ' + one(u) + ' Mbps, ping ' + one(avg) + ' ms.');
        if (out.note) {
          out.note.textContent = 'Measured to Cloudflare’s nearest test node: the same thing every browser speed test measures. Run it twice, at different times of day, and note the worse figure.';
        }
      } catch (e) {
        say('The test could not finish — check your connection or an ad blocker that might block the speed-test endpoint, then try again.');
      } finally {
        running = false;
        startBtn.disabled = false;
        startBtn.textContent = label;
        window.setTimeout(() => { if (!running) setBar(0); }, 1400);
      }
    };

    $$('[data-size]').forEach((chip) => {
      chip.setAttribute('aria-pressed', 'false');
      chip.addEventListener('click', () => {
        if (sizeEl) sizeEl.value = chip.dataset.size || '';
        $$('[data-size]').forEach((c) => c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'));
        if (!running) updateUpload();
      });
    });
    if (sizeEl) sizeEl.addEventListener('input', () => { if (!running) updateUpload(); });
    startBtn.addEventListener('click', run);
    updateUpload();
  };

  /* ---------------- site search ---------------- */
  const initSearch = () => {
    const form = $('#search-form');
    const input = $('#search-q');
    const status = $('#search-status');
    const list = $('#search-results');
    if (!form || !input || !status || !list) return;
    let index = null;
    let loading = null;
    let timer = 0;

    const load = () => {
      if (index) return Promise.resolve(index);
      if (loading) return loading;
      loading = fetch('search-index.json', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then((data) => (Array.isArray(data.pages) ? data.pages : []))
        .catch(() => [])
        .then((pages) => { index = pages; return pages; });
      return loading;
    };

    const tokensOf = (q) => String(q || '').toLowerCase()
      .replace(/[^a-z0-9\u00c0-\u024f\s'\u2019-]+/g, ' ').split(/\s+/).filter(Boolean);

    /* everyday words map onto the words the pages use */
    const SYNONYMS = {
      pay: 'payout', pays: 'payout', paid: 'payout', payouts: 'payout',
      earn: 'earnings', earns: 'earnings', earning: 'earnings', make: 'earnings', money: 'earnings', income: 'earnings',
      short: 'shorts', reel: 'instagram', reels: 'instagram', ig: 'instagram', yt: 'youtube', tt: 'tiktok',
      monetise: 'monetization', monetised: 'monetization', monetize: 'monetization',
      sponsor: 'brand', sponsors: 'brand', sponsorship: 'brand', sponsored: 'brand', deal: 'brand', deals: 'brand',
      taxes: 'tax', rates: 'rate', calculators: 'calculator', view: 'views', subs: 'subscribers'
    };
    const search = (pages, q) => {
      const tokens = tokensOf(q);
      if (!tokens.length) return [];
      const scoreOf = (p, tok) => {
        let s = 0;
        if (String(p.t || '').toLowerCase().includes(tok)) s += 8;
        if (String(p.h || '').toLowerCase().includes(tok)) s += 4;
        if (String(p.d || '').toLowerCase().includes(tok)) s += 2;
        if (String(p.x || '').toLowerCase().includes(tok)) s += 2;
        if (String(p.u || '').toLowerCase().includes(tok)) s += 1;
        return s;
      };
      const all = [];
      const some = [];
      for (const p of pages) {
        let total = 0;
        let matched = 0;
        for (const tok of tokens) {
          const alt = SYNONYMS[tok];
          const s = Math.max(scoreOf(p, tok), alt ? scoreOf(p, alt) * 0.8 : 0);
          if (s) { total += s; matched += 1; }
        }
        if (matched) {
          /* tools and guides answer a question better than a dated story */
          const u = String(p.u || '');
          if (u.indexOf('/tools/') === 0 || u.indexOf('/guides/') === 0) total += 2;
          if (matched === tokens.length) all.push({ p, score: total });
          else some.push({ p, score: total });
        }
      }
      /* every word first; if that finds nothing, the pages that hold some of them */
      const hits = all.length ? all : (tokens.length > 1 ? some : []);
      hits.sort((a, b) => b.score - a.score || String(a.p.t || '').localeCompare(String(b.p.t || '')));
      return hits;
    };

    /* the sentence the page matches in, when the match is in its body rather
       than its title; otherwise the sentence the page describes itself with */
    const excerptFor = (p, tokens) => {
      const x = String(p.x || '');
      const title = String(p.t || '').toLowerCase();
      if (!x || !tokens.length || tokens.some((tok) => title.includes(tok))) return p.d || x;
      const low = x.toLowerCase();
      let at = -1;
      for (const tok of tokens) {
        const i = low.indexOf(tok);
        if (i >= 0 && (at < 0 || i < at)) at = i;
      }
      if (at < 0) return p.d || x;
      const from = Math.max(0, at - 60);
      const to = Math.min(x.length, at + 140);
      return (from > 0 ? '…' : '') + x.slice(from, to).trim() + (to < x.length ? '…' : '');
    };

    const render = (hits, tokens) => {
      list.textContent = '';
      const frag = document.createDocumentFragment();
      hits.slice(0, 24).forEach((hit) => {
        const card = document.createElement('article');
        card.className = 'news-card';
        const meta = document.createElement('div');
        meta.className = 'news-meta';
        const kind = document.createElement('span');
        kind.className = 'news-source';
        kind.textContent = hit.p.s || 'Page';
        meta.appendChild(kind);
        const h3 = document.createElement('h3');
        const a = document.createElement('a');
        a.href = hit.p.u || '/';
        a.textContent = hit.p.t || 'Untitled page';
        h3.appendChild(a);
        card.appendChild(meta);
        card.appendChild(h3);
        const excerpt = excerptFor(hit.p, tokens || []);
        if (excerpt) {
          const p = document.createElement('p');
          p.className = 'news-excerpt';
          p.textContent = excerpt;
          card.appendChild(p);
        }
        frag.appendChild(card);
      });
      list.appendChild(frag);
    };

    const update = () => {
      const q = input.value.trim();
      if (q.length < 2) {
        list.textContent = '';
        status.textContent = 'Type at least two letters';
        return;
      }
      load().then((pages) => {
        if (!pages.length) {
          status.textContent = 'Search is not available right now — browse the sections below';
          return;
        }
        const tokens = tokensOf(q);
        const hits = search(pages, q);
        if (!hits.length) {
          list.textContent = '';
          status.textContent = 'Nothing matched “' + q + '” — try a single word';
          return;
        }
        render(hits, tokens);
        status.textContent = hits.length + (hits.length === 1 ? ' page matches' : ' pages match');
      });
    };

    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(update, 140); });
    input.addEventListener('focus', () => { load(); }, { once: true });
    form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(timer); update(); });

    /* a search box elsewhere on the site (the 404 page, a shared link) arrives
       as /search.html?q=…: fill the field and run it straight away */
    let fromUrl = '';
    try { fromUrl = new URLSearchParams(location.search).get('q') || ''; } catch (e) { fromUrl = ''; }
    if (fromUrl.trim().length >= 2) {
      input.value = fromUrl.trim();
      update();
    }
  };

  /* ---------------- the web search page: search the public web ---------------- */
  const initWebSearch = () => {
    const form = $('#web-form');
    const input = $('#web-q');
    const status = $('#web-status');
    const resultsBox = $('#web-results');
    if (!form || !input || !status || !resultsBox) return;
    let busy = false;

    const elsewhere = (q) => {
      const p = document.createElement('p');
      p.className = 'form-note';
      p.appendChild(document.createTextNode('Search this elsewhere: '));
      const ddg = document.createElement('a');
      ddg.href = 'https://duckduckgo.com/?q=' + encodeURIComponent(q);
      ddg.target = '_blank';
      ddg.rel = 'noopener noreferrer';
      ddg.textContent = 'DuckDuckGo';
      const g = document.createElement('a');
      g.href = 'https://www.google.com/search?q=' + encodeURIComponent(q);
      g.target = '_blank';
      g.rel = 'noopener noreferrer';
      g.textContent = 'Google';
      p.appendChild(ddg);
      p.appendChild(document.createTextNode(' · '));
      p.appendChild(g);
      resultsBox.appendChild(p);
    };

    const paintResults = (results) => {
      resultsBox.textContent = '';
      results.forEach((r) => {
        const card = document.createElement('article');
        card.className = 'news-card';
        const meta = document.createElement('div');
        meta.className = 'news-meta';
        const host = document.createElement('span');
        host.className = 'news-source';
        host.textContent = r.host || 'Web';
        meta.appendChild(host);
        const h3 = document.createElement('h3');
        const a = document.createElement('a');
        a.href = r.url || '#';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = r.title || r.url || 'Result';
        h3.appendChild(a);
        card.appendChild(meta);
        card.appendChild(h3);
        if (r.snippet) {
          const p = document.createElement('p');
          p.className = 'news-excerpt';
          p.textContent = r.snippet;
          card.appendChild(p);
        }
        resultsBox.appendChild(card);
      });
    };

    const run = (raw) => {
      const q = String(raw || '').trim();
      if (q.length < 2) { status.textContent = 'Type at least two letters'; return; }
      if (busy) return;
      busy = true;
      resultsBox.textContent = '';
      status.textContent = 'Searching the web…';
      try {
        const u = new URL(location.href);
        u.search = '?q=' + encodeURIComponent(q);
        history.replaceState(null, '', u.toString());
      } catch (e) { /* the address bar is not essential */ }
      fetch('/api/websearch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ q: q })
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then((data) => {
          busy = false;
          if (!data || !data.ok) {
            status.textContent = (data && data.error) || 'The search failed — try again in a moment.';
            elsewhere(q);
            return;
          }
          const results = Array.isArray(data.results) ? data.results : [];
          if (!results.length) {
            status.textContent = 'Nothing came back for “' + q + '” — try different words';
            elsewhere(q);
            return;
          }
          paintResults(results);
          status.textContent = results.length + (results.length === 1 ? ' result' : ' results') + ' — each opens in a new tab';
        })
        .catch(() => {
          busy = false;
          status.textContent = 'The web search runs on the live site — this preview has no search service.';
          elsewhere(q);
        });
    };

    form.addEventListener('submit', (e) => { e.preventDefault(); run(input.value); });
    let start = '';
    try { start = new URLSearchParams(location.search).get('q') || ''; } catch (e) { start = ''; }
    if (start) { input.value = start; run(start); }
  };

  /* ---------------- the reader poll: a favourite artist ---------------- */
  const initVote = () => {
    const buttons = $$('[data-vote]');
    const panels = $$('[data-vote-tally]');
    if (!buttons.length && !panels.length) return;
    const dayKey = 'tm_vote_' + new Date().toISOString().slice(0, 10);
    const read = () => { try { return localStorage.getItem(dayKey) || ''; } catch (e) { return ''; } };
    const write = (slug) => { try { localStorage.setItem(dayKey, slug); } catch (e) { /* ignore */ } };

    const paint = (data) => {
      const mine = read();
      buttons.forEach((b) => {
        const on = b.dataset.vote === mine;
        b.classList.toggle('is-voted', on);
        if (mine) b.disabled = true;
      });
      $$('[data-vote-status]').forEach((s) => { s.textContent = mine ? 'Your vote is counted for today.' : ''; });
      if (!panels.length) return;
      panels.forEach((panel) => {
        panel.textContent = '';
        const top = data && Array.isArray(data.top) ? data.top : [];
        if (!top.length) {
          const p = document.createElement('p');
          p.className = 'form-note';
          p.textContent = data && data.ok ? 'No votes yet — be the first to pick.' : 'The poll opens on the live site — the chart above is the weekly ranking.';
          panel.appendChild(p);
          return;
        }
        const max = Math.max.apply(null, top.map((t) => t.n).concat([1]));
        const list = document.createElement('ul');
        list.className = 'vote-rows';
        top.forEach((t) => {
          const li = document.createElement('li');
          li.className = 'vote-row' + (t.slug === mine ? ' is-mine' : '');
          const n = document.createElement('span');
          n.className = 'vote-name';
          n.textContent = t.name || t.slug;
          const bar = document.createElement('span');
          bar.className = 'vote-bar';
          const fill = document.createElement('i');
          fill.style.width = Math.max(5, Math.round((t.n / max) * 100)) + '%';
          bar.appendChild(fill);
          const c = document.createElement('span');
          c.className = 'vote-n';
          c.textContent = String(t.n);
          li.appendChild(n);
          li.appendChild(bar);
          li.appendChild(c);
          list.appendChild(li);
        });
        panel.appendChild(list);
        const note = document.createElement('p');
        note.className = 'form-note';
        const total = Number(data.total) || 0;
        note.textContent = total + ' vote' + (total === 1 ? '' : 's') + ' so far. One vote per visitor a day, no sign-up.';
        panel.appendChild(note);
      });
    };

    const load = () => fetch('/api/vote', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    const refresh = () => load().then((data) => { paint(data || { ok: false, top: [] }); });

    buttons.forEach((b) => b.addEventListener('click', () => {
      const slug = b.dataset.vote;
      if (!slug || read() || b.disabled) return;
      b.disabled = true;
      fetch('/api/vote', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ slug: slug })
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then((data) => { write(slug); paint(data); })
        .catch(() => {
          b.disabled = false;
          $$('[data-vote-status]').forEach((s) => { s.textContent = 'The vote could not be sent — try again in a moment.'; });
        });
    }));

    refresh();
  };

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
