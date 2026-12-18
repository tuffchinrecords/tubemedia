/* Motion backdrop for the home page hero: the Moon rising over the Earth's limb,
   slowly libration-turning, with the Earth below — oceans, land, drifting cloud
   tops, city lights on the night side, a blue atmosphere and a sun glint on open
   water. Everything is painted from procedural textures in a 2D canvas: no
   images to download and nothing sent anywhere. Decorative only — an
   illustration, not a simulation. Paused off-screen and when the tab is hidden,
   capped at 30 frames a second, still when the reader prefers reduced motion. */
(() => {
  const canvas = document.getElementById('space-bg');
  if (!canvas || !canvas.getContext) return;
  const hero = canvas.closest ? canvas.closest('.hero') : canvas.parentElement;
  if (!hero) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const lowPower = !!((navigator.deviceMemory && navigator.deviceMemory <= 2)
    || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 3));

  /* ---- noise ---- */
  const hash2 = (x, y, s) => {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise2 = (x, y, s) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s);
    const c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y, octaves, seed) => {
    let amp = 0.5, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i += 1) {
      sum += amp * noise2(x, y, seed + i * 101);
      norm += amp;
      x = x * 2.02 + 11.3; y = y * 2.02 - 7.1; amp *= 0.5;
    }
    return sum / norm;
  };
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  let seed = 0x9e3779b9;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  /* the Sun's direction (x right, y down, z towards the reader): upper left, in front */
  const SUN = (() => {
    const x = -0.52, y = -0.40, z = 0.75, l = Math.hypot(x, y, z);
    return { x: x / l, y: y / l, z: z / l };
  })();
  /* the half vector for the sun glint on water */
  const HALF = (() => {
    const x = SUN.x, y = SUN.y, z = SUN.z + 1, l = Math.hypot(x, y, z);
    return { x: x / l, y: y / l, z: z / l };
  })();

  /* ---- the Moon: albedo and a map-space bump normal, 2:1 around the sphere ---- */
  const MW = lowPower ? 448 : 640, MH = MW >> 1;
  const mAlb = new Uint8ClampedArray(MW * MH * 3);
  const mNrm = new Int8Array(MW * MH * 3);

  const buildMoon = () => {
    const n = MW * MH;
    const ht = new Float32Array(n);
    const mare = new Float32Array(n);
    const tone = new Float32Array(n);
    const eje = new Float32Array(n);
    const pxPerRad = MW / (Math.PI * 2);
    const craters = [];
    const count = lowPower ? 250 : 420;
    for (let i = 0; i < count; i += 1) {
      const lat = Math.asin(rnd() * 2 - 1);
      const lon = (rnd() * 2 - 1) * Math.PI;
      const big = i < 5, mid = i < 42;
      const rad = big ? 0.17 + rnd() * 0.12 : mid ? 0.045 + rnd() * 0.055 : 0.008 + rnd() * 0.022;
      craters.push({ lon: lon, lat: lat, rad: rad, depth: big ? 0.55 + rnd() * 0.3 : 0.35 + rnd() * 0.5 });
    }
    for (let v = 0; v < MH; v += 1) {
      const lat = (0.5 - (v + 0.5) / MH) * Math.PI;
      for (let u = 0; u < MW; u += 1) {
        const lon = ((u + 0.5) / MW - 0.5) * Math.PI * 2;
        const i = v * MW + u;
        /* the dark maria: broad low basalt plains, mostly at mid latitudes */
        const m = fbm(lon * 1.55 + 4.2, lat * 1.55 + 9.7, 4, 31) + 0.07 * Math.cos(lat * 2.2);
        mare[i] = smooth(0.545, 0.63, m);
        tone[i] = fbm(lon * 14 + 2, lat * 14 + 5, 4, 57);
        /* rolling highland relief, with the maria pressed lower */
        ht[i] = (fbm(lon * 5.2 + 1.3, lat * 5.2 + 6.4, 5, 13) - 0.5) * 0.5 - mare[i] * 0.3;
      }
    }
    /* craters: bowls with raised rims and pale ejecta around the bigger ones */
    for (let c = 0; c < craters.length; c += 1) {
      const cr = craters[c];
      const cu = ((cr.lon / (Math.PI * 2)) + 0.5) * MW;
      const cv = (0.5 - cr.lat / Math.PI) * MH;
      const rp = Math.max(1.2, cr.rad * pxPerRad);
      const reach = rp * 1.9;
      const u0 = Math.floor(cu - reach), u1 = Math.ceil(cu + reach);
      const v0 = Math.max(0, Math.floor(cv - reach)), v1 = Math.min(MH - 1, Math.ceil(cv + reach));
      for (let v = v0; v <= v1; v += 1) {
        const dy = v - cv;
        for (let u = u0; u <= u1; u += 1) {
          const dx = u - cu;
          const t = Math.sqrt(dx * dx + dy * dy) / rp;
          if (t > 1.9) continue;
          const uu = ((u % MW) + MW) % MW;
          const i = v * MW + uu;
          if (t < 1) {
            const bowl = 1 - t * t;
            ht[i] -= cr.depth * 0.45 * bowl * bowl;
          }
          const rim = (t - 1.02) / 0.15;
          ht[i] += cr.depth * 0.22 * Math.exp(-rim * rim);
          if (cr.rad > 0.04 && t > 1 && t < 1.9) {
            eje[i] += 0.05 * (1 - (t - 1) / 0.9) * (0.4 + 0.6 * noise2(u * 0.35, v * 0.35, 3));
          }
        }
      }
    }
    for (let v = 0; v < MH; v += 1) {
      for (let u = 0; u < MW; u += 1) {
        const i = v * MW + u;
        /* pale grey highland regolith against darker basalt maria */
        const hi = 0.7 + (tone[i] - 0.5) * 0.2;
        const ma = 0.32 + (tone[i] - 0.5) * 0.1;
        let a = ma + (hi - ma) * (1 - mare[i]) + eje[i];
        a = clamp01(a);
        const k = i * 3;
        mAlb[k] = a * 255 * 1.03;
        mAlb[k + 1] = a * 255 * 0.99;
        mAlb[k + 2] = a * 255 * 0.92;
      }
    }
    /* map-space bump norms: the height slope turned into the sphere's frame */
    const K = 9;
    for (let v = 0; v < MH; v += 1) {
      const lat = (0.5 - (v + 0.5) / MH) * Math.PI;
      const sl = Math.sin(lat), cl = Math.cos(lat);
      const vm = v > 0 ? v - 1 : 0, vp = v < MH - 1 ? v + 1 : MH - 1;
      for (let u = 0; u < MW; u += 1) {
        const lon = ((u + 0.5) / MW - 0.5) * Math.PI * 2;
        const slo = Math.sin(lon), clo = Math.cos(lon);
        const i = v * MW + u;
        const dx = (ht[v * MW + ((u + 1) % MW)] - ht[v * MW + ((u + MW - 1) % MW)]) * 0.5 * K;
        const dy = (ht[vp * MW + u] - ht[vm * MW + u]) * 0.5 * K;
        /* map frame: M = (cl*slo, -sl, cl*clo), E = (clo, 0, -slo), U = (-sl*slo, -cl, -sl*clo) */
        const nx = -clo * dx - sl * slo * dy + cl * slo;
        const ny = -cl * dy - sl;
        const nz = slo * dx - sl * clo * dy + cl * clo;
        const len = Math.hypot(nx, ny, nz) || 1;
        const k = i * 3;
        mNrm[k] = Math.round(nx / len * 127);
        mNrm[k + 1] = Math.round(ny / len * 127);
        mNrm[k + 2] = Math.round(nz / len * 127);
      }
    }
  };

  /* ---- the Earth: albedo, ocean mask, bumps, clouds and city lights ---- */
  const EW = lowPower ? 448 : 576, EH = EW >> 1;
  const eAlb = new Uint8ClampedArray(EW * EH * 3);
  const eNrm = new Int8Array(EW * EH * 3);
  const eOcean = new Uint8Array(EW * EH);
  const eCloud = new Uint8Array(EW * EH);
  const eLight = new Uint8Array(EW * EH);

  const buildEarth = () => {
    const n = EW * EH;
    const ht = new Float32Array(n);
    for (let v = 0; v < EH; v += 1) {
      const lat = (0.5 - (v + 0.5) / EH) * Math.PI;
      const al = Math.abs(lat);
      for (let u = 0; u < EW; u += 1) {
        const lon = ((u + 0.5) / EW - 0.5) * Math.PI * 2;
        const i = v * EW + u;
        /* continents: a warped low-frequency field, with islands at the coast */
        const wx = fbm(lon * 1.25 + 5, lat * 1.25 + 2, 3, 21) - 0.5;
        const wy = fbm(lon * 1.25 - 3, lat * 1.25 + 8, 3, 22) - 0.5;
        const e = fbm(lon * 1.6 + wx * 1.5 + 3, lat * 1.6 + wy * 1.5 + 7, 6, 9);
        const land = e > 0.515;
        const mountain = smooth(0.545, 0.68, e);
        const detail = fbm(lon * 22 + 4, lat * 22 + 1, 4, 63);
        let r, g, b;
        if (land) {
          /* forest and grass at the low ground, sand in the dry belts, rock high up */
          const green = smooth(0.515, 0.6, e);
          r = 38 + green * 34 + (detail - 0.5) * 16;
          g = 74 + green * 26 + (detail - 0.5) * 16;
          b = 32 + green * 16 + (detail - 0.5) * 8;
          const dry = Math.exp(-Math.pow((al - 0.42) / 0.15, 2)) * smooth(0.5, 0.62, fbm(lon * 3 + 8, lat * 3 + 2, 4, 77));
          r += (182 - r) * dry * 0.82; g += (152 - g) * dry * 0.82; b += (104 - b) * dry * 0.82;
          r += (128 - r) * mountain * 0.7; g += (116 - g) * mountain * 0.7; b += (98 - b) * mountain * 0.7;
          const snow = smooth(0.6, 0.78, al) + smooth(0.7, 0.8, e) * 0.8;
          const sn = clamp01(snow * (0.7 + 0.6 * detail));
          r += (238 - r) * sn; g += (242 - g) * sn; b += (248 - b) * sn;
          ht[i] = 0.06 + mountain * 0.4 + (detail - 0.5) * 0.08;
        } else {
          /* open water: deep blue away from the coast, turquoise shallows at it */
          const shallow = smooth(0.32, 0.515, e);
          const w = fbm(lon * 18 + 2, lat * 18 + 9, 3, 41);
          r = 4 + shallow * 12 + (w - 0.5) * 6;
          g = 24 + shallow * 34 + (w - 0.5) * 8;
          b = 58 + shallow * 34 + (w - 0.5) * 10;
          const ice = smooth(1.18, 1.3, al);
          r += (226 - r) * ice; g += (236 - g) * ice; b += (244 - b) * ice;
          ht[i] = -0.05 - shallow * 0.1;
        }
        const k = i * 3;
        eAlb[k] = clamp01(r / 255) * 255;
        eAlb[k + 1] = clamp01(g / 255) * 255;
        eAlb[k + 2] = clamp01(b / 255) * 255;
        eOcean[i] = land ? 0 : 255;
        /* cloud bands: long east-west streaks, broken up by smaller wisps */
        const wc = fbm(lon * 1.9 + wx * 2.2 + 9, lat * 3.7 + wy * 2.2 + 4, 5, 131);
        const wisp = fbm(lon * 6.5 + wy * 3 + 1, lat * 13 + 3, 4, 173);
        const cov = smooth(0.53, 0.69, wc * 0.78 + wisp * 0.22);
        eCloud[i] = cov * 235;
        /* city lights: clusters on the low land near the coast, scaled by how high the land is */
        if (land && e < 0.62) {
          const cl = fbm(lon * 46 + 3, lat * 46 + 7, 3, 91);
          const town = smooth(0.62, 0.72, cl) * (1 - smooth(0.56, 0.62, e) * 0.8);
          eLight[i] = Math.min(255, town * 255 * (0.55 + 0.45 * detail));
        }
      }
    }
    const K = 8;
    for (let v = 0; v < EH; v += 1) {
      const lat = (0.5 - (v + 0.5) / EH) * Math.PI;
      const sl = Math.sin(lat), cl = Math.cos(lat);
      const vm = v > 0 ? v - 1 : 0, vp = v < EH - 1 ? v + 1 : EH - 1;
      for (let u = 0; u < EW; u += 1) {
        const lon = ((u + 0.5) / EW - 0.5) * Math.PI * 2;
        const slo = Math.sin(lon), clo = Math.cos(lon);
        const i = v * EW + u;
        const dx = (ht[v * EW + ((u + 1) % EW)] - ht[v * EW + ((u + EW - 1) % EW)]) * 0.5 * K;
        const dy = (ht[vp * EW + u] - ht[vm * EW + u]) * 0.5 * K;
        const nx = -clo * dx - sl * slo * dy + cl * slo;
        const ny = -cl * dy - sl;
        const nz = slo * dx - sl * clo * dy + cl * clo;
        const len = Math.hypot(nx, ny, nz) || 1;
        const k = i * 3;
        eNrm[k] = Math.round(nx / len * 127);
        eNrm[k + 1] = Math.round(ny / len * 127);
        eNrm[k + 2] = Math.round(nz / len * 127);
      }
    }
  };

  /* ---- the still backdrop: stars, the Earth's limb and its atmosphere ---- */
  let stars = null;
  let earth = null;
  let clouds = null;
  let W = 0, H = 0, dpr = 1, horizon = 0, mr = 0;
  const ORBIT_MS = 170000;
  const CLOUD_MS = 260000;
  const starList = [];
  const twinkles = [];

  const buildStars = (d) => {
    const c = document.createElement('canvas');
    c.width = Math.round(W * d);
    c.height = Math.round(H * d);
    const g = c.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#01020a');
    sky.addColorStop(0.55, '#040a17');
    sky.addColorStop(1, '#081726');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    /* a faint Milky Way band across the top */
    g.save();
    g.translate(W * 0.52, H * 0.2);
    g.rotate(-0.52);
    for (let k = 0; k < 3; k += 1) {
      const rx = W * (0.85 + k * 0.2), ry = H * (0.06 + k * 0.03);
      const gd = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      gd.addColorStop(0, 'rgba(70,96,150,.13)');
      gd.addColorStop(0.55, 'rgba(52,74,120,.06)');
      gd.addColorStop(1, 'rgba(40,60,100,0)');
      g.fillStyle = gd;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, 6.2832);
      g.fill();
    }
    g.restore();
    /* stars: many faint, a few bright, a touch of colour */
    const n = Math.round(Math.min(460, Math.max(120, W * H / 1900)));
    starList.length = 0;
    for (let i = 0; i < n; i += 1) {
      const x = rnd() * W, y = rnd() * H * (horizon / H) + rnd() * H * 0.08;
      const t = rnd();
      const b = 0.22 + Math.pow(t, 3.2) * 0.78;
      const r = 0.35 + Math.pow(t, 5) * 0.95;
      const warm = rnd();
      const col = warm > 0.82 ? [255, 226, 196] : warm > 0.55 ? [206, 222, 255] : [236, 240, 250];
      g.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (b * 0.92).toFixed(3) + ')';
      g.beginPath();
      g.arc(x, y, r, 0, 6.2832);
      g.fill();
      if (i < (lowPower ? 8 : 20)) twinkles.push({ x: x, y: y, r: r + 0.2, ph: rnd() * 6.28, sp: 0.45 + rnd() * 1.1 });
    }
    return c;
  };

  const renderEarth = (d) => {
    const c = document.createElement('canvas');
    c.width = Math.round(W * d);
    c.height = Math.round(H * d);
    const g = c.getContext('2d');
    const img = g.createImageData(c.width, c.height);
    const data = img.data;
    const R = Math.max(W * 1.34, H * 0.94);
    const ecx = W / 2, ecy = horizon + R;
    const haloW = Math.max(22, R * 0.05);
    for (let py = 0; py < c.height; py += 1) {
      const y = (py + 0.5) / d;
      for (let px = 0; px < c.width; px += 1) {
        const x = (px + 0.5) / d;
        const dx = (x - ecx) / R, dy = (y - ecy) / R;
        const d2 = dx * dx + dy * dy;
        const o = (py * c.width + px) * 4;
        if (d2 > 1) {
          /* the air above the limb: a soft blue haze, warmer where the Sun lies low */
          const dist = Math.sqrt(d2);
          const hgt = (dist - 1) * R;
          if (hgt > haloW * 3.2) continue;
          const nx = dx / dist, ny = dy / dist;
          const sunSide = Math.max(0, nx * SUN.x + ny * SUN.y);
          const a = Math.exp(-hgt / (haloW * 0.48)) * (0.1 + 0.42 * sunSide);
          if (a < 0.004) continue;
          const warm = Math.exp(-Math.pow((sunSide - 0.12) / 0.2, 2)) * 0.5;
          data[o] = 96 + 150 * warm;
          data[o + 1] = 148 - 40 * warm;
          data[o + 2] = 232 - 120 * warm;
          data[o + 3] = a * 255;
          continue;
        }
        /* inside the Earth */
        let nx = dx, ny = dy, nz = 0;
        if (d2 >= 1) { const k = 1 / Math.sqrt(d2); nx = dx * k; ny = dy * k; }
        else nz = Math.sqrt(1 - d2);
        /* sample the Earth maps at this point */
        const lon = Math.atan2(nx, nz), lat = Math.asin(ny < -1 ? -1 : ny > 1 ? 1 : ny);
        const u = (lon / (Math.PI * 2) + 0.5) * EW;
        const v = (0.5 - lat / Math.PI) * EH;
        const u0 = Math.floor(u), v0 = Math.floor(v);
        const fu = u - u0, fv = v - v0;
        const ua = ((u0 % EW) + EW) % EW, ub = (ua + 1) % EW;
        const va = v0 < 0 ? 0 : v0 >= EH ? EH - 1 : v0;
        const vb = va < EH - 1 ? va + 1 : va;
        const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
        const i00 = (va * EW + ua) * 3, i10 = (va * EW + ub) * 3, i01 = (vb * EW + ua) * 3, i11 = (vb * EW + ub) * 3;
        let ar = (eAlb[i00] * w00 + eAlb[i10] * w10 + eAlb[i01] * w01 + eAlb[i11] * w11) / 255;
        let ag = (eAlb[i00 + 1] * w00 + eAlb[i10 + 1] * w10 + eAlb[i01 + 1] * w01 + eAlb[i11 + 1] * w11) / 255;
        let ab = (eAlb[i00 + 2] * w00 + eAlb[i10 + 2] * w10 + eAlb[i01 + 2] * w01 + eAlb[i11 + 2] * w11) / 255;
        const j00 = va * EW + ua, j10 = va * EW + ub, j01 = vb * EW + ua, j11 = vb * EW + ub;
        const ocean = (eOcean[j00] * w00 + eOcean[j10] * w10 + eOcean[j01] * w01 + eOcean[j11] * w11) / 255;
        const light = (eLight[j00] * w00 + eLight[j10] * w10 + eLight[j01] * w01 + eLight[j11] * w11) / 255;
        /* cloud tops drift in from the west: sample the cloud map with a moving offset */
        const cu = u + cOffset;
        const cu0 = Math.floor(cu), cfu = cu - cu0;
        const ca = ((cu0 % EW) + EW) % EW, cb = (ca + 1) % EW;
        const c00 = (va * EW + ca), c10 = (va * EW + cb), c01 = (vb * EW + ca), c11 = (vb * EW + cb);
        const cloud = (eCloud[c00] * (1 - cfu) * (1 - fv) + eCloud[c10] * cfu * (1 - fv) +
          eCloud[c01] * (1 - cfu) * fv + eCloud[c11] * cfu * fv) / 255;
        /* the bump normal, undoing nothing: the Earth's own turning is too slow to see */
        const k00 = j00 * 3, k10 = j10 * 3, k01 = j01 * 3, k11 = j11 * 3;
        let bx = (eNrm[k00] * w00 + eNrm[k10] * w10 + eNrm[k01] * w01 + eNrm[k11] * w11) / 127;
        let by = (eNrm[k00 + 1] * w00 + eNrm[k10 + 1] * w10 + eNrm[k01 + 1] * w01 + eNrm[k11 + 1] * w11) / 127;
        let bz = (eNrm[k00 + 2] * w00 + eNrm[k10 + 2] * w10 + eNrm[k01 + 2] * w01 + eNrm[k11 + 2] * w11) / 127;
        let nl = Math.hypot(bx, by, bz) || 1;
        bx /= nl; by /= nl; bz /= nl;
        /* sunlight on the sphere, with clouds the brighter tops */
        const mu0 = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z);
        const day = Math.pow(mu0, 0.86);
        const cr = ar + (0.9 - ar) * cloud, cg = ag + (0.92 - ag) * cloud, cb2 = ab + (0.95 - ab) * cloud;
        let r = cr * day * 1.16, gg = cg * day * 1.16, b = cb2 * day * 1.16;
        /* the air on the lit limb: blue scattering, warm where the Sun is low */
        const rim = Math.pow(1 - nz, 2.4);
        const sc = (0.04 + rim * 0.9) * Math.min(1, mu0 * 2.2);
        r += 0.3 * sc; gg += 0.5 * sc; b += 1.0 * sc;
        const warm = Math.exp(-Math.pow((mu0 - 0.07) / 0.13, 2)) * rim;
        r += 0.62 * warm; gg += 0.24 * warm; b += 0.06 * warm;
        /* the Sun's glint on open water */
        const ndh = Math.max(0, nx * HALF.x + ny * HALF.y + nz * HALF.z);
        const glint = ocean * Math.pow(ndh, 70) * 1.5;
        r += glint; gg += glint * 0.94; b += glint * 0.82;
        /* city lights on the night side, dimmed under cloud */
        const night = 1 - smooth(0, 0.16, mu0);
        const city = light * (1 - cloud * 0.8) * night * 0.95;
        r += city; gg += city * 0.72; b += city * 0.36;
        r += 0.003; gg += 0.005; b += 0.01;
        /* a soft shoulder keeps the bright cloud from clipping */
        r = r / (1 + r * 0.12); gg = gg / (1 + gg * 0.12); b = b / (1 + b * 0.12);
        data[o] = clamp01(r) * 255;
        data[o + 1] = clamp01(gg) * 255;
        data[o + 2] = clamp01(b) * 255;
        data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  };

  /* the clouds redrawn at a low rate, drifting slowly across the Earth */
  let cOffset = 0;
  const renderClouds = (d) => {
    const w = Math.round(W * 0.5), h = Math.round((H - horizon) * 0.55) + 8;
    if (!clouds || clouds.width !== Math.max(8, w) || clouds.height !== Math.max(8, h)) {
      clouds = document.createElement('canvas');
      clouds.width = Math.max(8, w);
      clouds.height = Math.max(8, h);
    }
    const g = clouds.getContext('2d');
    const img = g.createImageData(clouds.width, clouds.height);
    const data = img.data;
    const R = Math.max(W * 1.34, H * 0.94);
    const ecx = W / 2, ecy = horizon + R;
    const sx = W / clouds.width, sy = (H - horizon + 10) / clouds.height;
    for (let py = 0; py < clouds.height; py += 1) {
      const y = horizon - 6 + (py + 0.5) * sy;
      for (let px = 0; px < clouds.width; px += 1) {
        const x = (px + 0.5) * sx;
        const dx = (x - ecx) / R, dy = (y - ecy) / R;
        const d2 = dx * dx + dy * dy;
        const o = (py * clouds.width + px) * 4;
        if (d2 >= 1) continue;
        let nx = dx, ny = dy, nz = Math.sqrt(1 - d2);
        const lon = Math.atan2(nx, nz), lat = Math.asin(ny < -1 ? -1 : ny > 1 ? 1 : ny);
        const u = (lon / (Math.PI * 2) + 0.5) * EW + cOffset;
        const v = (0.5 - lat / Math.PI) * EH;
        const u0 = Math.floor(u), v0 = Math.floor(v);
        const fu = u - u0, fv = v - v0;
        const ua = ((u0 % EW) + EW) % EW, ub = (ua + 1) % EW;
        const va = v0 < 0 ? 0 : v0 >= EH ? EH - 1 : v0;
        const vb = va < EH - 1 ? va + 1 : va;
        const cloud = (eCloud[va * EW + ua] * (1 - fu) * (1 - fv) + eCloud[va * EW + ub] * fu * (1 - fv) +
          eCloud[vb * EW + ua] * (1 - fu) * fv + eCloud[vb * EW + ub] * fu * fv) / 255;
        if (cloud < 0.02) continue;
        const mu0 = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z);
        const day = Math.pow(mu0, 0.9);
        const light = cloud * (0.06 + day * 1.1);
        /* warm at the terminator, cool in daylight */
        const warm = Math.exp(-Math.pow((mu0 - 0.06) / 0.1, 2));
        data[o] = 226 + 24 * warm;
        data[o + 1] = 236 - 44 * warm;
        data[o + 2] = 254 - 124 * warm;
        data[o + 3] = Math.min(1, light) * 255;
      }
    }
    g.putImageData(img, 0, 0);
  };

  /* ---- the Moon's frame: a full sphere, lit by the same Sun, libration-turning ---- */
  let moonCan = null, moonCtx = null, moonImg = null, moonBox = 0, moonScale = 1;
  const renderMoon = (cx, cy, spin, tilt) => {
    const ms = Math.min(dpr, lowPower ? 1 : 1.6);
    const R = Math.max(4, mr * ms);
    const box = Math.round(R * 2 + 4);
    if (!moonCan || moonBox !== box) {
      moonCan = document.createElement('canvas');
      moonCan.width = box; moonCan.height = box;
      moonCtx = moonCan.getContext('2d');
      moonImg = moonCtx.createImageData(box, box);
      moonBox = box;
    }
    moonScale = ms;
    const data = moonImg.data;
    const c0 = box / 2;
    const cs = Math.cos(spin), ss = Math.sin(spin);
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const earthX = 0, earthY = 0.72, earthZ = 0.69;
    for (let py = 0; py < box; py += 1) {
      const y0 = (py + 0.5 - c0) / R;
      for (let px = 0; px < box; px += 1) {
        const x0 = (px + 0.5 - c0) / R;
        const r2 = x0 * x0 + y0 * y0;
        const o = (py * box + px) * 4;
        if (r2 > 1.012) { data[o + 3] = 0; continue; }
        let nx = x0, ny = y0, nz = 0;
        if (r2 >= 1) { const k = 1 / Math.sqrt(r2); nx = x0 * k; ny = y0 * k; }
        else nz = Math.sqrt(1 - r2);
        /* the map frame is the sphere turned by its libration */
        const x1 = nx * cs + nz * ss, z1 = -nx * ss + nz * cs;
        const y2 = ny * ct - z1 * st, z2 = ny * st + z1 * ct;
        const lon = Math.atan2(x1, z1), lat = Math.asin(y2 < -1 ? -1 : y2 > 1 ? 1 : y2);
        const u = (lon / (Math.PI * 2) + 0.5) * MW;
        const v = (0.5 - lat / Math.PI) * MH;
        const u0 = Math.floor(u), v0 = Math.floor(v);
        const fu = u - u0, fv = v - v0;
        const ua = ((u0 % MW) + MW) % MW, ub = (ua + 1) % MW;
        const va = v0 < 0 ? 0 : v0 >= MH ? MH - 1 : v0;
        const vb = va < MH - 1 ? va + 1 : va;
        const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
        const a00 = (va * MW + ua) * 3, a10 = (va * MW + ub) * 3, a01 = (vb * MW + ua) * 3, a11 = (vb * MW + ub) * 3;
        const ar = (mAlb[a00] * w00 + mAlb[a10] * w10 + mAlb[a01] * w01 + mAlb[a11] * w11) / 255;
        const ag = (mAlb[a00 + 1] * w00 + mAlb[a10 + 1] * w10 + mAlb[a01 + 1] * w01 + mAlb[a11 + 1] * w11) / 255;
        const ab = (mAlb[a00 + 2] * w00 + mAlb[a10 + 2] * w10 + mAlb[a01 + 2] * w01 + mAlb[a11 + 2] * w11) / 255;
        /* the bump normal, turned back out of the map frame */
        let bx = (mNrm[a00] * w00 + mNrm[a10] * w10 + mNrm[a01] * w01 + mNrm[a11] * w11) / 127;
        let by = (mNrm[a00 + 1] * w00 + mNrm[a10 + 1] * w10 + mNrm[a01 + 1] * w01 + mNrm[a11 + 1] * w11) / 127;
        let bz = (mNrm[a00 + 2] * w00 + mNrm[a10 + 2] * w10 + mNrm[a01 + 2] * w01 + mNrm[a11 + 2] * w11) / 127;
        /* undo the tilt about x, then the libration turn about y */
        const yv = by * ct + bz * st;
        const zv = -by * st + bz * ct;
        const xv = bx * cs - zv * ss;
        const zvv = bx * ss + zv * cs;
        const nl = Math.hypot(xv, yv, zvv) || 1;
        const mx = xv / nl, my = yv / nl, mz = zvv / nl;
        /* sunlight on the rough regolith: Lambert's cosine, wrapped soft at the terminator */
        const mu0 = mx * SUN.x + my * SUN.y + mz * SUN.z;
        const mu = mz > 0 ? mz : 0;
        const lit = mu0 > 0 ? Math.pow(mu0, 0.72) * (0.62 + 0.38 * (2 * mu0) / (mu0 + mu + 0.05)) : 0;
        /* earthshine: the blue Earth below lights the Moon's dark side */
        const es = Math.max(0, mx * earthX + my * earthY + mz * earthZ);
        const shine = es * es * 0.03;
        let r = ar * lit * 1.32 + shine * 0.55;
        let g = ag * lit * 1.32 + shine * 0.74;
        let b = ab * lit * 1.3 + shine * 1.0;
        /* a bare whisper of starlight */
        r += 0.004; g += 0.005; b += 0.009;
        r = r / (1 + r * 0.1); g = g / (1 + g * 0.1); b = b / (1 + b * 0.1);
        const edge = r2 > 0.985 ? smooth(1.012, 0.995, r2) : 1;
        data[o] = clamp01(r) * 255;
        data[o + 1] = clamp01(g) * 255;
        data[o + 2] = clamp01(b) * 255;
        data[o + 3] = edge * 255;
      }
    }
    moonCtx.putImageData(moonImg, 0, 0);
    ctx.drawImage(moonCan, cx - box / (2 * ms), cy - box / (2 * ms), box / ms, box / ms);
  };

  /* ---- fades into the page above and below ---- */
  let fadeTop = null, fadeBot = null;

  const size = () => {
    const r = hero.getBoundingClientRect();
    W = Math.max(240, Math.round(hero.clientWidth || r.width || 320));
    H = Math.max(220, Math.round(hero.clientHeight || r.height || 420));
    dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    horizon = Math.round(H * (W < 700 ? 0.64 : 0.60));
    mr = Math.max(30, Math.min(W * 0.115, 78));
    fadeTop = ctx.createLinearGradient(0, 0, 0, Math.min(72, H * 0.12));
    fadeTop.addColorStop(0, 'rgba(10,10,12,.95)');
    fadeTop.addColorStop(0.6, 'rgba(10,10,12,.34)');
    fadeTop.addColorStop(1, 'rgba(10,10,12,0)');
    fadeBot = ctx.createLinearGradient(0, H - Math.min(90, H * 0.16), 0, H);
    fadeBot.addColorStop(0, 'rgba(10,10,12,0)');
    fadeBot.addColorStop(1, 'rgba(10,10,12,.96)');
    stars = buildStars(dpr);
    earth = renderEarth(Math.min(dpr, lowPower ? 1 : 1.5));
    clouds = null;
    cOffset = 0;
    renderClouds(dpr);
  };

  const moonAt = (t) => {
    const u = ((t % ORBIT_MS) + ORBIT_MS) % ORBIT_MS / ORBIT_MS;
    /* it rises from behind the limb on the right half, climbs to the top and sets off the right */
    const top = H * 0.13;
    const arc = Math.max(mr, horizon - mr * 0.55 - top);
    const x = W * (0.46 + u * 0.72);
    const y = horizon - mr * 0.55 - arc * Math.sin(Math.PI * u);
    return { x: x, y: y, u: u };
  };

  const paint = (t, now) => {
    ctx.clearRect(0, 0, W, H);
    if (stars) ctx.drawImage(stars, 0, 0, W, H);
    /* the brightest stars twinkle slowly */
    if (twinkles.length) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < twinkles.length; i += 1) {
        const w = twinkles[i];
        const a = 0.28 + 0.36 * Math.sin(now * 0.001 * w.sp + w.ph);
        ctx.fillStyle = 'rgba(220,232,255,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.r, 0, 6.2832);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    /* the Moon, libration-turning near the Earth's limb */
    const mp = moonAt(t);
    /* its soft glow spreads over the sky before the body */
    ctx.save();
    ctx.translate(mp.x, mp.y);
    const glow = ctx.createRadialGradient(0, 0, mr * 0.9, 0, 0, mr * 2.4);
    glow.addColorStop(0, 'rgba(190,214,255,.18)');
    glow.addColorStop(0.5, 'rgba(170,200,255,.06)');
    glow.addColorStop(1, 'rgba(160,190,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, mr * 2.4, 0, 6.2832);
    ctx.fill();
    ctx.restore();
    const spin = 0.115 * Math.sin(t * 0.0001047);
    const tilt = 0.065 * Math.sin(t * 0.0000785);
    renderMoon(mp.x, mp.y, spin, tilt);
    /* the Earth covers the Moon when it sets behind the limb */
    if (earth) ctx.drawImage(earth, 0, 0, W, H);
    if (clouds) ctx.drawImage(clouds, 0, horizon - 6, W, H - horizon + 10);
    /* blend into the page above and below */
    ctx.fillStyle = fadeTop;
    ctx.fillRect(0, 0, W, Math.min(72, H * 0.12));
    ctx.fillStyle = fadeBot;
    ctx.fillRect(0, H - Math.min(90, H * 0.16), W, Math.min(90, H * 0.16));
  };

  /* ---- running, paused off-screen and for reduced motion ---- */
  let raf = 0, running = false, onScreen = true, t0 = 0, last = 0, lastCloud = 0;

  const still = () => {
    const t = ORBIT_MS * 0.42;
    paint(t, 0);
  };

  const frame = (now) => {
    if (!running) return;
    raf = window.requestAnimationFrame(frame);
    if (!onScreen || document.hidden) return;
    if (now - last < 32) return;
    last = now;
    /* the loop opens with the Moon already up near the Earth, not off the edge */
    const t = performance.now() - t0 + ORBIT_MS * 0.42;
    /* clouds creep across the Earth a few times a second */
    if (!lowPower && now - lastCloud > 110) {
      lastCloud = now;
      cOffset += 0.27;
      if (cOffset > EW) cOffset -= EW;
      renderClouds(dpr);
    }
    paint(t, now);
  };

  const start = () => {
    if (running || (motionQuery && motionQuery.matches)) return;
    running = true;
    t0 = performance.now();
    last = 0;
    raf = window.requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
  };

  let resized = 0;
  const onResize = () => {
    window.clearTimeout(resized);
    resized = window.setTimeout(() => {
      size();
      if (running) last = 0; else still();
    }, 160);
  };

  if (window.ResizeObserver) {
    try { new ResizeObserver(onResize).observe(hero); } catch (e) { window.addEventListener('resize', onResize); }
  } else {
    window.addEventListener('resize', onResize);
  }
  if (window.IntersectionObserver) {
    try {
      new IntersectionObserver((list) => {
        onScreen = !!(list[0] && list[0].isIntersecting);
      }, { rootMargin: '80px' }).observe(hero);
    } catch (e) { onScreen = true; }
  }
  const onVis = () => { if (!document.hidden && onScreen) last = 0; };
  document.addEventListener('visibilitychange', onVis);
  if (motionQuery) {
    const onMotion = () => { if (motionQuery.matches) { stop(); still(); } else start(); };
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotion);
    else if (motionQuery.addListener) motionQuery.addListener(onMotion);
  }

  let buildDone = false;
  const boot = () => {
    if (buildDone) return;
    buildDone = true;
    buildMoon();
    buildEarth();
    size();
    canvas.classList.add('is-ready');
    if (motionQuery && motionQuery.matches) still(); else start();
  };
  if (window.requestIdleCallback) window.requestIdleCallback(boot, { timeout: 900 });
  else window.setTimeout(boot, 60);
})();
