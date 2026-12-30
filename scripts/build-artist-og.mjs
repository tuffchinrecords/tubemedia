/* Tube Media — a share card for every artist page (images/og/artist-<slug>.png)
   and for the chart pages. Drawn with the site's own 5×7 pixel font and the PNG
   format written with Node's zlib — no dependencies.

   A card is redrawn only when the name on it changes, so a weekly chart refresh
   does not rewrite 100 identical images: images/og/artists.json remembers what
   each file was last drawn with.

   Runs in the SEO workflow (seo.yml), or by hand: node scripts/build-artist-og.mjs */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = 1200;
const H = 630;

const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  "'": ['00100', '00100', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const BG = hex('#0a0a0c');
const INK = hex('#f6f3ec');
const LIME = hex('#c8ff2e');
const PINK = hex('#ff2e88');
const PANEL = hex('#14141b');
const MUTED = hex('#9a9aa8');

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (data) => {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
};

const textW = (text, scale, gap) => String(text).length * (5 * scale + (gap == null ? scale : gap)) - (gap == null ? scale : gap);

/* draws one card: kicker line, big title (wrapped to two lines if it must),
   sub line and the site address. Returns the PNG bytes. */
function drawCard({ kicker, title, sub, url }) {
  const buf = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i += 1) {
    buf[i * 3] = BG[0];
    buf[i * 3 + 1] = BG[1];
    buf[i * 3 + 2] = BG[2];
  }
  const setPx = (x, y, c) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const o = (y * W + x) * 3;
    buf[o] = c[0];
    buf[o + 1] = c[1];
    buf[o + 2] = c[2];
  };
  const fillRect = (x, y, w, h, c) => {
    for (let yy = Math.max(0, Math.round(y)); yy < Math.min(H, Math.round(y + h)); yy += 1) {
      for (let xx = Math.max(0, Math.round(x)); xx < Math.min(W, Math.round(x + w)); xx += 1) setPx(xx, yy, c);
    }
  };
  const fillRound = (x, y, w, h, r, c) => {
    for (let yy = Math.round(y); yy < Math.round(y + h); yy += 1) {
      for (let xx = Math.round(x); xx < Math.round(x + w); xx += 1) {
        let dx = 0, dy = 0;
        if (xx < x + r) dx = x + r - xx;
        else if (xx > x + w - r - 1) dx = xx - (x + w - r - 1);
        if (yy < y + r) dy = y + r - yy;
        else if (yy > y + h - r - 1) dy = yy - (y + h - r - 1);
        if (dx * dx + dy * dy <= r * r) setPx(xx, yy, c);
      }
    }
  };
  const drawText = (text, x, y, scale, c) => {
    let cx = x;
    for (const ch of String(text).toUpperCase()) {
      const rows = GLYPHS[ch] || GLYPHS[' '];
      for (let r = 0; r < 7; r += 1) {
        for (let q = 0; q < 5; q += 1) {
          if (rows[r][q] === '1') fillRect(cx + q * scale, y + r * scale, scale, scale, c);
        }
      }
      cx += 6 * scale;
    }
    return cx;
  };

  fillRound(56, 56, W - 112, H - 112, 28, PANEL);

  /* kicker, top left, with a lime bar above it */
  const pad = 104;
  const inner = W - pad * 2;
  fillRect(pad, 116, 96, 8, LIME);
  let ky = 150;
  if (kicker) {
    const kScale = Math.max(3, Math.min(5, Math.floor(inner / (6 * String(kicker).length))));
    drawText(kicker, pad, ky, kScale, LIME);
    ky += 7 * kScale + 44;
  }

  /* the title: one line if it fits, otherwise two lines, shrinking as needed */
  const words = String(title || 'Tube Media').toUpperCase().split(/\s+/).filter(Boolean);
  let lines = [words.join(' ')];
  let scale = 6;
  for (let s = 18; s >= 6; s -= 1) {
    const full = words.join(' ');
    if (textW(full, s) <= inner) { scale = s; lines = [full]; break; }
    /* split near the middle on a word boundary */
    let best = -1;
    for (let i = 1; i < words.length; i += 1) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      if (textW(a, s) <= inner && textW(b, s) <= inner) {
        if (best < 0 || Math.abs(a.length - b.length) < Math.abs(words.slice(0, best).join(' ').length - words.slice(best).join(' ').length)) best = i;
      }
    }
    if (best > 0) {
      scale = s;
      lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')].concat(
        textW(words.slice(best).join(' '), s) <= inner ? [] : []
      );
      break;
    }
    if (words.length === 1) { scale = s; lines = [full]; break; }
  }
  /* a single very long word: cut it to what fits */
  if (lines.length === 1 && textW(lines[0], scale) > inner) {
    const maxChars = Math.max(4, Math.floor(inner / (6 * scale)));
    lines = [lines[0].slice(0, maxChars)];
  }
  let ty = ky + 20;
  for (const line of lines) {
    drawText(line, pad, ty, scale, INK);
    ty += 7 * scale + 26;
  }

  /* sub line and the address */
  if (sub) {
    const subScale = Math.max(3, Math.min(5, Math.floor(inner / (6 * String(sub).length))));
    drawText(sub, pad, H - 196, subScale, MUTED);
  }
  const uScale = 5;
  const uText = String(url || 'YOUTUBEMEDIA.COM');
  drawText(uText, W - pad - textW(uText, uScale), H - 140, uScale, PINK);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y += 1) {
    raw[y * (W * 3 + 1)] = 0;
    buf.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const outDir = path.join(ROOT, 'images', 'og');
await mkdir(outDir, { recursive: true });

/* what each card was last drawn with, so unchanged names cost nothing */
const manifestPath = path.join(outDir, 'artists.json');
let manifest = {};
try { manifest = JSON.parse(await readFile(manifestPath, 'utf8')) || {}; } catch (err) { manifest = {}; }

let drawn = 0;
let kept = 0;

const chart = JSON.parse(await readFile(path.join(ROOT, 'dancehall', 'artists.json'), 'utf8'));
const rows = chart.rows || [];
const nextManifest = {};

for (const r of rows) {
  const name = String(r[2] || '').trim();
  if (!name) continue;
  const slug = r[7] || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const file = 'artist-' + slug + '.png';
  nextManifest[slug] = name;
  if (manifest[slug] === name) {
    try { await readFile(path.join(outDir, file)); kept += 1; continue; } catch (err) { /* draw it again */ }
  }
  const png = drawCard({
    kicker: 'ARTIST 100',
    title: name,
    sub: 'DANCEHALL & REGGAE CHART',
    url: 'YOUTUBEMEDIA.COM/DANCEHALL/ARTISTS'
  });
  await writeFile(path.join(outDir, file), png);
  drawn += 1;
}

/* the chart pages' own cards: fixed text, written only when missing */
const FIXED = [
  ['artist-100.png', { kicker: 'DANCEHALL & REGGAE', title: 'ARTIST 100', sub: 'THE WEEKLY CHART, ARTIST BY ARTIST', url: 'YOUTUBEMEDIA.COM/DANCEHALL/ARTIST-100.HTML' }],
  ['spotify-top-100.png', { kicker: 'SPOTIFY', title: 'DANCEHALL ON SPOTIFY', sub: 'TOP 100 BY MONTHLY LISTENERS', url: 'YOUTUBEMEDIA.COM/DANCEHALL' }],
  ['itunes-top-100.png', { kicker: 'ITUNES & APPLE MUSIC', title: 'DANCEHALL ON ITUNES', sub: 'TOP 100 BY CHART POINTS', url: 'YOUTUBEMEDIA.COM/DANCEHALL' }]
];
for (const [file, opts] of FIXED) {
  try { await readFile(path.join(outDir, file)); kept += 1; continue; } catch (err) { /* write it */ }
  await writeFile(path.join(outDir, file), drawCard(opts));
  drawn += 1;
}

await writeFile(manifestPath, JSON.stringify(nextManifest, null, 1) + '\n', 'utf8');

/* the week's fans' favourite, from the reader poll: a card per winning week,
   kept once drawn (the week's name is in the file, so it never goes stale) */
try {
  const w = JSON.parse(await readFile(path.join(ROOT, 'dancehall', 'vote-winner.json'), 'utf8'));
  if (w && w.slug && w.week && Number(w.n) > 0) {
    const file = 'fans-favourite-' + String(w.week).replace(/[^0-9-]/g, '') + '-' + String(w.slug).replace(/[^a-z0-9-]/gi, '').toLowerCase() + '.png';
    try {
      await readFile(path.join(outDir, file));
      kept += 1;
    } catch (err) {
      const png = drawCard({
        kicker: 'FANS FAVOURITE',
        title: String(w.name || w.slug),
        sub: 'VOTED BY TUBE MEDIA READERS - WEEK OF ' + String(w.week).toUpperCase(),
        url: 'YOUTUBEMEDIA.COM/DANCEHALL/ARTISTS'
      });
      await writeFile(path.join(outDir, file), png);
      drawn += 1;
    }
  }
} catch (err) { /* no poll result yet */ }

console.log('[artist-og] drew ' + drawn + ' card(s), kept ' + kept + ' (' + rows.length + ' artists)');
