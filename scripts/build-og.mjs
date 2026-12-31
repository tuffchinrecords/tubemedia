/* Tube Media — builds the 1200×630 share card (images/og/tube-media.png).
   No dependencies: a tiny RGB canvas, a 5×7 pixel font and the PNG format
   written with Node's own zlib. Run by .github/workflows/seo.yml, or by hand:
   node scripts/build-og.mjs */
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = 1200;
const H = 630;
let buf = Buffer.alloc(W * H * 3);

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const BG = hex('#0a0a0c');
const INK = hex('#f6f3ec');
const LIME = hex('#c8ff2e');
const PINK = hex('#ff2e88');
const BLACK = hex('#000000');
const PANEL = hex('#14141b');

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

const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

/* draws pixel-font text and returns the x where it ended */
const drawText = (text, x, y, scale, c, gap) => {
  let cx = x;
  const g = gap == null ? scale : gap;
  for (const ch of String(text).toUpperCase()) {
    const rows = GLYPHS[ch] || GLYPHS[' '];
    for (let r = 0; r < 7; r += 1) {
      for (let q = 0; q < 5; q += 1) {
        if (rows[r][q] === '1') fillRect(cx + q * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 5 * scale + g;
  }
  return cx;
};
const textW = (text, scale, gap) => {
  const g = gap == null ? scale : gap;
  return String(text).length * (5 * scale + g) - g;
};

/* a quiet panel behind the wordmark */
fillRound(64, 64, W - 128, H - 128, 28, PANEL);

/* the TM mark: pink behind, lime frame, black inner, lime letters */
fillRound(96, 199, 244, 244, 44, PINK);
fillRound(84, 187, 244, 244, 44, LIME);
fillRound(106, 209, 200, 200, 32, BLACK);
const tmScale = 15;
const tmW = textW('TM', tmScale, 14);
drawText('TM', 206 - tmW / 2, 309 - (7 * tmScale) / 2, tmScale, LIME, 14);

/* TUBEMEDIA: TUBE in paper white, MEDIA in pink */
const s1 = 12;
let tx = 372;
const ty = 222;
tx = drawText('TUBE', tx, ty, s1, INK);
tx = drawText('MEDIA', tx + 12, ty, s1, PINK);

/* the tagline and a rule under it */
fillRect(372, 336, 120, 8, LIME);
drawText('FREE CREATOR MONEY TOOLS', 372, 376, 5, LIME);
drawText('NO SIGN-UP - NOTHING STORED', 372, 438, 4, INK);

/* the site address, bottom right */
const url = 'YOUTUBEMEDIA.COM';
drawText(url, W - 64 - 28 - textW(url, 5), H - 64 - 28 - 7 * 5, 5, PINK);

/* ---- write the PNG (8-bit RGB) ---- */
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

const writeCard = async (file) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;   /* bit depth */
  ihdr[9] = 2;   /* colour type: truecolour RGB */
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y += 1) {
    raw[y * (W * 3 + 1)] = 0;
    buf.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  }

  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);

  await writeFile(file, png);
  console.log('[og] wrote ' + path.basename(file) + ' (' + png.length + ' bytes, ' + W + 'x' + H + ')');
};

const outDir = path.join(ROOT, 'images', 'og');
await mkdir(outDir, { recursive: true });
await writeCard(path.join(outDir, 'tube-media.png'));

/* ---- the weekly page's own card: "this week on Tube Media" ---- */
buf = Buffer.alloc(W * H * 3);
for (let i = 0; i < W * H; i += 1) {
  buf[i * 3] = BG[0];
  buf[i * 3 + 1] = BG[1];
  buf[i * 3 + 2] = BG[2];
}
fillRound(64, 64, W - 128, H - 128, 28, PANEL);
fillRound(64, 64, 18, H - 128, 9, LIME);
fillRound(132, 126, 150, 54, 27, PINK);
drawText('WEEKLY', 140, 139, 4, INK);
drawText('THIS WEEK ON', 132, 210, 7, LIME);
const big = 13;
let wx = 132;
wx = drawText('TUBE', wx, 296, big, INK);
drawText('MEDIA', wx + 16, 296, big, PINK);
fillRect(132, 412, 130, 8, PINK);
drawText('NEW STORIES - THE CHART - THE POLL', 132, 452, 4, INK);
const cta = 'YOUTUBEMEDIA.COM/THIS-WEEK';
drawText(cta, W - 64 - 28 - textW(cta, 4), H - 64 - 28 - 7 * 4, 4, LIME);
await writeCard(path.join(outDir, 'this-week.png'));
