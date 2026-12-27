/* Draws a Pinterest pin (2:3, 1000×1500) for every money guide and question
   page as an SVG, from the same ranges the calculators give. Pinterest takes PNG
   or JPEG, not SVG, so .github/workflows/pins.yml rasterises each one with
   rsvg-convert into images/pins/<name>.png and commits both.

   Usage: node scripts/build-pins.mjs */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'images/pins');
const W = 1000, H = 1500;
const LIME = '#c8ff2e', PINK = '#ff2e88', CYAN = '#19e7ff', VIOLET = '#7b5cff', ORANGE = '#ff7a1a';
const INK = '#f6f3ec', INK2 = '#cfcdc4', MUTED = '#9c9cb0';
const FONT = 'Arial Black, Impact, Helvetica Neue, Arial, sans-serif';
const BODY = 'Helvetica Neue, Arial, sans-serif';

/* the pages that get a pin: the page, the accent colour, the words and a motif */
const PINS = [
  { slug: 'creator-money-guide', accent: LIME, kicker: 'START HERE', lines: ['THE COMPLETE', 'CREATOR MONEY', 'GUIDE'], note: 'every platform, in one place', motif: 'book' },
  { slug: 'youtube-earnings-by-subscribers', accent: LIME, kicker: 'YOUTUBE', lines: ['WHAT A CHANNEL', 'PAYS BY', 'SUBSCRIBERS'], figure: '1K → 1M', note: 'by subscribers', motif: 'steps' },
  { slug: 'youtube-rpm-by-niche', accent: CYAN, kicker: 'YOUTUBE RPM', lines: ['RPM BY', 'NICHE'], figure: '$1.20 – $12', note: 'per 1,000 views', motif: 'bars' },
  { slug: 'finance-youtuber-earnings', accent: LIME, kicker: 'FINANCE YOUTUBE', lines: ['WHAT FINANCE', 'CHANNELS', 'EARN'], figure: '$4 – $12', note: 'RPM per 1,000 views', motif: 'bars' },
  { slug: 'brand-deal-rates-by-niche', accent: PINK, kicker: 'BRAND DEALS', lines: ['RATES BY', 'NICHE'], figure: '1.6×', note: 'finance multiplier', motif: 'bars' },
  { slug: 'creator-tax-deductions', accent: CYAN, kicker: 'CREATOR TAX', lines: ['WHAT YOU CAN', 'WRITE OFF'], note: 'US · UK · CA · AU', motif: 'check' },
  { slug: 'how-much-youtube-shorts-pay', accent: LIME, kicker: 'YOUTUBE SHORTS', lines: ['WHAT SHORTS', 'PAY'], figure: '$30 – $100', note: 'for 1 million views', motif: 'phone' },
  { slug: 'tiktok-creator-rewards-eligibility', accent: CYAN, kicker: 'TIKTOK REWARDS', lines: ['CREATOR', 'REWARDS', 'ELIGIBILITY'], figure: '10,000', note: 'followers to qualify', motif: 'check' },
  { slug: 'tiktok-creator-rewards-payout', accent: CYAN, kicker: 'TIKTOK REWARDS', lines: ['WHAT IT', 'PAYS'], figure: '$0.30 – $0.80', note: 'per 1,000 qualified views', motif: 'coin' },
  { slug: 'views-to-make-1000-a-month', accent: LIME, kicker: 'CREATOR INCOME', lines: ['HOW MANY', 'VIEWS FOR', '$1,000'], note: 'a month', motif: 'target' },
  { slug: 'instagram-brand-deal-rates', accent: VIOLET, kicker: 'INSTAGRAM', lines: ['BRAND DEAL', 'RATES'], note: 'by follower tier', motif: 'glyph' },
  { slug: 'instagram-story-pricing', accent: PINK, kicker: 'INSTAGRAM STORIES', lines: ['STORY', 'PRICING'], note: 'by follower tier', motif: 'frames' },
  { slug: 'youtube-integration-pricing', accent: LIME, kicker: 'YOUTUBE', lines: ['INTEGRATION', 'PRICING'], figure: '$15 – $35', note: 'per 1,000 views', motif: 'bars' },
  { slug: 'youtube-earnings-by-country', accent: ORANGE, kicker: 'YOUTUBE', lines: ['EARNINGS BY', 'COUNTRY'], note: 'US · UK · NG · KE · IN · BR', motif: 'globe' },
  { slug: 'youtube-1-million-views-pay', accent: LIME, kicker: 'YOUTUBE', lines: ['WHAT 1 MILLION', 'VIEWS PAY'], figure: '$400 – $12,000', note: 'long-form · by niche', motif: 'coin' },
  { slug: 'is-tiktok-creator-rewards-worth-it', accent: CYAN, kicker: 'TIKTOK REWARDS', lines: ['IS IT', 'WORTH IT?'], note: 'qualified views · what it pays', motif: 'check' },
  { slug: 'tiktok-brand-deal-rates', accent: PINK, kicker: 'TIKTOK DEALS', lines: ['BRAND DEAL', 'RATES'], figure: '$3 – $10', note: 'per 1,000 views', motif: 'bars' },
  { slug: 'good-engagement-rate', accent: CYAN, kicker: 'ENGAGEMENT', lines: ['WHAT IS A', 'GOOD RATE?'], note: 'by platform and account size', motif: 'ring' },
  { slug: 'media-kit-examples', accent: VIOLET, kicker: 'MEDIA KIT', lines: ['MEDIA KIT', 'EXAMPLES'], note: 'audience · engagement · prices', motif: 'book' },
  { slug: 'rate-card-examples', accent: LIME, kicker: 'RATE CARD', lines: ['RATE CARD', 'EXAMPLES'], figure: '$20 – $50', note: 'per 1,000 views · dedicated', motif: 'bars' },
  { slug: 'invoice-examples', accent: PINK, kicker: 'INVOICES', lines: ['INVOICE', 'EXAMPLES'], note: 'tax · deposit · late fee', motif: 'check' },
  { slug: 'tax-set-aside-by-country', accent: ORANGE, kicker: 'CREATOR TAX', lines: ['TAX SET-ASIDE', 'BY COUNTRY'], figure: '16.6% – 23.1%', note: 'at 60,000 net · 4 countries', motif: 'globe' }
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* text drawn to an exact width, so a fallback font never runs off the pin */
const text = (t, x, y, fs, fill, extra) => {
  const w = Math.min(860, Math.round(String(t).length * fs * 0.6));
  return '<text x="' + x + '" y="' + y + '" font-family="' + (extra && extra.body ? BODY : FONT) + '" font-size="' + fs
    + '"' + (extra && extra.spacing ? ' letter-spacing="' + extra.spacing + '"' : '')
    + ' fill="' + fill + '" textLength="' + w + '" lengthAdjust="spacingAndGlyphs">' + esc(t) + '</text>';
};

/* each motif lives in a 700×620 box of its own: the pin scales and centres it */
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

const pin = (p) => {
  const longest = p.lines.reduce((n, l) => Math.max(n, String(l).length), 1);
  /* the longest line sets the size, and the block of lines fits above the
     figure, so nothing ever runs into the picture below */
  const fsW = Math.floor(840 / (longest * 0.68));
  const fsH = Math.floor(296 / (p.lines.length * 1.04));
  const fs = Math.max(44, Math.min(128, Math.min(fsW, fsH)));
  const step = Math.round(fs * 1.04);
  const top = 392;
  let y = top + fs;
  const head = p.lines.map((l) => { const t = text(l, 80, y, fs, INK); y += step; return t; }).join('\n  ');
  const afterHead = top + p.lines.length * step;
  let cursor = afterHead;
  let figure = '';
  if (p.figure) {
    const ffs = Math.max(44, Math.min(100, Math.floor(840 / (String(p.figure).length * 0.68))));
    cursor += 20 + ffs;
    figure = text(p.figure, 80, cursor, ffs, p.accent) + '\n  ';
  }
  let note = '';
  if (p.note) {
    cursor += (p.figure ? 66 : 60);
    note = text(p.note, 80, cursor, 46, MUTED, { body: true }) + '\n  ';
  }
  /* the picture sits below the words, scaled to whatever room is left */
  const artTop = Math.min(940, cursor + 44);
  const avail = 1296 - artTop;
  const s = Math.max(0.25, Math.min(1, avail / 620));
  const artX = Math.round((W - 700 * s) / 2);
  const art = '<g transform="translate(' + artX + ' ' + artTop + ') scale(' + s.toFixed(3) + ')">' + motif(p.motif, p.accent) + '</g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(p.lines.join(' ') + ' — Tube Media') + '">\n'
    + '<defs>\n'
    + '  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12121a"/><stop offset="1" stop-color="#07070b"/></linearGradient>\n'
    + '  <radialGradient id="glow" cx=".84" cy=".12" r=".7"><stop offset="0" stop-color="' + p.accent + '" stop-opacity=".26"/><stop offset="1" stop-color="' + p.accent + '" stop-opacity="0"/></radialGradient>\n'
    + '</defs>\n'
    + '<rect width="' + W + '" height="' + H + '" fill="url(#bg)"/>\n'
    + '<rect width="' + W + '" height="' + H + '" fill="url(#glow)"/>\n'
    + '<rect x="80" y="96" width="96" height="96" rx="24" fill="' + p.accent + '"/>\n'
    + '<text x="128" y="164" text-anchor="middle" font-family="' + FONT + '" font-size="46" font-weight="900" fill="#0d1008">TM</text>\n'
    + text('TUBEMEDIA', 200, 160, 44, INK, { spacing: 8 }) + '\n'
    + '<path d="M80 232H920" stroke="' + INK + '" stroke-opacity=".14" stroke-width="4"/>\n'
    + text(p.kicker, 80, 330, 34, p.accent, { spacing: 6 }) + '\n'
    + head + '\n'
    + figure + note
    + art + '\n'
    + '<path d="M80 1320H920" stroke="' + INK + '" stroke-opacity=".14" stroke-width="4"/>\n'
    + text('youtubemedia.com/guides/' + p.slug + '.html', 80, 1388, 21, INK2, { body: true }) + '\n'
    + text('Free · no sign-up · 2026 estimates, not financial advice', 80, 1440, 20, MUTED, { body: true }) + '\n'
    + '</svg>\n';
};

await mkdir(OUT, { recursive: true });
for (const p of PINS) {
  await writeFile(path.join(OUT, p.slug + '.svg'), pin(p));
}
console.log('Drew ' + PINS.length + ' pin(s) in images/pins.');
