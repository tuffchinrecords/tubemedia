/* Draws a 1200×630 share card for every tool and guide page as an SVG, from
   the same ranges the calculators give. Networks take PNG or JPEG, not SVG, so
   .github/workflows/cards.yml rasterises each one with rsvg-convert into
   images/og/<slug>.png and commits both. Pages point og:image and
   twitter:image at their own card.

   Usage: node scripts/build-cards.mjs */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'images/og');
const W = 1200, H = 630;
const LIME = '#c8ff2e', PINK = '#ff2e88', CYAN = '#19e7ff', VIOLET = '#7b5cff', ORANGE = '#ff7a1a';
const INK = '#f6f3ec', INK2 = '#cfcdc4', MUTED = '#9c9cb0';
const FONT = 'Arial Black, Impact, Helvetica Neue, Arial, sans-serif';
const BODY = 'Helvetica Neue, Arial, sans-serif';

/* the pages that get a card: the page, the folder, the accent, the words and a motif */
const CARDS = [
  /* guides — the same words as their Pinterest pin */
  { slug: 'creator-money-guide', dir: 'guides', accent: LIME, kicker: 'START HERE', lines: ['THE COMPLETE', 'CREATOR MONEY', 'GUIDE'], note: 'every platform, in one place', motif: 'book' },
  { slug: 'youtube-earnings-by-subscribers', dir: 'guides', accent: LIME, kicker: 'YOUTUBE', lines: ['WHAT A CHANNEL', 'PAYS BY', 'SUBSCRIBERS'], figure: '1K → 1M', note: 'by subscribers', motif: 'steps' },
  { slug: 'youtube-rpm-by-niche', dir: 'guides', accent: CYAN, kicker: 'YOUTUBE RPM', lines: ['RPM BY', 'NICHE'], figure: '$1.20 – $12', note: 'per 1,000 views', motif: 'bars' },
  { slug: 'how-much-youtube-shorts-pay', dir: 'guides', accent: LIME, kicker: 'YOUTUBE SHORTS', lines: ['WHAT SHORTS', 'PAY'], figure: '$30 – $100', note: 'for 1 million views', motif: 'phone' },
  { slug: 'tiktok-creator-rewards-eligibility', dir: 'guides', accent: CYAN, kicker: 'TIKTOK REWARDS', lines: ['CREATOR', 'REWARDS', 'ELIGIBILITY'], figure: '10,000', note: 'followers to qualify', motif: 'check' },
  { slug: 'tiktok-creator-rewards-payout', dir: 'guides', accent: CYAN, kicker: 'TIKTOK REWARDS', lines: ['WHAT IT', 'PAYS'], figure: '$0.30 – $0.80', note: 'per 1,000 qualified views', motif: 'coin' },
  { slug: 'views-to-make-1000-a-month', dir: 'guides', accent: LIME, kicker: 'CREATOR INCOME', lines: ['HOW MANY', 'VIEWS FOR', '$1,000'], note: 'a month', motif: 'ring' },
  { slug: 'instagram-brand-deal-rates', dir: 'guides', accent: VIOLET, kicker: 'INSTAGRAM', lines: ['BRAND DEAL', 'RATES'], note: 'by follower tier', motif: 'glyph' },
  { slug: 'instagram-story-pricing', dir: 'guides', accent: PINK, kicker: 'INSTAGRAM STORIES', lines: ['STORY', 'PRICING'], note: 'by follower tier', motif: 'frames' },
  { slug: 'youtube-integration-pricing', dir: 'guides', accent: LIME, kicker: 'YOUTUBE', lines: ['INTEGRATION', 'PRICING'], figure: '$15 – $35', note: 'per 1,000 views', motif: 'bars' },
  { slug: 'youtube-earnings-by-country', dir: 'guides', accent: ORANGE, kicker: 'YOUTUBE', lines: ['EARNINGS BY', 'COUNTRY'], note: 'US · UK · NG · KE · IN · BR', motif: 'globe' },
  { slug: 'youtube-1-million-views-pay', dir: 'guides', accent: LIME, kicker: 'YOUTUBE', lines: ['WHAT 1 MILLION', 'VIEWS PAY'], figure: '$400 – $12,000', note: 'long-form · by niche', motif: 'coin' },
  { slug: 'is-tiktok-creator-rewards-worth-it', dir: 'guides', accent: CYAN, kicker: 'TIKTOK REWARDS', lines: ['IS IT', 'WORTH IT?'], note: 'qualified views · what it pays', motif: 'check' },
  { slug: 'tiktok-brand-deal-rates', dir: 'guides', accent: PINK, kicker: 'TIKTOK DEALS', lines: ['BRAND DEAL', 'RATES'], figure: '$3 – $10', note: 'per 1,000 views', motif: 'bars' },
  { slug: 'good-engagement-rate', dir: 'guides', accent: CYAN, kicker: 'ENGAGEMENT', lines: ['WHAT IS A', 'GOOD RATE?'], note: 'by platform and account size', motif: 'ring' },
  { slug: 'media-kit-examples', dir: 'guides', accent: VIOLET, kicker: 'MEDIA KIT', lines: ['MEDIA KIT', 'EXAMPLES'], note: 'audience · engagement · prices', motif: 'book' },
  { slug: 'rate-card-examples', dir: 'guides', accent: LIME, kicker: 'RATE CARD', lines: ['RATE CARD', 'EXAMPLES'], figure: '$20 – $50', note: 'per 1,000 views · dedicated', motif: 'bars' },
  { slug: 'invoice-examples', dir: 'guides', accent: PINK, kicker: 'INVOICES', lines: ['INVOICE', 'EXAMPLES'], note: 'tax · deposit · late fee', motif: 'check' },
  { slug: 'tax-set-aside-by-country', dir: 'guides', accent: ORANGE, kicker: 'CREATOR TAX', lines: ['TAX SET-ASIDE', 'BY COUNTRY'], figure: '16.6% – 23.1%', note: 'at 60,000 net · 4 countries', motif: 'globe' },
  { slug: 'creator-payout-schedule', dir: 'guides', accent: CYAN, kicker: 'PAYOUTS', lines: ['WHEN CREATORS', 'GET PAID'], figure: '21st – 26th', note: 'AdSense · TikTok · Instagram', motif: 'coin' },
  { slug: 'brand-deal-contract-red-flags', dir: 'guides', accent: PINK, kicker: 'BRAND DEALS', lines: ['CONTRACT', 'RED FLAGS'], note: '12 clauses to check first', motif: 'check' },
  { slug: 'youtube-revenue-share', dir: 'guides', accent: LIME, kicker: 'YOUTUBE SPLITS', lines: ['THE YOUTUBE', 'SPLIT'], figure: '55% / 45%', note: 'long-form ads · Shorts pool', motif: 'bars' },
  { slug: 'budgeting-irregular-income', dir: 'guides', accent: CYAN, kicker: 'MONEY HABITS', lines: ['PAY YOURSELF', 'A SALARY'], note: 'baseline · tax · buffer', motif: 'book' },
  { slug: 'youtube-partner-program-requirements', dir: 'guides', accent: LIME, kicker: 'YOUTUBE PARTNER', lines: ['GET', 'MONETISED'], figure: '1K + 4K', note: 'subscribers · watch hours', motif: 'steps' },
  { slug: 'raise-brand-deal-rates', dir: 'guides', accent: PINK, kicker: 'BRAND DEALS', lines: ['RAISE YOUR', 'RATES'], note: 'when · how much · what to say', motif: 'bars' },

  /* tools */
  { slug: 'earnings-calculator', dir: 'tools', accent: LIME, kicker: 'YOUTUBE · TIKTOK · INSTAGRAM', lines: ['EARNINGS', 'CALCULATOR'], figure: '$0.60 – $12', note: 'RPM by niche and country', motif: 'coin' },
  { slug: 'sponsorship-calculator', dir: 'tools', accent: PINK, kicker: 'BRAND DEALS', lines: ['BRAND DEAL', 'CALCULATOR'], figure: '$20 – $50', note: 'per 1,000 views · dedicated', motif: 'bars' },
  { slug: 'engagement-calculator', dir: 'tools', accent: CYAN, kicker: 'ENGAGEMENT', lines: ['ENGAGEMENT', 'RATE'], note: 'benchmarks by platform and size', motif: 'ring' },
  { slug: 'tiktok-creator-rewards-calculator', dir: 'tools', accent: CYAN, kicker: 'TIKTOK REWARDS', lines: ['REWARDS', 'CALCULATOR'], figure: '$0.30 – $0.80', note: 'per 1,000 qualified views', motif: 'coin' },
  { slug: 'forex-risk-calculator', dir: 'tools', accent: VIOLET, kicker: 'FOREX', lines: ['RISK', 'CALCULATOR'], note: 'lot size · stop distance · R:R', motif: 'bars' },
  { slug: 'tax-set-aside-calculator', dir: 'tools', accent: ORANGE, kicker: 'CREATOR TAX', lines: ['TAX SET-ASIDE', 'CALCULATOR'], figure: '16.6% – 23.1%', note: 'US · UK · CA · AU at 60,000', motif: 'globe' },
  { slug: 'brand-deal-invoice', dir: 'tools', accent: PINK, kicker: 'INVOICES', lines: ['BRAND DEAL', 'INVOICE'], note: 'tax · deposit · late fee', motif: 'check' },
  { slug: 'rate-card', dir: 'tools', accent: LIME, kicker: 'RATE CARD', lines: ['RATE CARD', 'GENERATOR'], figure: '$20 – $50', note: 'per 1,000 views · dedicated', motif: 'bars' },
  { slug: 'media-kit', dir: 'tools', accent: VIOLET, kicker: 'MEDIA KIT', lines: ['MEDIA KIT', 'GENERATOR'], note: 'audience · engagement · prices', motif: 'book' },
  { slug: 'pitch-email', dir: 'tools', accent: CYAN, kicker: 'BRAND PITCH', lines: ['PITCH EMAIL', 'GENERATOR'], note: 'one deliverable · one fee', motif: 'glyph' },
  { slug: 'pitch-tracker', dir: 'tools', accent: CYAN, kicker: 'PITCH TRACKER', lines: ['TRACK YOUR', 'PITCHES'], note: 'agreed value · follow-ups', motif: 'check' },
  { slug: 'contract-checklist', dir: 'tools', accent: VIOLET, kicker: 'BRAND DEALS', lines: ['DEAL', 'CHECKLIST'], note: 'six things to agree in writing', motif: 'check' },
  { slug: 'content-calendar', dir: 'tools', accent: LIME, kicker: 'CONTENT CALENDAR', lines: ['CONTENT', 'CALENDAR'], note: 'plan posts · keep them moving', motif: 'frames' },
  { slug: 'ai-analyzer', dir: 'tools', accent: ORANGE, kicker: 'TITLE ANALYZER', lines: ['YOUTUBE TITLE', 'ANALYZER'], note: 'titles · hooks · RPM range', motif: 'phone' },
  { slug: 'media-downloader', dir: 'tools', accent: CYAN, kicker: 'MEDIA', lines: ['MEDIA', 'DOWNLOADER'], note: 'video · audio · images', motif: 'phone' }
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* text drawn to an exact width, so a fallback font never runs off the card */
const text = (t, x, y, fs, fill, extra) => {
  const maxW = extra && extra.maxW ? extra.maxW : 860;
  const w = Math.min(maxW, Math.round(String(t).length * fs * 0.6));
  return '<text x="' + x + '" y="' + y + '" font-family="' + (extra && extra.body ? BODY : FONT) + '" font-size="' + fs
    + '"' + (extra && extra.spacing ? ' letter-spacing="' + extra.spacing + '"' : '')
    + ' fill="' + fill + '" textLength="' + w + '" lengthAdjust="spacingAndGlyphs">' + esc(t) + '</text>';
};

/* each motif lives in a 700×620 box of its own: the card scales and places it */
const motif = (kind, a) => {
  if (kind === 'bars') {
    return '<rect x="20" y="450" width="96" height="150" rx="12" fill="#2b2b38"/>'
      + '<rect x="148" y="370" width="96" height="230" rx="12" fill="#3a3a4a"/>'
      + '<rect x="276" y="270" width="96" height="330" rx="12" fill="' + a + '" fill-opacity=".55"/>'
      + '<rect x="404" y="150" width="96" height="450" rx="12" fill="' + a + '"/>'
      + '<rect x="532" y="60" width="96" height="540" rx="12" fill="' + a + '"/>'
      + '<path d="M0 600H660" stroke="' + INK + '" stroke-opacity=".22" stroke-width="4"/>';
  }
  if (kind === 'steps') {
    return '<rect x="10" y="440" width="150" height="160" rx="14" fill="#2f3a22"/>'
      + '<rect x="170" y="310" width="150" height="290" rx="14" fill="#4a5c28"/>'
      + '<rect x="330" y="170" width="150" height="430" rx="14" fill="#8fbb0a"/>'
      + '<rect x="490" y="40" width="150" height="560" rx="14" fill="' + a + '"/>'
      + '<path d="M40 420L210 290L370 150L540 20" fill="none" stroke="' + INK + '" stroke-opacity=".45" stroke-width="5" stroke-dasharray="14 12"/>';
  }
  if (kind === 'coin') {
    return '<path d="M140 480v60a210 74 0 0 0 420 0v-60z" fill="#7ea600"/>'
      + '<ellipse cx="350" cy="480" rx="210" ry="74" fill="#8ab40a"/>'
      + '<path d="M170 400v60a180 64 0 0 0 360 0v-60z" fill="#7ea600"/>'
      + '<ellipse cx="350" cy="400" rx="180" ry="64" fill="' + a + '" fill-opacity=".85"/>'
      + '<path d="M200 320v60a150 54 0 0 0 300 0v-60z" fill="#6f9a00"/>'
      + '<ellipse cx="350" cy="320" rx="150" ry="54" fill="' + a + '"/>'
      + '<text x="350" y="350" text-anchor="middle" font-family="' + FONT + '" font-size="86" font-weight="900" fill="#10140a">$</text>';
  }
  if (kind === 'phone') {
    return '<rect x="160" y="20" width="380" height="600" rx="48" fill="#0d151a" stroke="' + a + '" stroke-width="6"/>'
      + '<rect x="240" y="50" width="220" height="12" rx="6" fill="#22333c"/>'
      + '<circle cx="350" cy="280" r="80" fill="' + INK + '"/>'
      + '<path d="M326 242l64 38-64 38z" fill="#0d151a"/>'
      + '<rect x="216" y="460" width="268" height="16" rx="8" fill="#22333c"/>'
      + '<rect x="216" y="504" width="180" height="16" rx="8" fill="#22333c"/>';
  }
  if (kind === 'check') {
    return '<circle cx="350" cy="310" r="230" fill="none" stroke="' + a + '" stroke-width="18"/>'
      + '<path d="M246 310l74 78 150-172" fill="none" stroke="' + a + '" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  if (kind === 'book') {
    return '<rect x="100" y="60" width="500" height="540" rx="26" fill="#141a10" stroke="' + a + '" stroke-width="8"/>'
      + '<path d="M180 60V-20l40 24 40-24v80z" fill="' + PINK + '"/>'
      + '<rect x="160" y="160" width="380" height="28" rx="14" fill="' + a + '"/>'
      + '<rect x="160" y="230" width="300" height="28" rx="14" fill="' + a + '" fill-opacity=".7"/>'
      + '<rect x="160" y="300" width="340" height="28" rx="14" fill="' + a + '" fill-opacity=".5"/>'
      + '<rect x="160" y="370" width="250" height="28" rx="14" fill="' + a + '" fill-opacity=".32"/>'
      + '<rect x="160" y="440" width="280" height="28" rx="14" fill="' + a + '" fill-opacity=".2"/>';
  }
  if (kind === 'glyph') {
    return '<rect x="150" y="110" width="400" height="400" rx="112" fill="none" stroke="' + a + '" stroke-width="18"/>'
      + '<circle cx="350" cy="310" r="98" fill="none" stroke="' + a + '" stroke-width="18"/>'
      + '<circle cx="468" cy="192" r="26" fill="' + a + '"/>';
  }
  if (kind === 'frames') {
    return '<rect x="60" y="80" width="180" height="460" rx="28" fill="#1a1622" stroke="' + a + '" stroke-opacity=".5" stroke-width="6"/>'
      + '<rect x="260" y="80" width="180" height="460" rx="28" fill="#1a1622" stroke="' + a + '" stroke-opacity=".8" stroke-width="6"/>'
      + '<rect x="460" y="80" width="180" height="460" rx="28" fill="#1a1622" stroke="' + a + '" stroke-width="6"/>'
      + '<circle cx="350" cy="320" r="34" fill="' + a + '"/>'
      + '<rect x="280" y="420" width="140" height="14" rx="7" fill="' + INK + '" fill-opacity=".5"/>';
  }
  if (kind === 'globe') {
    return '<circle cx="350" cy="310" r="240" fill="none" stroke="' + a + '" stroke-width="16"/>'
      + '<ellipse cx="350" cy="310" rx="120" ry="240" fill="none" stroke="' + a + '" stroke-width="16"/>'
      + '<path d="M110 310H590M170 180Q350 240 530 180M170 440Q350 380 530 440" fill="none" stroke="' + a + '" stroke-width="16"/>';
  }
  return '<circle cx="350" cy="310" r="240" fill="none" stroke="' + a + '" stroke-width="16" stroke-opacity=".35"/>'
    + '<circle cx="350" cy="310" r="160" fill="none" stroke="' + a + '" stroke-width="16" stroke-opacity=".65"/>'
    + '<circle cx="350" cy="310" r="80" fill="none" stroke="' + a + '" stroke-width="16"/>'
    + '<circle cx="350" cy="310" r="26" fill="' + a + '"/>';
};

const COL = 580; /* the words stay in the left column, clear of the motif */
const card = (p) => {
  const longest = p.lines.reduce((n, l) => Math.max(n, String(l).length), 1);
  const fs = Math.max(38, Math.min(80, Math.floor(COL / (longest * 0.6)), Math.floor(176 / (p.lines.length * 1.04))));
  const step = Math.round(fs * 1.04);
  let y = 212 + fs;
  const head = p.lines.map((l) => { const t = text(l, 64, y, fs, INK, { maxW: COL }); y += step; return t; }).join('\n  ');
  let figure = '';
  if (p.figure) {
    const ffs = Math.max(36, Math.min(64, Math.floor(COL / (String(p.figure).length * 0.6))));
    figure = text(p.figure, 64, 456, ffs, p.accent, { maxW: COL }) + '\n  ';
  }
  const note = p.note ? text(p.note, 64, 506, 28, MUTED, { body: true, maxW: COL }) + '\n  ' : '';
  const url = 'youtubemedia.com/' + p.dir + '/' + p.slug;
  const s = 0.62;
  const art = '<g transform="translate(700 150) scale(' + s.toFixed(3) + ')">' + motif(p.motif, p.accent) + '</g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(p.lines.join(' ') + ' — Tube Media') + '">\n'
    + '<defs>\n'
    + '  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12121a"/><stop offset="1" stop-color="#07070b"/></linearGradient>\n'
    + '  <radialGradient id="glow" cx=".86" cy=".2" r=".62"><stop offset="0" stop-color="' + p.accent + '" stop-opacity=".26"/><stop offset="1" stop-color="' + p.accent + '" stop-opacity="0"/></radialGradient>\n'
    + '</defs>\n'
    + '<rect width="' + W + '" height="' + H + '" fill="url(#bg)"/>\n'
    + '<rect width="' + W + '" height="' + H + '" fill="url(#glow)"/>\n'
    + '<rect x="64" y="44" width="68" height="68" rx="18" fill="' + p.accent + '"/>\n'
    + '<text x="98" y="92" text-anchor="middle" font-family="' + FONT + '" font-size="34" font-weight="900" fill="#0d1008">TM</text>\n'
    + text('TUBEMEDIA', 152, 90, 34, INK, { spacing: 7, maxW: 300 }) + '\n'
    + '<path d="M64 140H1136" stroke="' + INK + '" stroke-opacity=".14" stroke-width="4"/>\n'
    + text(p.kicker, 64, 196, 28, p.accent, { spacing: 5, maxW: COL }) + '\n'
    + head + '\n'
    + figure + note
    + art + '\n'
    + '<path d="M64 540H1136" stroke="' + INK + '" stroke-opacity=".14" stroke-width="4"/>\n'
    + text(url, 64, 574, 22, INK2, { body: true }) + '\n'
    + text('Free · no sign-up · 2026 estimates, not financial advice', 64, 604, 18, MUTED, { body: true }) + '\n'
    + '</svg>\n';
};

await mkdir(OUT, { recursive: true });
for (const p of CARDS) {
  await writeFile(path.join(OUT, p.slug + '.svg'), card(p));
}
console.log('Drew ' + CARDS.length + ' share card(s) in images/og.');
