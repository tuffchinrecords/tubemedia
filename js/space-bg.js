/* Motion backdrop for the home page hero: the Earth below — oceans, land,
   drifting cloud tops, city lights on the night side, a blue atmosphere, a
   sun glint on open water and the green aurora round the pole on the dark
   side — the Sun where it really is, and the Moon making its pass across the
   sky in the real phase for the reader's place. Everything
   is timed to the reader's own timezone (the device's, or the place they chose):
   the sky turns from night to day with the Sun's real height, so the hero
   follows the actual day and night. Everything is painted from procedural
   textures in a 2D canvas: no images to download and nothing sent anywhere.
   Decorative as well as truthful — the positions come from the same
   low-precision Sun and Moon series the Sky page uses, so times are
   approximate to a few minutes. Paused off-screen and when the tab is hidden,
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

  /* ---- the real sky over the reader's place, at this moment ---- */
  const RAD = Math.PI / 180;
  const J2000 = 2451545.0;
  const norm360 = (x) => ((x % 360) + 360) % 360;
  const jdOf = (ms) => ms / 86400000 + 2440587.5;

  /* the Sun's and Moon's positions — the same low-precision series the Sky
     moon page uses, good to about a degree and a few minutes in time */
  const sunPos = (d) => {
    const L = 280.460 + 0.9856474 * d;
    const g = (357.528 + 0.9856003 * d) * RAD;
    const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    const eps = (23.439 - 0.0000004 * d) * RAD;
    const ra = (Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / RAD + 360) % 360;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lambda)) / RAD;
    return { ra: ra, dec: dec, lon: norm360(lambda / RAD) };
  };
  const moonPos = (d) => {
    const Lp = 218.316 + 13.176396 * d;
    const Mp = (134.963 + 13.064993 * d) * RAD;
    const F = (93.272 + 13.229350 * d) * RAD;
    const D = (297.850 + 12.190749 * d) * RAD;
    const Ms = (357.529 + 0.98560028 * d) * RAD;
    const lonDeg = norm360(Lp + 6.289 * Math.sin(Mp) + 1.274 * Math.sin(2 * D - Mp) +
      0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * Mp) -
      0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F));
    const latDeg = 5.128 * Math.sin(F) + 0.281 * Math.sin(Mp + F) -
      0.278 * Math.sin(F - Mp) - 0.173 * Math.sin(2 * D - F);
    const lon = lonDeg * RAD, lat = latDeg * RAD;
    const eps = (23.439 - 0.0000004 * d) * RAD;
    const ra = (Math.atan2(Math.sin(lon) * Math.cos(eps) - Math.tan(lat) * Math.sin(eps), Math.cos(lon)) / RAD + 360) % 360;
    const dec = Math.asin(Math.sin(lat) * Math.cos(eps) + Math.cos(lat) * Math.sin(eps) * Math.sin(lon)) / RAD;
    return { ra: ra, dec: dec, lon: lonDeg, lat: latDeg };
  };
  /* a body's right ascension and declination to its height and bearing */
  const inSky = (raDeg, decDeg, latDeg, lonDeg, jd) => {
    const d = jd - J2000;
    const gmst = norm360(280.46061837 + 360.98564736629 * d);
    const H = norm360(gmst + lonDeg - raDeg) * RAD;
    const lat = latDeg * RAD, dec = decDeg * RAD;
    const sinAlt = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(H);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / RAD;
    const az = norm360(Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / RAD + 180);
    return { alt: alt, az: az };
  };

  /* where the reader is: the place saved from the Sky moon page's "Use my
     location", else the device's own timezone, else the clock's offset from UTC
     (local noon at the middle of the zone) — approximate, and read on the device */
  const ZONES = (() => {
    const out = {};
    const raw = 'America/Jamaica:18.0,-76.8;America/New_York:40.7,-74.0;America/Chicago:41.9,-87.6;'
      + 'America/Denver:39.7,-105.0;America/Phoenix:33.4,-112.1;America/Los_Angeles:34.1,-118.2;'
      + 'America/Anchorage:61.2,-149.9;Pacific/Honolulu:21.3,-157.9;America/Toronto:43.7,-79.4;'
      + 'America/Vancouver:49.3,-123.1;America/Edmonton:53.5,-113.5;America/Winnipeg:49.9,-97.1;'
      + 'America/Halifax:44.6,-63.6;America/St_Johns:47.6,-52.7;America/Mexico_City:19.4,-99.1;'
      + 'America/Tijuana:32.5,-117.0;America/Monterrey:25.7,-100.3;America/Guatemala:14.6,-90.5;'
      + 'America/Costa_Rica:9.9,-84.1;America/El_Salvador:13.7,-89.2;America/Tegucigalpa:14.1,-87.2;'
      + 'America/Managua:12.1,-86.3;America/Panama:9.0,-79.5;America/Havana:23.1,-82.4;'
      + 'America/Nassau:25.1,-77.4;America/Port-au-Prince:18.5,-72.3;America/Santo_Domingo:18.5,-69.9;'
      + 'America/Puerto_Rico:18.5,-66.1;America/Barbados:13.1,-59.6;America/Port_of_Spain:10.7,-61.5;'
      + 'America/Kingston:18.0,-76.8;America/Bogota:4.7,-74.1;America/Caracas:10.5,-66.9;'
      + 'America/Guyana:6.8,-58.2;America/Paramaribo:5.9,-55.2;America/Guayaquil:-2.2,-79.9;'
      + 'America/Lima:-12.0,-77.0;America/La_Paz:-16.5,-68.1;America/Santiago:-33.4,-70.7;'
      + 'America/Argentina/Buenos_Aires:-34.6,-58.4;America/Montevideo:-34.9,-56.2;America/Asuncion:-25.3,-57.6;'
      + 'America/Sao_Paulo:-23.5,-46.6;America/Bahia:-12.9,-38.5;America/Fortaleza:-3.7,-38.5;'
      + 'America/Manaus:-3.1,-60.0;America/Recife:-8.1,-34.9;Europe/London:51.5,-0.1;'
      + 'Europe/Dublin:53.3,-6.3;Europe/Paris:48.9,2.4;Europe/Berlin:52.5,13.4;Europe/Madrid:40.4,-3.7;'
      + 'Europe/Lisbon:38.7,-9.1;Europe/Rome:41.9,12.5;Europe/Amsterdam:52.4,4.9;Europe/Brussels:50.8,4.4;'
      + 'Europe/Vienna:48.2,16.4;Europe/Zurich:47.4,8.5;Europe/Stockholm:59.3,18.1;Europe/Oslo:59.9,10.8;'
      + 'Europe/Copenhagen:55.7,12.6;Europe/Helsinki:60.2,24.9;Europe/Warsaw:52.2,21.0;Europe/Prague:50.1,14.4;'
      + 'Europe/Budapest:47.5,19.0;Europe/Bucharest:44.4,26.1;Europe/Athens:38.0,23.7;Europe/Istanbul:41.0,29.0;'
      + 'Europe/Kyiv:50.5,30.5;Europe/Moscow:55.8,37.6;Europe/Belgrade:44.8,20.5;Europe/Sofia:42.7,23.3;'
      + 'Europe/Zagreb:45.8,16.0;Atlantic/Reykjavik:64.1,-21.9;Atlantic/Azores:37.7,-25.7;'
      + 'Atlantic/Canary:28.1,-15.4;Africa/Cairo:30.0,31.2;Africa/Lagos:6.5,3.4;Africa/Johannesburg:-26.2,28.0;'
      + 'Africa/Nairobi:-1.3,36.8;Africa/Accra:5.6,-0.2;Africa/Abidjan:5.3,-4.0;Africa/Dakar:14.7,-17.4;'
      + 'Africa/Casablanca:33.6,-7.6;Africa/Algiers:36.8,3.1;Africa/Tunis:36.8,10.2;Africa/Tripoli:32.9,13.2;'
      + 'Africa/Khartoum:15.6,32.5;Africa/Addis_Ababa:9.0,38.7;Africa/Kampala:0.3,32.6;'
      + 'Africa/Dar_es_Salaam:-6.8,39.3;Africa/Kinshasa:-4.3,15.3;Africa/Luanda:-8.8,13.2;'
      + 'Africa/Harare:-17.8,31.0;Africa/Lusaka:-15.4,28.3;Africa/Maputo:-25.9,32.6;Africa/Windhoek:-22.6,17.1;'
      + 'Africa/Gaborone:-24.7,25.9;Africa/Mogadishu:2.0,45.3;Indian/Mauritius:-20.2,57.5;'
      + 'Indian/Maldives:4.2,73.5;Indian/Reunion:-20.9,55.5;Asia/Jerusalem:31.8,35.2;Asia/Beirut:33.9,35.5;'
      + 'Asia/Amman:31.9,35.9;Asia/Damascus:33.5,36.3;Asia/Baghdad:33.3,44.4;Asia/Kuwait:29.4,48.0;'
      + 'Asia/Qatar:25.3,51.5;Asia/Dubai:25.2,55.3;Asia/Riyadh:24.7,46.7;Asia/Tehran:35.7,51.4;'
      + 'Asia/Kabul:34.5,69.2;Asia/Karachi:24.9,67.0;Asia/Kolkata:22.6,88.4;Asia/Calcutta:22.6,88.4;'
      + 'Asia/Dhaka:23.8,90.4;Asia/Kathmandu:27.7,85.3;Asia/Colombo:6.9,79.9;Asia/Bangkok:13.8,100.5;'
      + 'Asia/Singapore:1.4,103.8;Asia/Kuala_Lumpur:3.1,101.7;Asia/Jakarta:-6.2,106.8;'
      + 'Asia/Manila:14.6,121.0;Asia/Ho_Chi_Minh:10.8,106.7;Asia/Hong_Kong:22.3,114.2;'
      + 'Asia/Shanghai:31.2,121.5;Asia/Beijing:39.9,116.4;Asia/Taipei:25.0,121.5;Asia/Seoul:37.6,127.0;'
      + 'Asia/Tokyo:35.7,139.7;Asia/Ulaanbaatar:47.9,106.9;Asia/Tbilisi:41.7,44.8;Asia/Yerevan:40.2,44.5;'
      + 'Asia/Baku:40.4,49.9;Asia/Tashkent:41.3,69.3;Asia/Almaty:43.2,76.9;Asia/Novosibirsk:55.0,82.9;'
      + 'Asia/Vladivostok:43.1,131.9;Australia/Sydney:-33.9,151.2;Australia/Melbourne:-37.8,145.0;'
      + 'Australia/Brisbane:-27.5,153.0;Australia/Perth:-31.9,115.9;Australia/Adelaide:-34.9,138.6;'
      + 'Australia/Darwin:-12.5,130.8;Pacific/Auckland:-36.9,174.8;Pacific/Fiji:-18.1,178.4;'
      + 'Pacific/Port_Moresby:-9.4,147.2;Pacific/Guam:13.5,144.8;Pacific/Tahiti:-17.5,-149.6;'
      + 'Pacific/Rarotonga:-21.2,-159.8';
    raw.split(';').forEach((s) => {
      const p = s.split(':');
      if (p.length !== 2) return;
      const c = p[1].split(',');
      out[p[0]] = [parseFloat(c[0]), parseFloat(c[1])];
    });
    return out;
  })();
  const savedPlace = () => {
    try {
      const saved = JSON.parse(window.localStorage.getItem('tm-place') || 'null');
      if (saved && isFinite(saved.lat) && isFinite(saved.lon)) return { lat: +saved.lat, lon: +saved.lon };
    } catch (e) { /* no storage: fall through */ }
    return null;
  };
  const choosePlace = () => {
    const saved = savedPlace();
    if (saved) return saved;
    let zone = '';
    try { zone = (window.Intl && Intl.DateTimeFormat().resolvedOptions().timeZone) || ''; } catch (e) { zone = ''; }
    if (zone && ZONES[zone]) return { lat: ZONES[zone][0], lon: ZONES[zone][1] };
    const off = new Date().getTimezoneOffset(); /* minutes behind UTC */
    return { lat: 18, lon: -off / 4 };
  };
  let place = choosePlace();
  const setPlace = (lat, lon) => {
    place = { lat: +lat, lon: +lon };
    try { window.localStorage.setItem('tm-place', JSON.stringify(place)); } catch (e) { /* nothing kept */ }
  };

  /* how the sky stands: the Sun's and Moon's real height and bearing over that
     place, the Moon's phase, and the colours the sky takes at that Sun height */
  const sky = {
    sunAlt: -30, sunAz: 180, moonAlt: -30, moonAz: 0,
    k: 0, waxing: true, day: 0, night: 1, warm: 0,
    top: 'rgb(1,2,10)', mid: 'rgb(4,10,23)', bot: 'rgb(8,23,38)',
    baked: null
  };
  const rgbOf = (c) => 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
  const mixTo = (a, b, t, add) => a + (b - a) * t + (add || 0);

  /* the Sun's direction in the scene (x right, y down, z towards the reader)
     from its real height and bearing: east rises on the right, west sets on the
     left, and at night the light comes from below and behind the Earth */
  const unit3 = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return { x: x / l, y: y / l, z: z / l }; };
  const halfOf = (s) => unit3(s.x, s.y, s.z + 1);
  let SUN = unit3(0.52, -0.40, 0.75);
  let HALF = halfOf(SUN);
  const aimSun = (altDeg, azDeg) => {
    const a = altDeg * RAD, A = azDeg * RAD;
    SUN = { x: Math.cos(a) * Math.sin(A), y: -Math.sin(a), z: -Math.cos(a) * Math.cos(A) };
    HALF = halfOf(SUN);
  };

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

  /* the Sun's direction, its half vector for the glint on water and the place
     in the sky it stands are all set from the real Sun by aimSun and refreshSky
     above, so the Moon and the Earth are lit from where the Sun really is */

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
          ht[i] += cr.depth * 0.16 * Math.exp(-rim * rim);
          if (cr.rad > 0.04 && t > 1 && t < 1.9) {
            eje[i] += 0.032 * (1 - (t - 1) / 0.9) * (0.4 + 0.6 * noise2(u * 0.35, v * 0.35, 3));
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
    const K = 6.5;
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
        /* city lights: broad regions where towns cluster, broken into the
           street grids and coast towns inside them, dimmed up in the mountains */
        if (land && e < 0.67) {
          const region = fbm(lon * 13 + 3, lat * 13 + 7, 4, 91);
          const cl = fbm(lon * 48 + 5, lat * 48 + 2, 3, 133);
          const town = smooth(0.5, 0.64, region) * smooth(0.48, 0.68, cl) * (1 - smooth(0.58, 0.67, e) * 0.7);
          eLight[i] = Math.min(255, town * 255 * (0.62 + 0.5 * detail));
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

  /* ---- which side of the Earth faces the reader: land at the middle, cloud
     around it and water still to be seen, not just open ocean ---- */
  let viewLon = 0, viewLat = 0.34;
  const pickView = () => {
    let best = -1e9;
    for (let lat = 0.06; lat <= 0.5; lat += 0.11) {
      for (let lon = -3.1; lon <= 3.1; lon += 0.22) {
        let land = 0, cloud = 0, n = 0;
        for (let dl = -0.42; dl <= 0.42; dl += 0.21) {
          for (let db = -0.21; db <= 0.21; db += 0.21) {
            const bb = lat + db;
            if (Math.abs(bb) > 1.45) continue;
            const uu = ((Math.round(((lon + dl) / (Math.PI * 2) + 0.5) * EW) % EW) + EW) % EW;
            const vv = Math.min(EH - 1, Math.max(0, Math.round((0.5 - bb / Math.PI) * EH)));
            const i = vv * EW + uu;
            if (eOcean[i] === 0) land += 1;
            cloud += eCloud[i] / 255;
            n += 1;
          }
        }
        const lf = land / Math.max(1, n), cf = cloud / Math.max(1, n);
        /* a good spread: some land, some cloud, still some open water */
        const score = -Math.abs(lf - 0.34) * 2.2 - Math.abs(cf - 0.34) * 1.4 + (lf > 0.1 ? 0.25 : -0.6);
        if (score > best) { best = score; viewLon = lon; viewLat = lat; }
      }
    }
  };

  /* ---- the still backdrop: stars, the Earth's limb and its atmosphere ---- */
  let stars = null;
  let earth = null;
  let clouds = null;
  let W = 0, H = 0, dpr = 1, horizon = 0, mr = 0;
  const ORBIT_MS = 170000;
  const RK0 = 74800;
  const starList = [];
  const twinkles = [];

  const buildStars = (d) => {
    const c = document.createElement('canvas');
    c.width = Math.round(W * d);
    c.height = Math.round(H * d);
    const g = c.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0);
    /* a faint Milky Way band across the top */
    g.save();
    g.translate(W * 0.52, H * 0.2);
    g.rotate(-0.52);
    for (let k = 0; k < 4; k += 1) {
      const rx = W * (0.8 + k * 0.2), ry = H * (0.055 + k * 0.028);
      const gd = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      gd.addColorStop(0, 'rgba(84,112,176,.24)');
      gd.addColorStop(0.45, 'rgba(66,92,148,.13)');
      gd.addColorStop(0.78, 'rgba(52,74,124,.05)');
      gd.addColorStop(1, 'rgba(40,60,100,0)');
      g.fillStyle = gd;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, 6.2832);
      g.fill();
    }
    g.restore();
    /* stars: many faint, a few bright, a touch of colour */
    const n = Math.round(Math.min(1500, Math.max(420, W * H / 620)));
    starList.length = 0;
    twinkles.length = 0;
    for (let i = 0; i < n; i += 1) {
      const x = rnd() * W, y = rnd() * H * (horizon / H) + rnd() * H * 0.08;
      const t = rnd();
      const b = 0.26 + Math.pow(t, 2.6) * 0.74;
      const r = 0.35 + Math.pow(t, 4.5) * 1.05;
      const warm = rnd();
      const col = warm > 0.82 ? [255, 226, 196] : warm > 0.55 ? [206, 222, 255] : [236, 240, 250];
      g.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (b * 0.95).toFixed(3) + ')';
      g.beginPath();
      g.arc(x, y, r, 0, 6.2832);
      g.fill();
      if (i < (lowPower ? 8 : 26)) twinkles.push({ x: x, y: y, r: r + 0.2, ph: rnd() * 6.28, sp: 0.45 + rnd() * 1.1 });
    }
    /* the Milky Way's star dust: thousands of faint pinpricks along the band,
       thickest down its middle */
    const dust = Math.round(Math.min(1500, Math.max(420, W * H / 520)));
    for (let i = 0; i < dust; i += 1) {
      const along = (rnd() * 2 - 1) * W * 0.62;
      const across = (rnd() + rnd() + rnd() - 1.5) * H * 0.06;
      const x = W * 0.52 + along * 0.866 + across * 0.497;
      const y = H * 0.2 - along * 0.497 + across * 0.866;
      if (x < -2 || x > W + 2 || y < -2 || y > H) continue;
      const b = 0.16 + Math.pow(rnd(), 2.4) * 0.55;
      const r = 0.25 + Math.pow(rnd(), 3.6) * 0.65;
      const warm = rnd();
      const col = warm > 0.8 ? [255, 228, 204] : [210, 224, 252];
      g.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + b.toFixed(3) + ')';
      g.beginPath();
      g.arc(x, y, r, 0, 6.2832);
      g.fill();
    }
    return c;
  };

  /* the Earth turns slowly in view: how the sphere is lit at each screen pixel
     does not depend on the turn, so it is worked out once; each turn then only
     samples the Earth's maps at the new longitude */
  let eR = 0, eHaloW = 0, eRotU = 0, earthTop = 0, earthCtx = null, earthImg = null;
  const eTurn = { n: 0, o: null, u: null, va: null, vb: null, fv: null, m: null, ar: null, ag: null, ab: null, ga: null, ca: null };
  const SHOULDER = new Uint8Array(1536);
  for (let k = 0; k < SHOULDER.length; k += 1) {
    const v = k / 255;
    SHOULDER[k] = Math.min(1, v / (1 + v * 0.12)) * 255;
  }

  const turnEarth = (rotU) => {
    const t = eTurn;
    if (!t.n || !earthCtx) return;
    const data = earthImg.data;
    for (let k = 0; k < t.n; k += 1) {
      const uu = t.u[k] + rotU;
      let u0 = Math.floor(uu);
      const fu = uu - u0;
      if (u0 >= EW) u0 -= EW;
      const ub = u0 + 1 === EW ? 0 : u0 + 1;
      const fv = t.fv[k] * 0.00392156862745098, gv = 1 - fv;
      const fu1 = 1 - fu;
      const w00 = fu1 * gv, w10 = fu * gv, w01 = fu1 * fv, w11 = fu * fv;
      const ra = t.va[k] * EW, rb = t.vb[k] * EW;
      const a00 = (ra + u0) * 3, a10 = (ra + ub) * 3, a01 = (rb + u0) * 3, a11 = (rb + ub) * 3;
      const j00 = ra + u0, j10 = ra + ub, j01 = rb + u0, j11 = rb + ub;
      const mk = t.m[k] * 0.000244140625;
      const oc = eOcean[j00] * w00 + eOcean[j10] * w10 + eOcean[j01] * w01 + eOcean[j11] * w11;
      const gw = oc * t.ga[k] * 1.2207e-4;
      const ci = (eLight[j00] * w00 + eLight[j10] * w10 + eLight[j01] * w01 + eLight[j11] * w11) * t.ca[k] * 1.2207e-4;
      const r = (eAlb[a00] * w00 + eAlb[a10] * w10 + eAlb[a01] * w01 + eAlb[a11] * w11) * mk + t.ar[k] * 0.0625 + gw + ci;
      const g = (eAlb[a00 + 1] * w00 + eAlb[a10 + 1] * w10 + eAlb[a01 + 1] * w01 + eAlb[a11 + 1] * w11) * mk + t.ag[k] * 0.0625 + gw * 0.94 + ci * 0.72;
      const b = (eAlb[a00 + 2] * w00 + eAlb[a10 + 2] * w10 + eAlb[a01 + 2] * w01 + eAlb[a11 + 2] * w11) * mk + t.ab[k] * 0.0625 + gw * 0.82 + ci * 0.36;
      const d0 = t.o[k];
      data[d0] = SHOULDER[r < 0 ? 0 : r >= 1535 ? 1535 : r | 0];
      data[d0 + 1] = SHOULDER[g < 0 ? 0 : g >= 1535 ? 1535 : g | 0];
      data[d0 + 2] = SHOULDER[b < 0 ? 0 : b >= 1535 ? 1535 : b | 0];
      data[d0 + 3] = 255;
    }
    earthCtx.putImageData(earthImg, 0, 0);
  };

  const buildEarthBall = (d) => {
    /* the Earth fills the bottom of the hero as a large ball: its top is the limb */
    const R = Math.max(180, Math.min(Math.round(H * (W < 700 ? 0.3 : 0.52)), 640));
    eR = R;
    const ecx = W / 2, ecy = horizon + R;
    const haloW = Math.max(14, R * 0.06);
    eHaloW = haloW;
    /* the Sun's glare where it skims the limb: warm light held over the air */
    const sd = Math.hypot(SUN.x, SUN.y) || 1;
    const sgx = Math.max(10, Math.min(Math.max(10, W - 10), ecx + SUN.x / sd * R));
    const sgy = ecy - Math.sqrt(Math.max(0, R * R - (sgx - ecx) * (sgx - ecx)));
    const sgl = Math.max(80, R * 0.62);
    const glintOn = clamp01((sky.sunAlt + 1.5) / 7);
    earthTop = Math.max(0, Math.floor(horizon - Math.max(haloW * 3.2, sgl)));
    if (eRotU >= EW) eRotU = 0;
    const cw = Math.max(1, Math.round(W * d)), ch = Math.max(1, Math.round((H - earthTop) * d));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    earth = c;
    earthCtx = c.getContext('2d');
    earthImg = earthCtx.createImageData(cw, ch);
    const data = earthImg.data;
    const cap = cw * ch;
    const eo = new Uint32Array(cap), eu = new Float32Array(cap), eva = new Uint16Array(cap), evb = new Uint16Array(cap);
    const efv = new Uint8Array(cap), em = new Uint16Array(cap), ear = new Uint16Array(cap), eag = new Uint16Array(cap);
    const eab = new Uint16Array(cap), ega = new Uint16Array(cap), eca = new Uint16Array(cap);
    let n = 0;
    for (let py = 0; py < ch; py += 1) {
      const y = earthTop + (py + 0.5) / d;
      for (let px = 0; px < cw; px += 1) {
        const x = (px + 0.5) / d;
        const dx = (x - ecx) / R, dy = (y - ecy) / R;
        const d2 = dx * dx + dy * dy;
        const oi = (py * cw + px) * 4;
        /* the glare over this pixel, as light added (the canvas adds colour) */
        const gt = Math.hypot(x - sgx, y - sgy) / sgl;
        let gR = 0, gG = 0, gB = 0, gA = 0;
        if (gt < 1) {
          if (gt <= 0.3) {
            const k = gt / 0.3;
            gR = (107.1 - 63.75 * k) * glintOn; gG = (99.96 - 66.64 * k) * glintOn; gB = (87.36 - 63.9 * k) * glintOn;
            gA = gR;
          } else {
            const k = 1 - (gt - 0.3) / 0.7;
            gR = 43.35 * k * glintOn; gG = 33.32 * k * glintOn; gB = 23.46 * k * glintOn;
            gA = gR;
          }
        }
        if (d2 > 1) {
          /* the air above the limb: it does not turn, so it is baked here */
          const dist = Math.sqrt(d2);
          const hgt = (dist - 1) * R;
          let aA = 0, aR = 0, aG = 0, aB = 0;
          if (hgt <= haloW * 3.2) {
            const nx2 = dx / dist, ny2 = dy / dist;
            const sunSide = Math.max(0, nx2 * SUN.x + ny2 * SUN.y);
            const a = Math.exp(-hgt / (haloW * 0.48)) * (0.1 + 0.42 * sunSide);
            if (a >= 0.004) {
              const warm = Math.exp(-Math.pow((sunSide - 0.12) / 0.2, 2)) * 0.5;
              aR = 96 + 150 * warm; aG = 148 - 40 * warm; aB = 232 - 120 * warm;
              aA = a * 255;
            }
          }
          if (aA <= 0 && gA <= 0) continue;
          const al = Math.min(255, aA + gA);
          if (al < 1) continue;
          const pr = (aR * aA) / 255 + gR;
          const pg = (aG * aA) / 255 + gG;
          const pb = (aB * aA) / 255 + gB;
          data[oi] = Math.max(0, Math.min(255, (pr * 255) / al));
          data[oi + 1] = Math.max(0, Math.min(255, (pg * 255) / al));
          data[oi + 2] = Math.max(0, Math.min(255, (pb * 255) / al));
          data[oi + 3] = al;
          continue;
        }
        /* inside the Earth: keep the lighting for every turn, and sample the maps
           at where the turn has brought this pixel */
        let nx = dx, ny = dy, nz = 0;
        if (d2 >= 1) { const k = 1 / Math.sqrt(d2); nx = dx * k; ny = dy * k; }
        else nz = Math.sqrt(1 - d2);
        const lonM = Math.atan2(nx, nz) + viewLon;
        let latM = Math.asin(ny < -1 ? -1 : ny > 1 ? 1 : ny) + viewLat;
        if (latM > 1.5) latM = 1.5; else if (latM < -1.5) latM = -1.5;
        const u = (lonM / (Math.PI * 2) + 0.5) * EW;
        const v = (0.5 - latM / Math.PI) * EH;
        const u0 = Math.floor(u), v0 = Math.floor(v);
        const ua = ((u0 % EW) + EW) % EW;
        const va = v0 < 0 ? 0 : v0 >= EH ? EH - 1 : v0;
        const mu0 = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z);
        const day = Math.pow(mu0, 0.86);
        const rim = Math.pow(1 - nz, 2.4);
        const sc = (0.04 + rim * 0.9) * Math.min(1, mu0 * 2.2);
        const warm = Math.exp(-Math.pow((mu0 - 0.07) / 0.13, 2)) * rim;
        const night = 1 - smooth(0, 0.22, mu0);
        const ndh = Math.max(0, nx * HALF.x + ny * HALF.y + nz * HALF.z);
        eo[n] = oi;
        eu[n] = ua + (u - u0);
        eva[n] = va;
        evb[n] = va < EH - 1 ? va + 1 : va;
        efv[n] = Math.round((v - v0) * 255);
        em[n] = Math.min(65535, Math.round(day * 1.22 * 4096));
        ear[n] = Math.min(65535, Math.round(((0.3 * sc + 0.62 * warm + 0.003) * 255 + gR) * 16));
        eag[n] = Math.min(65535, Math.round(((0.5 * sc + 0.24 * warm + 0.005) * 255 + gG) * 16));
        eab[n] = Math.min(65535, Math.round(((1.0 * sc + 0.06 * warm + 0.01) * 255 + gB) * 16));
        ega[n] = Math.min(65535, Math.round(Math.pow(ndh, 70) * 1.5 * 8192));
        eca[n] = Math.min(65535, Math.round(night * 1.2 * 8192));
        n += 1;
      }
    }
    const t = eTurn;
    t.n = n; t.o = eo; t.u = eu; t.va = eva; t.vb = evb; t.fv = efv;
    t.m = em; t.ar = ear; t.ag = eag; t.ab = eab; t.ga = ega; t.ca = eca;
    turnEarth(0);
  };

  /* ---- a few fireworks far in the sky, and a flying saucer crossing it ---- */
  const FW_COLS = [[200, 255, 46], [255, 46, 136], [25, 231, 255], [255, 230, 77], [123, 92, 255], [255, 122, 26]];
  const bursts = [];
  const burstAt = (now) => {
    const x = W * (0.08 + rnd() * 0.84);
    const y = H * 0.1 + rnd() * Math.max(40, horizon * 0.8);
    const col = FW_COLS[Math.floor(rnd() * FW_COLS.length)];
    const n = 9 + Math.floor(rnd() * 5);
    const speed = 15 + rnd() * 14;
    const sparks = [];
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.6;
      sparks.push({ a: a, sp: speed * (0.55 + rnd() * 0.55), r: 1 + rnd() * 0.9 });
    }
    bursts.push({ x: x, y: y, t0: now, col: col, sparks: sparks, life: 1000 + rnd() * 600, size: 0.75 + rnd() * 0.6 });
    if (bursts.length > 5) bursts.shift();
  };
  const drawFireworks = (now) => {
    if (!bursts.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const b = bursts[i];
      const age = now - b.t0;
      if (age >= b.life || age < 0) { bursts.splice(i, 1); continue; }
      const p = age / b.life;
      const fade = Math.pow(1 - p, 1.6);
      const c = b.col;
      const rgb = c[0] + ',' + c[1] + ',' + c[2] + ',';
      /* the flash at the heart, swelling and fading */
      const r0 = Math.max(2, (3 + 26 * Math.pow(p, 0.55)) * b.size);
      const flash = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r0);
      flash.addColorStop(0, 'rgba(' + rgb + (0.45 * fade).toFixed(3) + ')');
      flash.addColorStop(0.5, 'rgba(' + rgb + (0.14 * fade).toFixed(3) + ')');
      flash.addColorStop(1, 'rgba(' + rgb + '0)');
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r0, 0, 6.2832);
      ctx.fill();
      /* the sparks flying out and dropping a little */
      for (let j = 0; j < b.sparks.length; j += 1) {
        const s = b.sparks[j];
        const d = s.sp * (1 - Math.pow(1 - p, 2.2)) * 2.4;
        const sx = b.x + Math.cos(s.a) * d;
        const sy = b.y + Math.sin(s.a) * d + p * p * 16;
        const a = fade * (0.5 + 0.5 * Math.sin(j * 2.1 + age * 0.02));
        if (a <= 0.02) continue;
        ctx.fillStyle = 'rgba(' + rgb + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, s.r * (0.6 + 0.5 * (1 - p)), 0, 6.2832);
        ctx.fill();
      }
    }
    ctx.restore();
  };

  const UFO_CYCLE = 64000;
  const drawUfo = (now) => {
    const u = (now % UFO_CYCLE) / UFO_CYCLE;
    if (u > 0.55) return;
    const p = u / 0.55;
    const s = Math.max(0.6, Math.min(W / 330, 1.1));
    const x = -70 * s + p * (W + 140 * s);
    const bob = Math.sin(now * 0.0011) * 6;
    const y = horizon - Math.max(60, H * 0.115) + bob;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    /* a faint beam under the disc */
    const beam = ctx.createLinearGradient(0, 6, 0, 92);
    beam.addColorStop(0, 'rgba(150,235,255,.16)');
    beam.addColorStop(1, 'rgba(150,235,255,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(-8, 6);
    ctx.lineTo(8, 6);
    ctx.lineTo(30, 92);
    ctx.lineTo(-30, 92);
    ctx.closePath();
    ctx.fill();
    /* a soft glow under the hull */
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(0, 8, 2, 0, 8, 40);
    glow.addColorStop(0, 'rgba(120,215,255,.2)');
    glow.addColorStop(1, 'rgba(120,215,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(0, 8, 40, 16, 0, 0, 6.2832);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    /* the hull: a dark metal disc with a glass dome */
    const hull = ctx.createLinearGradient(0, -8, 0, 9);
    hull.addColorStop(0, '#414c63');
    hull.addColorStop(0.45, '#1d2433');
    hull.addColorStop(1, '#0c1017');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 8, 0, 0, 6.2832);
    ctx.fill();
    const dome = ctx.createLinearGradient(0, -13, 0, -4);
    dome.addColorStop(0, 'rgba(160,240,255,.9)');
    dome.addColorStop(1, 'rgba(60,130,180,.8)');
    ctx.fillStyle = dome;
    ctx.beginPath();
    ctx.ellipse(0, -4, 10.5, 7.5, 0, Math.PI, 0);
    ctx.fill();
    /* a glint on the dome and a rim line on the hull */
    ctx.fillStyle = 'rgba(235,250,255,.55)';
    ctx.beginPath();
    ctx.ellipse(-3.4, -8, 3, 1.6, -0.5, 0, 6.2832);
    ctx.fill();
    ctx.strokeStyle = 'rgba(170,230,255,.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 8, 0, 0, Math.PI);
    ctx.stroke();
    /* the lights around the rim, each blinking on its own beat */
    for (let i = 0; i < 5; i += 1) {
      const a = Math.PI * (0.14 + i * 0.18);
      const lx = Math.cos(a) * 21.5, ly = Math.sin(a) * 6.4 + 1.6;
      const on = 0.35 + 0.65 * Math.max(0, Math.sin(now * 0.004 + i * 1.9));
      ctx.fillStyle = i === 2 ? 'rgba(255,80,140,' + (on * 0.9).toFixed(2) + ')'
        : 'rgba(255,236,150,' + (on * 0.85).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(lx, ly, 1.3, 0, 6.2832);
      ctx.fill();
    }
    ctx.restore();
  };

  /* the clouds redrawn at a low rate, drifting slowly across the Earth */
  let cOffset = 0;
  const renderClouds = (d) => {
    const w = Math.round(W * 0.62), h = Math.round((H - horizon) * 0.66) + 8;
    if (!clouds || clouds.width !== Math.max(8, w) || clouds.height !== Math.max(8, h)) {
      clouds = document.createElement('canvas');
      clouds.width = Math.max(8, w);
      clouds.height = Math.max(8, h);
    }
    const g = clouds.getContext('2d');
    const img = g.createImageData(clouds.width, clouds.height);
    const data = img.data;
    const R = Math.max(180, Math.min(Math.round(H * (W < 700 ? 0.3 : 0.52)), 640));
    const ecx = W / 2, ecy = horizon + R;
    const sx = W / clouds.width, sy = (H - horizon + 10) / clouds.height;
    const at = (uu, va, vb, fu, fv) => {
      const ua = ((uu % EW) + EW) % EW, ub = (ua + 1) % EW;
      return (eCloud[va * EW + ua] * (1 - fu) * (1 - fv) + eCloud[va * EW + ub] * fu * (1 - fv) +
        eCloud[vb * EW + ua] * (1 - fu) * fv + eCloud[vb * EW + ub] * fu * fv) / 255;
    };
    for (let py = 0; py < clouds.height; py += 1) {
      const y = horizon - 6 + (py + 0.5) * sy;
      for (let px = 0; px < clouds.width; px += 1) {
        const x = (px + 0.5) * sx;
        const dx = (x - ecx) / R, dy = (y - ecy) / R;
        const d2 = dx * dx + dy * dy;
        const o = (py * clouds.width + px) * 4;
        if (d2 >= 1) continue;
        const nx = dx, ny = dy, nz = Math.sqrt(1 - d2);
        const lonM = Math.atan2(nx, nz) + viewLon;
        let latM = Math.asin(ny < -1 ? -1 : ny > 1 ? 1 : ny) + viewLat;
        if (latM > 1.5) latM = 1.5; else if (latM < -1.5) latM = -1.5;
        const u = (lonM / (Math.PI * 2) + 0.5) * EW + cOffset;
        const v = (0.5 - latM / Math.PI) * EH;
        const u0 = Math.floor(u), v0 = Math.floor(v);
        const fu = u - u0, fv = v - v0;
        const va = v0 < 0 ? 0 : v0 >= EH ? EH - 1 : v0;
        const vb = va < EH - 1 ? va + 1 : va;
        const cloud = at(u0, va, vb, fu, fv);
        /* the shadow a cloud throws on the water, displaced away from the Sun */
        const shade = at(u0 - 16, va, vb, fu, fv);
        const mu0 = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z);
        const day = Math.pow(mu0, 0.9);
        const cl = Math.min(1, cloud * (0.05 + day * 1.22));
        const sh = shade * (1 - cloud) * day * 0.55;
        const a = cl + sh * (1 - cl);
        if (a < 0.012) continue;
        /* warm at the terminator, cool in daylight; the shadow is a deep blue */
        const warm = Math.exp(-Math.pow((mu0 - 0.06) / 0.1, 2));
        const k = cl / Math.max(0.0001, a);
        data[o] = (226 + 24 * warm) * k + 14 * (1 - k);
        data[o + 1] = (236 - 44 * warm) * k + 24 * (1 - k);
        data[o + 2] = (254 - 124 * warm) * k + 42 * (1 - k);
        data[o + 3] = Math.min(1, a) * 255;
      }
    }
    g.putImageData(img, 0, 0);
  };

  /* ---- the Moon's frame: a full sphere, lit to tonight's phase, libration-turning ---- */
  let moonCan = null, moonCtx = null, moonImg = null, moonBox = 0, moonScale = 1;
  const renderMoon = (cx, cy, spin, tilt, light) => {
    const L = light || SUN;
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
        const mu0 = mx * L.x + my * L.y + mz * L.z;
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

  /* ---- the Sun: a small burning sphere far off — white-hot in the middle and
     deep orange at the limb, with the faint mottle of its granulation ---- */
  let sunCan = null, sunCtx = null, sunImg = null, sunBox = 0, sunS = 1, sunAng = 0;
  const renderSun = (cx, cy, t) => {
    const ms = Math.min(dpr, lowPower ? 1 : 1.6);
    const R = Math.max(5, mr * 0.44 * ms);
    const box = Math.round(R * 2 + 4);
    /* the surface turns about once every five minutes, in small steps */
    const ang = Math.round(t * 0.000021 * 200) / 200;
    if (!sunCan || sunBox !== box) {
      sunCan = document.createElement('canvas');
      sunCan.width = box; sunCan.height = box;
      sunCtx = sunCan.getContext('2d');
      sunImg = sunCtx.createImageData(box, box);
      sunBox = box;
      sunS = ms;
      sunAng = ang + 1;   /* the disc is painted again below, in the spare canvas */
    }
    if (sunAng !== ang) {
      sunAng = ang;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const data = sunImg.data;
      const c0 = box / 2;
      for (let py = 0; py < box; py += 1) {
        const y0 = (py + 0.5 - c0) / R;
        for (let px = 0; px < box; px += 1) {
          const x0 = (px + 0.5 - c0) / R;
          const r2 = x0 * x0 + y0 * y0;
          const o = (py * box + px) * 4;
          if (r2 > 1.012) { data[o + 3] = 0; continue; }
          /* a ball, not a disc: white hot across the middle and falling away to
             the orange of the limb where the surface turns from us */
          const k = Math.pow(Math.sqrt(clamp01(1 - r2)), 0.5);
          const tx = x0 * ca - y0 * sa, ty = x0 * sa + y0 * ca;
          const gran = 0.965 + 0.07 * fbm(tx * 5 + 4.2, ty * 5 - 2.6, 3, 71);
          const lift = (0.93 + 0.07 * k) * gran;
          data[o] = 255 * clamp01(1);
          data[o + 1] = 255 * clamp01((0.6 + 0.34 * k) * lift);
          data[o + 2] = 255 * clamp01((0.22 + 0.62 * k) * lift);
          data[o + 3] = smooth(1.012, 0.985, r2) * 255;
        }
      }
      sunCtx.putImageData(sunImg, 0, 0);
    }
    /* the corona: a bright glare just off the limb, fading over several radii */
    const Rc = R / sunS;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(cx, cy);
    const halo = ctx.createRadialGradient(0, 0, Rc * 0.85, 0, 0, Rc * 6.5);
    halo.addColorStop(0, 'rgba(255,252,238,.62)');
    halo.addColorStop(0.1, 'rgba(255,240,198,.34)');
    halo.addColorStop(0.32, 'rgba(255,212,140,.11)');
    halo.addColorStop(0.68, 'rgba(255,184,100,.03)');
    halo.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, Rc * 6.5, 0, 6.2832);
    ctx.fill();
    ctx.restore();
    ctx.drawImage(sunCan, cx - box / (2 * sunS), cy - box / (2 * sunS), box / sunS, box / sunS);
  };

  /* ---- small sprites, painted once: soft smoke, a hot flame and a rocket glow ---- */
  let smokeSpr = null, flameSpr = null;
  const blob = (r, c0, at, c1) => {
    const c = document.createElement('canvas');
    c.width = r * 2; c.height = r * 2;
    const g = c.getContext('2d');
    const gd = g.createRadialGradient(r, r, 0, r, r, r);
    gd.addColorStop(0, c0);
    gd.addColorStop(at, c1);
    gd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gd;
    g.fillRect(0, 0, r * 2, r * 2);
    return c;
  };
  const buildSprites = () => {
    smokeSpr = blob(32, 'rgba(228,234,246,.92)', 0.42, 'rgba(204,214,232,.34)');
    flameSpr = blob(32, 'rgba(255,250,232,1)', 0.3, 'rgba(255,168,70,.55)');
  };

  /* ---- the space station: one pass across the sky, coming over the left
     horizon, climbing through the upper sky and leaving on the right, its
     solar wings catching the Sun as it goes ---- */
  const STATION_MS = 96000;
  const stationAt = (t) => {
    const u = ((t % STATION_MS) + STATION_MS) % STATION_MS / STATION_MS;
    const x = W * (0.05 + 0.9 * u);
    const y = horizon - Math.max(46, H * 0.24) - Math.sin(Math.PI * u) * Math.min(H * 0.2, 140);
    return {
      x: x,
      y: y,
      a: -0.34 + 0.26 * u,
      vis: smooth(0, 0.07, u) * (1 - smooth(0.93, 1, u))
    };
  };
  const drawStation = (t, st) => {
    const sc = Math.max(0.6, Math.min(1.1, W / 400));
    ctx.save();
    ctx.globalAlpha = st.vis;
    ctx.translate(st.x, st.y);
    ctx.rotate(st.a);
    ctx.scale(sc, sc);
    for (let d = -1; d <= 1; d += 2) {
      for (let k = 0; k < 3; k += 1) {
        const wx = d * (14 + k * 14) - (d < 0 ? 12 : 0);
        ctx.fillStyle = 'rgba(20,34,68,.86)';
        ctx.fillRect(wx, -13, 12, 26);
        ctx.strokeStyle = 'rgba(140,180,255,.32)';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(wx + 0.35, -12.65, 11.3, 25.3);
        ctx.strokeStyle = 'rgba(140,180,255,.18)';
        ctx.beginPath();
        ctx.moveTo(wx + 4, -12.6); ctx.lineTo(wx + 4, 12.6);
        ctx.moveTo(wx + 8, -12.6); ctx.lineTo(wx + 8, 12.6);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(54,62,82,.96)';
    ctx.fillRect(-14, -2.2, 28, 4.4);
    ctx.fillStyle = 'rgba(92,100,122,.97)';
    ctx.fillRect(-7.4, -5.2, 14.8, 10.4);
    ctx.fillStyle = 'rgba(70,78,98,.97)';
    ctx.fillRect(-2.4, -8.4, 4.8, 16.8);
    ctx.strokeStyle = 'rgba(255,236,205,.55)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-7.2, -4.9); ctx.lineTo(7.2, -4.9);
    ctx.stroke();
    const b1 = 0.5 + 0.5 * Math.sin(t * 0.0027);
    ctx.fillStyle = 'rgba(255,96,96,' + (0.2 + 0.6 * b1).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(0, -9.6, 1.1, 0, 6.2832); ctx.fill();
    const b2 = 0.5 + 0.5 * Math.sin(t * 0.002 + 2.1);
    ctx.fillStyle = 'rgba(206,232,255,' + (0.16 + 0.5 * b2).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(13.4, 0, 0.8, 0, 6.2832); ctx.fill();
    ctx.restore();
  };

  /* ---- the rocket: a reusable booster like the real thing — it lifts off the
     pad on the Earth's limb, arcs over, flips and comes back engine-first on a
     landing burn, legs out, down on the pad again. No explosion: it rests and
     flies once more ---- */
  const ROCKET_MS = 48000;
  const T_UP = 15000, T_COAST = 1600, T_DOWN = 13000;
  const trail = [];
  const dust = [];
  let lastPuff = 0;
  const padAt = () => {
    const R = Math.max(180, Math.min(Math.round(H * (W < 700 ? 0.3 : 0.52)), 640));
    const ecx = W / 2, ecy = horizon + R;
    const x = W * 0.62;
    const dx = (x - ecx) / R;
    return { x: x, y: ecy - Math.sqrt(Math.max(0.02, 1 - dx * dx)) * R };
  };
  const flight = (cyc) => {
    const pad = padAt();
    const arc = W * 0.16;
    const hA = Math.max(H * 0.22, Math.min(pad.y - H * 0.1, H * 0.46));
    const apexY = pad.y - hA;
    const s = { x: pad.x, y: pad.y, rot: 0, flame: 0, legs: 1, pad: pad, u: 0 };
    if (cyc < T_UP) {
      /* ascent: straight up off the pad, bending over downrange */
      const p = cyc / T_UP;
      const at = (q) => ({
        x: pad.x + arc * q * q,
        y: pad.y - hA * Math.sin(q * Math.PI / 2)
      });
      const a = at(p), a1 = at(Math.max(0, p - 0.003)), a2 = at(Math.min(1, p + 0.003));
      s.x = a.x; s.y = a.y;
      s.rot = Math.atan2(a2.y - a1.y, a2.x - a1.x) + Math.PI / 2;
      s.flame = p < 0.985 ? 1 : Math.max(0, (1 - p) / 0.015);
      s.legs = 0;
      s.u = p;
      return s;
    }
    if (cyc < T_UP + T_COAST) {
      /* over the top: no burn, the stage turns tail-first to come home */
      const p = (cyc - T_UP) / T_COAST;
      const ap = Math.PI * p;
      s.x = pad.x + arc + Math.min(6, W * 0.02) * Math.sin(ap);
      s.y = apexY + Math.min(7, H * 0.009) * Math.sin(ap);
      const dx = Math.cos(ap), dy = Math.sin(ap) * 0.9;
      const th = Math.atan2(dy, dx);
      s.rot = th + Math.PI / 2 + Math.PI * smooth(0.25, 0.85, p);
      s.flame = 0;
      s.legs = 0;
      s.u = p;
      return s;
    }
    if (cyc < T_UP + T_COAST + T_DOWN) {
      /* the way down: engine-first, slowing on the landing burn into the pad */
      const p = (cyc - T_UP - T_COAST) / T_DOWN;
      const at = (q) => ({
        x: pad.x + arc * Math.pow(1 - q, 3),
        y: apexY + (pad.y - apexY) * (q * q * (3 - 2 * q))
      });
      const a = at(p), a1 = at(Math.max(0, p - 0.003)), a2 = at(Math.min(1, p + 0.003));
      s.x = a.x; s.y = a.y;
      s.rot = Math.atan2(a2.y - a1.y, a2.x - a1.x) - Math.PI / 2;
      s.flame = p < 0.6 ? 0 : p < 0.62 ? (p - 0.6) / 0.02 : p < 0.985 ? 1 : Math.max(0, (1 - p) / 0.015);
      s.legs = smooth(0.8, 0.95, p);
      s.u = p;
      return s;
    }
    /* down on the pad, legs planted, waiting for the next flight */
    s.legs = 1;
    s.flame = 0;
    s.u = 1;
    return s;
  };
  const drawRocket = (t) => {
    for (let i = trail.length - 1; i >= 0; i -= 1) {
      const q = trail[i];
      const age = t - q.t;
      if (age > 3200 || age < -50) { trail.splice(i, 1); continue; }
      const f = age / 3200;
      const rad = 4 + f * 18;
      const wob = Math.sin(i * 1.9 + age * 0.004) * f * 5;
      ctx.globalAlpha = (1 - f) * (1 - f) * 0.5;
      ctx.drawImage(smokeSpr, q.x - rad + wob, q.y - rad - f * 3, rad * 2, rad * 2);
    }
    for (let i = dust.length - 1; i >= 0; i -= 1) {
      const q = dust[i];
      const age = t - q.t;
      if (age > 2400 || age < -50) { dust.splice(i, 1); continue; }
      const f = age / 2400;
      const rad = 3 + f * 15;
      ctx.globalAlpha = (1 - f) * (1 - f) * 0.4;
      ctx.drawImage(smokeSpr, q.x + q.vx * age - rad, q.y + q.vy * age - rad, rad * 2, rad * 2);
    }
    ctx.globalAlpha = 1;
    const cyc = ((t % ROCKET_MS) + ROCKET_MS) % ROCKET_MS;
    /* at separation the upper stage carries on up and away to orbit while the
       booster turns and comes back to the pad */
    const sep = cyc - T_UP;
    if (sep > 0 && sep < 9000) {
      const pad = padAt();
      const arc = W * 0.16;
      const hA = Math.max(H * 0.22, Math.min(pad.y - H * 0.1, H * 0.46));
      const apexY = pad.y - hA;
      const q = sep / 9000;
      const sx = pad.x + arc + q * W * 0.55;
      const sy = apexY - q * H * 0.3 - q * q * H * 0.16;
      ctx.save();
      ctx.globalAlpha = 1 - smooth(0.6, 1, q);
      if (q < 0.45) {
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 12);
        g.addColorStop(0, 'rgba(255,228,176,.95)');
        g.addColorStop(0.4, 'rgba(255,196,120,.4)');
        g.addColorStop(1, 'rgba(255,170,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, 12, 0, 6.2832);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = 'rgba(226,236,255,.95)';
      ctx.beginPath();
      ctx.arc(sx, sy, 1.5 + 1.3 * (1 - q), 0, 6.2832);
      ctx.fill();
      ctx.restore();
    }
    const s = flight(cyc);
    const landing = cyc >= T_UP + T_COAST && cyc < T_UP + T_COAST + T_DOWN;
    const landed = cyc >= T_UP + T_COAST + T_DOWN;
    /* the landing burn throws dust off the pad, and the touchdown a last puff */
    if ((s.flame > 0.4 && landing) || (landed && cyc - (T_UP + T_COAST + T_DOWN) < 1300)) {
      if (!lastPuff || t - lastPuff >= 45) {
        lastPuff = t;
        const side = noise2(t * 0.01, 3.3, 7) > 0.5 ? 1 : -1;
        dust.push({
          x: s.pad.x + (noise2(t * 0.02, 1.1, 2) - 0.5) * 10,
          y: s.pad.y + 1,
          vx: side * (10 + noise2(t * 0.03, 4.4, 9) * 16),
          vy: -4 - noise2(t * 0.03, 7.7, 4) * 6,
          t: t
        });
        if (dust.length > 70) dust.shift();
      }
    }
    /* the exhaust while the engines burn */
    if (s.flame > 0.05 && !landed) {
      if (!lastPuff || t - lastPuff >= 40) {
        lastPuff = t;
        trail.push({
          x: s.x - Math.sin(s.rot) * 8,
          y: s.y + Math.cos(s.rot) * 8,
          t: t
        });
        if (trail.length > 220) trail.shift();
      }
    }
    const rs = Math.max(1.25, Math.min(2.1, W / 290));
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.scale(rs, rs);
    /* the flame: flickering, white hot at the core, orange around it */
    if (s.flame > 0.02) {
      const fl = (0.72 + 0.28 * noise2(t * 0.02, 1.7, 5)) * s.flame;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.72 * Math.min(1, s.flame * 1.6);
      ctx.drawImage(flameSpr, -14, 2, 28, 28);
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,186,84,.92)';
      ctx.beginPath();
      ctx.moveTo(-2.4, 6);
      ctx.lineTo(0, 6 + 19 * fl);
      ctx.lineTo(2.4, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,250,236,.97)';
      ctx.beginPath();
      ctx.moveTo(-1.4, 6);
      ctx.lineTo(0, 6 + 11 * fl);
      ctx.lineTo(1.4, 6);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    /* landing legs: tucked on the way up, planted on the pad */
    if (s.legs > 0.02) {
      const lx = 1.2 + s.legs * 2.2;
      ctx.strokeStyle = '#aeb6c6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-2.2, 3.2); ctx.lineTo(-2.2 - lx, 6.4 + s.legs * 0.4);
      ctx.moveTo(2.2, 3.2); ctx.lineTo(2.2 + lx, 6.4 + s.legs * 0.4);
      ctx.stroke();
    }
    /* the hull: a bright booster, its nose up the local -y axis */
    ctx.fillStyle = '#e9ecf4';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(2.2, -3.2);
    ctx.lineTo(2.2, 4.4);
    ctx.lineTo(4.8, 6.6);
    ctx.lineTo(1.8, 5.2);
    ctx.lineTo(-1.8, 5.2);
    ctx.lineTo(-4.8, 6.6);
    ctx.lineTo(-2.2, 4.4);
    ctx.lineTo(-2.2, -3.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(64,74,96,.5)';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(2.2, -3.2);
    ctx.lineTo(2.2, 4.4);
    ctx.lineTo(4.8, 6.6);
    ctx.lineTo(1.8, 5.2);
    ctx.lineTo(0, 5.2);
    ctx.closePath();
    ctx.fill();
    /* the grid fins near the nose and a hot rim on the lit side */
    ctx.strokeStyle = 'rgba(96,108,132,.9)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2.9, -4.6); ctx.lineTo(2.9, -4.6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,214,.8)';
    ctx.beginPath();
    ctx.moveTo(-1, -8.4);
    ctx.lineTo(-1.7, -2.6);
    ctx.lineTo(-1.7, 4);
    ctx.stroke();
    ctx.restore();
  };

  /* ---- fades into the page above and below ---- */
  let fadeTop = null, fadeBot = null;

  const size = () => {
    const r = hero.getBoundingClientRect();
    W = Math.max(240, Math.round(hero.clientWidth || r.width || 320));
    H = Math.max(220, Math.round(hero.clientHeight || r.height || 420));
    /* the backdrop is a soft, slow picture behind the headline: at 1.5x it looks
       the same and paints a third fewer pixels than at a phone's full 2x */
    dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    horizon = Math.round(H * (W < 700 ? 0.64 : 0.60));
    mr = Math.max(28, Math.min(W * 0.1, 68));
    fadeTop = ctx.createLinearGradient(0, 0, 0, Math.min(72, H * 0.12));
    fadeTop.addColorStop(0, 'rgba(10,10,12,.95)');
    fadeTop.addColorStop(0.6, 'rgba(10,10,12,.34)');
    fadeTop.addColorStop(1, 'rgba(10,10,12,0)');
    fadeBot = ctx.createLinearGradient(0, H - Math.min(90, H * 0.16), 0, H);
    fadeBot.addColorStop(0, 'rgba(10,10,12,0)');
    fadeBot.addColorStop(1, 'rgba(10,10,12,.96)');
    stars = buildStars(dpr);
    buildEarthBall(Math.min(dpr, lowPower ? 1 : 1.5));
    sky.baked = { x: SUN.x, y: SUN.y, z: SUN.z };
    clouds = null;
    cOffset = 0;
    renderClouds(dpr);
  };

  /* the sky over the reader's place at this moment: the Sun's and Moon's real
     height and bearing, the Moon's phase, and the colours the sky takes then */
  const refreshSky = () => {
    const ms = Date.now();
    const jd = jdOf(ms);
    const d = jd - J2000;
    const s = sunPos(d), m = moonPos(d);
    const sp = inSky(s.ra, s.dec, place.lat, place.lon, jd);
    const mp = inSky(m.ra, m.dec, place.lat, place.lon, jd);
    sky.sunAlt = sp.alt;
    sky.sunAz = sp.az;
    sky.moonAlt = mp.alt;
    sky.moonAz = mp.az;
    const el = norm360(m.lon - s.lon);
    const cosSep = Math.max(-1, Math.min(1, Math.cos(m.lat * RAD) * Math.cos(el * RAD)));
    sky.k = 0.5 * (1 - cosSep);
    sky.waxing = el < 180;
    /* day and night from the Sun's real height: the sky is blue while it is up,
       the stars come out as it sinks, and the horizon burns warm through the
       minutes around sunrise and sunset */
    sky.day = smooth(-6, 12, sp.alt);
    sky.night = 1 - smooth(-13, -1, sp.alt);
    sky.warm = Math.exp(-Math.pow(sp.alt / 9, 2));
    const w = sky.warm;
    sky.top = rgbOf([mixTo(1, 8, sky.day, 6 * w), mixTo(2, 30, sky.day, 2 * w), mixTo(10, 66, sky.day)]);
    sky.mid = rgbOf([mixTo(4, 18, sky.day, 22 * w), mixTo(10, 56, sky.day, 6 * w), mixTo(23, 104, sky.day)]);
    sky.bot = rgbOf([mixTo(8, 56, sky.day, 150 * w), mixTo(23, 104, sky.day, 56 * w), mixTo(38, 152, sky.day)]);
    aimSun(sp.alt, sp.az);
    /* the Earth's baked lighting follows the Sun: bake it again once the Sun has
       moved a few degrees, which is about a quarter of an hour of real time */
    const b = sky.baked;
    if (earth && (!b || (SUN.x * b.x + SUN.y * b.y + SUN.z * b.z) < 0.9975)) {
      sky.baked = { x: SUN.x, y: SUN.y, z: SUN.z };
      buildEarthBall(Math.min(dpr, lowPower ? 1 : 1.5));
      clouds = null;
      renderClouds(dpr);
    }
  };

  /* the Moon's pass across the hero: it comes up from behind the Earth's limb on
     the right, climbs to the top of the sky and goes back down behind the limb a
     little to the left. Both ends are under the limb, so a pass finishes where
     the next one starts and the Moon never jumps or runs off the edge */
  const moonAt = (t) => {
    const u = ((t % ORBIT_MS) + ORBIT_MS) % ORBIT_MS / ORBIT_MS;
    const top = H * 0.14;
    const edge = Math.max(4, W * 0.03);
    const xr = Math.min(W - mr - edge, W / 2 + eR * 0.72);
    const xl = Math.max(xr - Math.max(W * 0.12, mr * 1.2), mr + 4);
    const x = xr + (xl - xr) * u;
    const limbY = (px) => {
      const dx = px - W / 2;
      return horizon + eR - Math.sqrt(Math.max(0, eR * eR - dx * dx));
    };
    /* the limb falls away from the middle of the Earth, so the Moon's outer edge
       needs the deepest start: it is then wholly under the surface at both ends */
    const outer = (px) => limbY(px + (px >= W / 2 ? mr : -mr));
    const y0 = Math.max(outer(xr), outer(xl)) + mr * 1.08;
    const y = y0 - (y0 - top) * Math.sin(Math.PI * u);
    /* how much of the disc has cleared the limb: 0 behind it, 1 well clear */
    const rise = clamp01((limbY(x) - y + mr) / (mr * 1.6));
    return { x: x, y: y, u: u, rise: rise };
  };

  /* a light direction that paints the Moon's real phase — full facing the
     reader, dark from behind, lit on the right while it grows and on the left
     as it shrinks, so the disc on screen matches the sky over the reader */
  const moonLight = (k) => {
    const ang = Math.acos(Math.max(-1, Math.min(1, 2 * k - 1)));
    const s = Math.sin(ang) * (sky.waxing ? 1 : -1);
    return unit3(s, -0.16 * Math.sin(ang), Math.cos(ang));
  };

  /* the aurora over the Earth's pole: thousands of fine curtains standing out
     from the dark side of the cap, brightest at their foot in the green of
     excited oxygen and fading up through teal into the red and violet of the
     thin air above. Each curtain is one soft ray drawn at the screen's own
     resolution — 1:1, never scaled — so the edges stay clean, and the whole
     oval drifts round the pole with bright patches and dark gaps between them */
  let aurSpr = null, aurSprW = 0, aurSprH = 0, aurSprSc = 1;
  const buildAuroraRay = () => {
    const sc = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(6, Math.round(eR * 0.05 * sc));
    const ch = Math.max(24, Math.round(eR * 0.3 * sc));
    if (aurSpr && aurSprW === cw && aurSprH === ch && aurSprSc === sc) return;
    aurSprW = cw;
    aurSprH = ch;
    aurSprSc = sc;
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const g = c.getContext('2d');
    /* the ray from its foot (bottom) up into space (top) */
    const vg = g.createLinearGradient(0, ch, 0, 0);
    vg.addColorStop(0, 'rgba(130,255,205,1)');
    vg.addColorStop(0.16, 'rgba(74,255,158,0.95)');
    vg.addColorStop(0.52, 'rgba(62,242,164,0.5)');
    vg.addColorStop(0.78, 'rgba(120,180,180,0.2)');
    vg.addColorStop(0.9, 'rgba(196,84,150,0.12)');
    vg.addColorStop(1, 'rgba(170,70,200,0)');
    g.fillStyle = vg;
    g.fillRect(0, 0, cw, ch);
    /* soft left and right edges so the curtains melt into one another */
    const hg = g.createLinearGradient(0, 0, cw, 0);
    hg.addColorStop(0, 'rgba(0,0,0,0)');
    hg.addColorStop(0.35, 'rgba(0,0,0,0.75)');
    hg.addColorStop(0.5, 'rgba(0,0,0,1)');
    hg.addColorStop(0.65, 'rgba(0,0,0,0.75)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = hg;
    g.fillRect(0, 0, cw, ch);
    aurSpr = c;
  };

  /* the aurora is drawn into a full-resolution canvas a few times a second and
     laid over the sky each frame, so the curtains keep moving while the frame
     cost stays one picture */
  let aurOff = null, aurOffCtx = null, aurOffW = 0, aurOffH = 0, aurT = -1;
  const drawAurora = (now) => {
    if (!earth || !eR) return;
    /* the lights only come out once it is properly dark where the reader is,
       and fade away again as the Sun comes up */
    const vis = sky.night;
    if (vis < 0.03) return;
    buildAuroraRay();
    const cx = W / 2, cy = horizon + eR, R = eR;
    const at = (a, rr) => ({ x: cx + Math.sin(a) * R * rr, y: cy - Math.cos(a) * R * rr });
    const sprW = aurSprW / aurSprSc, sprH = aurSprH / aurSprSc;
    const span = 1.34;
    const ow = Math.max(1, Math.round(W * dpr)), oh = Math.max(1, Math.round(H * dpr));
    if (!aurOff || aurOffW !== ow || aurOffH !== oh) {
      aurOff = document.createElement('canvas');
      aurOff.width = ow;
      aurOff.height = oh;
      aurOffCtx = aurOff.getContext('2d');
      aurOffW = ow;
      aurOffH = oh;
      aurT = -1;
    }
    if (aurT < 0 || now - aurT > 66) {
      aurT = now;
      const g = aurOffCtx;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, ow, oh);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalCompositeOperation = 'lighter';
      /* two ovals, the bright main one near the limb and a fainter one lower
         down, the way a display often comes in more than one band */
      for (let layer = 0; layer < 2; layer += 1) {
        const rho0 = layer === 0 ? 0.94 : 0.865;
        const gain = layer === 0 ? 1 : 0.5;
        const steps = layer === 0 ? (lowPower ? 96 : 150) : (lowPower ? 52 : 84);
        const da = (2 * span) / steps;
        for (let i = 0; i < steps; i += 1) {
          const a = -span + da * (i + 0.5);
          const b = at(a, rho0 + 0.005 * Math.sin(a * 5 + now * 0.0002 + layer));
          if (b.x < -sprW || b.x > W + sprW) continue;
          const dx = (b.x - cx) / R, dy = (b.y - cy) / R;
          const nz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
          const lit = Math.max(0, dx * SUN.x + dy * SUN.y + nz * SUN.z);
          const night = 1 - smooth(0, 0.26, lit);
          if (night < 0.03) continue;
          /* broad glowing patches separated by dark gaps */
          const patch = noise2(a * 3 + now * 0.00009 + 1.7 + layer * 2.1, 3.7 + layer, 5);
          const band = Math.pow(0.22 + 0.78 * patch, 1.7);
          if (band < 0.04) continue;
          /* each curtain its own height and its own flicker */
          const tall = noise2(a * 9 - now * 0.0006, 4.4, 21);
          const flick = noise2(a * 46 + now * 0.0011, 9.1 + layer, 13);
          const h = sprH * (0.34 + 0.66 * tall) * (0.45 + 0.55 * band) * (layer === 0 ? 1 : 0.72);
          const alpha = Math.min(1, night * band * gain * (0.4 + 0.6 * flick) * 0.85 * vis);
          if (alpha < 0.02 || h < 2) continue;
          g.save();
          g.translate(b.x, b.y);
          g.rotate(a);
          g.globalAlpha = alpha;
          g.drawImage(aurSpr, -sprW / 2, -h, sprW, h);
          g.restore();
        }
      }
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(aurOff, 0, 0, W, H);
    ctx.restore();
  };

  const paint = (t, now) => {
    ctx.clearRect(0, 0, W, H);
    /* the sky, night to day with the Sun's real height: the top of the hero is
       the sky overhead and the warm colour sits down on the horizon */
    const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    skyGrad.addColorStop(0, sky.top);
    skyGrad.addColorStop(0.45, sky.mid);
    skyGrad.addColorStop(1, sky.bot);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);
    /* stars and the Milky Way: out only while the Sun is down */
    if (stars) {
      ctx.globalAlpha = sky.night;
      ctx.drawImage(stars, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    /* the brightest stars twinkle slowly */
    if (twinkles.length && sky.night > 0.03) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < twinkles.length; i += 1) {
        const w = twinkles[i];
        const a = (0.28 + 0.36 * Math.sin(now * 0.001 * w.sp + w.ph)) * sky.night;
        ctx.fillStyle = 'rgba(220,232,255,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.r, 0, 6.2832);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    /* the Sun, where it really is: up in the east (the right side) at sunrise,
       high over the middle around noon, down to the west (the left) at sunset */
    const sunR = mr * 0.38;
    const sunX = W / 2 + Math.cos(sky.sunAlt * RAD) * Math.sin(sky.sunAz * RAD) * W * 0.44;
    const sunY = horizon - Math.sin(sky.sunAlt * RAD) * Math.max(40, horizon - Math.max(26, H * 0.06));
    if (sky.warm > 0.02) {
      /* the glow of the low Sun: a flattened pool of warm light lying along the
         horizon, not a circle washing over the whole sky */
      const gy = horizon + 6;
      const gr = Math.max(150, W * 0.5);
      ctx.save();
      ctx.translate(sunX, gy);
      ctx.scale(1, 0.34);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, gr);
      glow.addColorStop(0, 'rgba(255,176,92,' + (0.62 * sky.warm).toFixed(3) + ')');
      glow.addColorStop(0.4, 'rgba(255,120,96,' + (0.26 * sky.warm).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(255,96,120,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, gr, 0, 6.2832);
      ctx.fill();
      ctx.restore();
    }
    if (sky.sunAlt > -0.8) {
      renderSun(Math.max(sunR * 2, Math.min(W - sunR * 2, sunX)), Math.max(sunR * 2, sunY), t);
    }
    /* the space station on its pass, and the booster flying and coming home */
    drawStation(t, stationAt(t));
    drawRocket(t);
    /* the Moon where it really is in the reader's sky at this moment, lit to
       tonight's real phase: a thin crescent near the Sun, full on the far side
       from it, and below the horizon when it has set */
    if (sky.moonAlt > -1.2) {
      const mx = Math.max(mr + 4, Math.min(W - mr - 4,
        W / 2 + Math.cos(sky.moonAlt * RAD) * Math.sin(sky.moonAz * RAD) * W * 0.44));
      const my = horizon - Math.sin(sky.moonAlt * RAD) * Math.max(40, horizon - (mr * 1.4 + 18));
      const moonA = smooth(-1.2, 2.4, sky.moonAlt) * (0.15 + 0.85 * Math.sqrt(sky.k)) * (1 - 0.32 * sky.day);
      ctx.save();
      ctx.translate(mx, my);
      ctx.globalAlpha = moonA;
      const glow = ctx.createRadialGradient(0, 0, mr * 0.9, 0, 0, mr * 2.4);
      glow.addColorStop(0, 'rgba(190,214,255,' + (0.18 * sky.k).toFixed(3) + ')');
      glow.addColorStop(0.5, 'rgba(170,200,255,' + (0.06 * sky.k).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(160,190,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, mr * 2.4, 0, 6.2832);
      ctx.fill();
      ctx.restore();
      const spin = 0.115 * Math.sin(sky.moonAlt * 1.1);
      const tilt = 0.065 * Math.sin(sky.moonAz * 0.9);
      ctx.save();
      ctx.globalAlpha = moonA;
      renderMoon(mx, my, spin, tilt, moonLight(sky.k));
      ctx.restore();
    }
    /* the Earth covers the Moon and the Sun when they set behind the limb */
    if (earth) ctx.drawImage(earth, 0, earthTop, W, H - earthTop);
    if (clouds) ctx.drawImage(clouds, 0, horizon - 6, W, H - horizon + 10);
    /* the aurora over the night side of the pole */
    drawAurora(now);
    /* blend into the page above and below */
    ctx.fillStyle = fadeTop;
    ctx.fillRect(0, 0, W, Math.min(72, H * 0.12));
    ctx.fillStyle = fadeBot;
    ctx.fillRect(0, H - Math.min(90, H * 0.16), W, Math.min(90, H * 0.16));
  };

  /* ---- running, paused off-screen and for reduced motion ---- */
  let raf = 0, running = false, onScreen = true, t0 = 0, last = 0, lastCloud = 0, lastTurn = 0;

  const still = () => {
    /* one true frame for the moment, with no motion at all */
    paint(0, performance.now());
  };

  const frame = (now) => {
    if (!running) return;
    raf = window.requestAnimationFrame(frame);
    if (!onScreen || document.hidden) return;
    if (now - last < (lowPower ? 42 : 32)) return;
    last = now;
    /* the loop opens with the Moon already up near the Earth and the rocket lifting off */
    const t = performance.now() - t0;
    /* the Earth turns slowly in view, and the clouds drift faster over it */
    if (now - lastTurn > (lowPower ? 420 : 190)) {
      lastTurn = now;
      eRotU += lowPower ? 0.34 : 0.25;
      if (eRotU >= EW) eRotU -= EW;
      turnEarth(eRotU);
    }
    /* clouds creep across the Earth, a little slower on the smallest phones */
    if (now - lastCloud > (lowPower ? 520 : 150)) {
      lastCloud = now;
      cOffset += lowPower ? 0.7 : 0.36;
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
      /* only a real change of size is worth a new Earth and new stars: a nudge of
         the hero's box (a card above it changing height) keeps the picture */
      const r = hero.getBoundingClientRect();
      const w = Math.max(240, Math.round(hero.clientWidth || r.width || 320));
      const h = Math.max(220, Math.round(hero.clientHeight || r.height || 420));
      const d = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.5);
      if (w === W && h === H && d === dpr) return;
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
  const onVis = () => { if (!document.hidden && onScreen) { last = 0; refreshSky(); if (!running) still(); } };
  document.addEventListener('visibilitychange', onVis);
  if (motionQuery) {
    const onMotion = () => { if (motionQuery.matches) { stop(); still(); } else start(); };
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotion);
    else if (motionQuery.addListener) motionQuery.addListener(onMotion);
  }

  let buildDone = false;
  const askLocation = (done) => {
    if (!navigator.geolocation) { if (done) done(false); return; }
    navigator.geolocation.getCurrentPosition((p) => {
      setPlace(p.coords.latitude.toFixed(3), p.coords.longitude.toFixed(3));
      sky.baked = null;
      refreshSky();
      if (!running) still();
      if (done) done(true);
    }, () => { if (done) done(false); }, { timeout: 10000, maximumAge: 600000 });
  };
  const boot = () => {
    if (buildDone) return;
    buildDone = true;
    buildMoon();
    buildEarth();
    pickView();
    buildSprites();
    size();
    refreshSky();
    canvas.classList.add('is-ready');
    if (motionQuery && motionQuery.matches) still(); else start();
    /* the sky is worked out again every half minute, so the day turns to night
       and back on its own while the page is open */
    window.setInterval(() => {
      refreshSky();
      if (!running) still();
    }, 30000);
    /* an exact sky for the reader's own place: asked for only when they tap the
       button, or silently when the browser has already been allowed */
    const locBtn = document.getElementById('sky-loc');
    if (locBtn) {
      if (savedPlace()) {
        locBtn.hidden = true;
      } else {
        locBtn.hidden = false;
        locBtn.addEventListener('click', () => {
          locBtn.disabled = true;
          locBtn.textContent = 'Finding your sky…';
          askLocation((ok) => {
            if (ok) { locBtn.hidden = true; return; }
            locBtn.disabled = false;
            locBtn.textContent = 'Location blocked — using your timezone';
          });
        });
      }
    }
    if (!savedPlace() && navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'geolocation' }).then((st) => {
        if (st.state !== 'granted') return;
        askLocation((ok) => { if (ok && locBtn) locBtn.hidden = true; });
      }).catch(() => { /* no permission query: the button stays */ });
    }
  };
  if (window.requestIdleCallback) window.requestIdleCallback(boot, { timeout: 900 });
  else window.setTimeout(boot, 60);
})();
