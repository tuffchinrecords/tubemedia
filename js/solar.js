/* Tube Media Sky — 3D solar system: Keplerian orbits, moons, live physics. No dependencies. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const D2R = Math.PI / 180;
  const rad = (d) => d * D2R;
  const track = (tool) => {
    if (typeof window.gtag === 'function') {
      try { window.gtag('event', 'tool_use', { tool: tool, page_path: location.pathname }); } catch (e) { /* ignore */ }
    }
  };

  /* AU per day at 1 AU: sqrt(GM_sun / 1 AU) in AU/day, squared = Gaussian constant */
  const GM_SUN = 0.0002959122082855911;      /* AU^3 / day^2 */
  const AU_KM = 149597870.7;
  const AU_PER_DAY_KM_S = 1731.456;          /* 1 AU/day in km/s */
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const daysSinceJ2000 = (ms) => (ms - J2000) / 86400000;

  /* Orbital elements: epoch J2000, rates per Julian century (E. M. Standish, JPL) */
  const PLANETS = [
    {
      key: 'mercury', name: 'Mercury', type: 'Terrestrial planet',
      el: { a: 0.38709927, e: 0.20563593, i: 7.00497902, L: 252.25032350, peri: 77.45779628, node: 48.33076593,
        da: 0.00000037, de: 0.00001906, di: -0.00594749, dL: 149472.67411175, dperi: 0.16047689, dnode: -0.12534081 },
      r: 3.2, km: 2439.7, rotH: 1407.6, obliq: 0.034, vMean: 47.36, kind: 'rocky', c: ['#f2e8d6', '#b9a88e', '#4a4036'],
      note: 'The smallest planet and the closest to the Sun. Its orbit is the most eccentric of the eight: 0.307 AU at perihelion, 0.467 AU at aphelion.',
      phys: { diameter: '4,879 km', mass: '3.30 × 10²³ kg (0.055 Earths)', gravity: '3.7 m/s²', day: '58.6 Earth days', tilt: '0.03°', temp: '−173 °C to 427 °C', air: 'almost none — trace sodium and oxygen', moons: '0' }
    },
    {
      key: 'venus', name: 'Venus', type: 'Terrestrial planet',
      el: { a: 0.72333566, e: 0.00677672, i: 3.39467605, L: 181.97909950, peri: 131.60246718, node: 76.67984255,
        da: 0.00000390, de: -0.00004107, di: -0.00078890, dL: 58517.81538729, dperi: 0.00268329, dnode: -0.27769418 },
      r: 5.2, km: 6051.8, rotH: -5832.5, obliq: 177.36, vMean: 35.02, kind: 'rocky', c: ['#fff0c9', '#ddb06a', '#6d5128'],
      note: 'The hottest planet: a carbon-dioxide atmosphere with clouds of sulphuric acid traps heat at about 464 °C. It turns backwards, slower than it orbits.',
      phys: { diameter: '12,104 km', mass: '4.87 × 10²⁴ kg (0.815 Earths)', gravity: '8.9 m/s²', day: '243 Earth days (retrograde)', tilt: '177.4°', temp: '464 °C average', air: '96.5% CO₂, 3.5% N₂, sulphuric-acid clouds', moons: '0' }
    },
    {
      key: 'earth', name: 'Earth', type: 'Terrestrial planet · our home',
      el: { a: 1.00000261, e: 0.01671123, i: -0.00001531, L: 100.46457166, peri: 102.93768193, node: 0,
        da: 0.00000562, de: -0.00004392, di: -0.01294668, dL: 35999.37244981, dperi: 0.32327364, dnode: 0 },
      r: 5.4, km: 6378.1, rotH: 23.9345, obliq: 23.4393, vMean: 29.78, kind: 'rocky', c: ['#bfeaff', '#2b7fd4', '#0b2a55'],
      note: 'The only planet known to have life and liquid water on its surface. Its orbit is almost circular (e = 0.017), so the seasons come from its 23.4° tilt, not from distance.',
      phys: { diameter: '12,742 km', mass: '5.97 × 10²⁴ kg', gravity: '9.81 m/s²', day: '23 h 56 min', tilt: '23.44°', temp: '−89 °C to 58 °C (15 °C average)', air: '78% N₂, 21% O₂, 1% argon and CO₂', moons: '1' }
    },
    {
      key: 'mars', name: 'Mars', type: 'Terrestrial planet',
      el: { a: 1.52371034, e: 0.09339410, i: 1.84969142, L: -4.55343205, peri: -23.94362959, node: 49.55953891,
        da: 0.00001847, de: 0.00007882, di: -0.00813131, dL: 19140.30268499, dperi: 0.44441088, dnode: -0.29257343 },
      r: 4.2, km: 3396.2, rotH: 24.6229, obliq: 25.19, vMean: 24.07, kind: 'rocky', c: ['#ffc48f', '#c2552d', '#4c1e10'],
      note: 'A cold desert with the tallest volcano in the solar system (Olympus Mons, about 22 km) and a canyon 4,000 km long. Its thin air is 95% carbon dioxide.',
      phys: { diameter: '6,779 km', mass: '6.42 × 10²³ kg (0.107 Earths)', gravity: '3.71 m/s²', day: '24 h 37 min', tilt: '25.19°', temp: '−143 °C to 35 °C (−65 °C average)', air: '95% CO₂, 2.6% N₂, 1.9% argon', moons: '2' }
    },
    {
      key: 'jupiter', name: 'Jupiter', type: 'Gas giant',
      el: { a: 5.20288700, e: 0.04838624, i: 1.30439695, L: 34.39644051, peri: 14.72847983, node: 100.47390909,
        da: -0.00011607, de: -0.00013253, di: -0.00183714, dL: 3034.74612775, dperi: 0.21252668, dnode: 0.20469106 },
      r: 12.4, km: 71492, rotH: 9.925, obliq: 3.13, vMean: 13.06, kind: 'gas', c: ['#f7e3c0', '#c58a52', '#54341a'],
      note: 'More massive than all the other planets together. The Great Red Spot is a storm wider than Earth, and the planet radiates more heat than it receives from the Sun.',
      phys: { diameter: '139,820 km (11 Earths)', mass: '1.90 × 10²⁷ kg (318 Earths)', gravity: '24.8 m/s²', day: '9 h 56 min', tilt: '3.13°', temp: '−110 °C at the cloud tops', air: '90% H₂, 10% He, traces of methane and ammonia', moons: '95+' }
    },
    {
      key: 'saturn', name: 'Saturn', type: 'Gas giant',
      el: { a: 9.53667594, e: 0.05386179, i: 2.48599187, L: 49.95424423, peri: 92.59887831, node: 113.66242448,
        da: -0.00125060, de: -0.00050991, di: 0.00193609, dL: 1222.49362201, dperi: -0.41897216, dnode: -0.28867794 },
      r: 10.4, km: 60268, rotH: 10.656, obliq: 26.73, vMean: 9.68, kind: 'gas', ring: true, c: ['#fff2cc', '#d8b877', '#5f4c2a'],
      note: 'Its rings are billions of pieces of ice and rock, most of them from a few centimetres to a few metres across, spread about 280,000 km wide but only tens of metres thick.',
      phys: { diameter: '116,460 km (9.1 Earths)', mass: '5.68 × 10²⁶ kg (95 Earths)', gravity: '10.4 m/s²', day: '10 h 34 min', tilt: '26.73°', temp: '−140 °C at the cloud tops', air: '96% H₂, 3% He, traces of methane', moons: '140+' }
    },
    {
      key: 'uranus', name: 'Uranus', type: 'Ice giant',
      el: { a: 19.18916464, e: 0.04725744, i: 0.77263783, L: 313.23810451, peri: 170.95427630, node: 74.01692503,
        da: -0.00196176, de: -0.00004397, di: -0.00242939, dL: 428.48202785, dperi: 0.40805281, dnode: 0.04240589 },
      r: 7.4, km: 25559, rotH: -17.24, obliq: 97.77, vMean: 6.80, kind: 'ice', c: ['#dcffff', '#79d6e0', '#24505c'],
      note: 'It orbits on its side, tilted 98°, so each pole gets 42 years of sunlight and 42 years of night. Its blue-green colour comes from methane in the atmosphere.',
      phys: { diameter: '50,724 km (4 Earths)', mass: '8.68 × 10²⁵ kg (14.5 Earths)', gravity: '8.7 m/s²', day: '17 h 14 min (retrograde)', tilt: '97.77°', temp: '−195 °C average', air: '83% H₂, 15% He, 2% methane', moons: '28' }
    },
    {
      key: 'neptune', name: 'Neptune', type: 'Ice giant',
      el: { a: 30.06992276, e: 0.00859048, i: 1.77004347, L: -55.12002969, peri: 44.96476227, node: 131.78422574,
        da: 0.00026291, de: 0.00005105, di: 0.00035372, dL: 218.45945325, dperi: -0.32241464, dnode: -0.00508664 },
      r: 7.2, km: 24764, rotH: 16.11, obliq: 28.32, vMean: 5.43, kind: 'ice', c: ['#cbdcff', '#3c5ed4', '#131f5c'],
      note: 'The farthest planet and the windiest: winds reach about 2,000 km/h. It was found by mathematics in 1846, from the wobble it caused in the orbit of Uranus.',
      phys: { diameter: '49,244 km (3.9 Earths)', mass: '1.02 × 10²⁶ kg (17 Earths)', gravity: '11.2 m/s²', day: '16 h 6 min', tilt: '28.32°', temp: '−200 °C average', air: '80% H₂, 19% He, 1.5% methane', moons: '16' }
    }
  ];

  /* Moons: real semi-major axis (aKm), sidereal period in days (negative =
     retrograde), mean radius (Rkm) and the inclination of the orbit plane
     to the ecliptic, which for most moons follows the parent's equator. */
  const MOONS = {
    earth: [
      { name: 'Moon', aKm: 384400, period: 27.3217, Rkm: 1737.4, inc: 5.145, c: '#d9d5c9', dia: '3,474 km', note: 'Formed from debris after a giant impact. It makes our tides and is drifting away by about 3.8 cm a year.' }
    ],
    mars: [
      { name: 'Phobos', aKm: 9376, period: 0.31891, Rkm: 11.27, inc: 25.2, c: '#a89a86', dia: '22.5 km', note: 'Orbits faster than Mars turns, rising in the west and setting in the east, and will break up in tens of millions of years.' },
      { name: 'Deimos', aKm: 23463, period: 1.26244, Rkm: 6.2, inc: 25.2, c: '#9a8f7e', dia: '12.4 km', note: 'A small, smooth-looking lump of rock, probably a captured asteroid.' }
    ],
    jupiter: [
      { name: 'Io', aKm: 421700, period: 1.769, Rkm: 1821.6, inc: 3.13, c: '#f2e07a', dia: '3,643 km', note: 'The most volcanically active body in the solar system, heated by tides from Jupiter.' },
      { name: 'Europa', aKm: 671034, period: 3.551, Rkm: 1560.8, inc: 3.13, c: '#eae5d8', dia: '3,122 km', note: 'An ice shell over a salty ocean — one of the best places to look for life beyond Earth.' },
      { name: 'Ganymede', aKm: 1070412, period: 7.155, Rkm: 2634.1, inc: 3.13, c: '#bdb5a4', dia: '5,268 km', note: 'The largest moon in the solar system, bigger than Mercury, and the only one with its own magnetic field.' },
      { name: 'Callisto', aKm: 1882709, period: 16.689, Rkm: 2410.3, inc: 3.13, c: '#8f8679', dia: '4,821 km', note: 'One of the most heavily cratered surfaces known — an ancient record of impacts.' }
    ],
    saturn: [
      { name: 'Enceladus', aKm: 238042, period: 1.370, Rkm: 252.1, inc: 26.73, c: '#f4f8f9', dia: '504 km', note: 'Its south pole shoots plumes of water ice into space — the source of Saturn’s E ring.' },
      { name: 'Rhea', aKm: 527108, period: 4.518, Rkm: 763.8, inc: 26.73, c: '#ddd9cf', dia: '1,527 km', note: 'An icy moon with a thin atmosphere of oxygen and carbon dioxide.' },
      { name: 'Titan', aKm: 1221870, period: 15.945, Rkm: 2574.7, inc: 26.73, c: '#e2b46a', dia: '5,150 km', note: 'The only moon with a thick atmosphere, and the only place besides Earth with rivers, rain and seas — of liquid methane.' }
    ],
    uranus: [
      { name: 'Titania', aKm: 435910, period: 8.706, Rkm: 788.4, inc: 97.77, c: '#d6d3ca', dia: '1,578 km', note: 'The largest moon of Uranus, scarred by huge canyons, orbiting in the planet’s tipped-over equatorial plane.' },
      { name: 'Oberon', aKm: 583520, period: 13.463, Rkm: 761.4, inc: 97.77, c: '#cfcbc0', dia: '1,523 km', note: 'The outermost big moon of Uranus; its dark surface is pitted with craters.' }
    ],
    neptune: [
      { name: 'Triton', aKm: 354759, period: -5.877, Rkm: 1353.4, inc: 157, c: '#d8e2e8', dia: '2,707 km', note: 'Orbits backwards — likely a captured Kuiper Belt object — and has nitrogen geysers.' }
    ]
  };

  const SUN = {
    key: 'sun', name: 'Sun', type: 'Star · G2V', km: 696340, rotH: 609.12, obliq: 7.25,
    note: 'The star at the centre of the solar system holds 99.86% of its mass. It fuses about 600 million tonnes of hydrogen every second, and the light you see left it 8 minutes ago.',
    phys: { diameter: '1,392,700 km (109 Earths)', mass: '1.989 × 10³⁰ kg (333,000 Earths)', surface: '5,505 °C', core: 'about 15 million °C', age: '4.6 billion years', composition: '73% hydrogen, 25% helium', rotation: '25 days at the equator' }
  };

  const initSolar = () => {
    const stage = $('#ss-stage');
    const canvas = $('#ss-canvas');
    if (!stage || !canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const SPEED_IN = $('#ss-speed');
    const SPEED_OUT = $('#ss-speed-out');
    const DATE_IN = $('#ss-date-input');
    const DATE_OUT = $('#ss-date');
    const NOW_BTN = $('#ss-now');
    const RESET_BTN = $('#ss-reset');
    const ORBITS_IN = $('#ss-orbits');
    const MOONS_IN = $('#ss-moons');
    const LABELS_IN = $('#ss-labels');
    const SCALE_IN = $('#ss-scale');
    const PICK = $('#ss-pick');
    const F_NAME = $('#ss-fname');
    const F_TYPE = $('#ss-ftype');
    const F_NOTE = $('#ss-fnote');
    const F_LIVE = $('#ss-live');
    const F_PHYS = $('#ss-phys');
    const ANNOUNCE = $('#ss-announce');

    const view = { yaw: -0.7, pitch: 1.0, dist: 300, sel: 'earth', target: { x: 0, y: 0, z: 0 } };
    let W = 0, H = 0, focal = 400;
    let speed = SPEED_IN ? clamp(Number(SPEED_IN.value) || 0, -20, 20) : 0.25;
    let orbitsOn = !ORBITS_IN || ORBITS_IN.checked;
    let moonsOn = !MOONS_IN || MOONS_IN.checked;
    let labelsOn = !LABELS_IN || LABELS_IN.checked;
    let trueScale = !!(SCALE_IN && SCALE_IN.checked);
    let tDays = daysSinceJ2000(Date.now());
    let lastT = 0;
    let running = false;
    let raf = 0;
    const stars = [];
    const nebula = [];
    const spots = {};

    /* ---------- star field and surface detail ---------- */
    let seed = 20260101;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 760; i += 1) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = 1500;
      const warm = rnd();
      const big = rnd();
      stars.push({
        x: Math.cos(th) * s * r, y: u * r, z: Math.sin(th) * s * r,
        a: 0.16 + rnd() * 0.62,
        r: big > 0.965 ? 1.3 + rnd() * 0.9 : 0.3 + rnd() * 0.7,
        c: warm > 0.9 ? '#ffd7a6' : warm < 0.14 ? '#b9d2ff' : warm > 0.5 ? '#f2f5ff' : '#e2e9ff',
        tw: rnd() * Math.PI * 2
      });
    }
    /* the Milky Way: a faint band of dust across the sky, and a few soft glows */
    for (let i = 0; i < 220; i += 1) {
      const th = rnd() * Math.PI * 2;
      const spread = (rnd() + rnd() + rnd() - 1.5) * 0.11;
      const r = 1450;
      nebula.push({
        x: Math.cos(th) * r,
        y: spread * r,
        z: Math.sin(th) * r * 0.28 + spread * r * 0.9,
        a: 0.02 + rnd() * 0.045,
        r: 2 + rnd() * 4,
        dust: true
      });
    }
    for (let i = 0; i < 6; i += 1) {
      const th = rnd() * Math.PI * 2;
      nebula.push({ x: Math.cos(th) * 1450, y: (rnd() - 0.5) * 0.18 * 1450, z: Math.sin(th) * 1450, a: 0.03 + rnd() * 0.035, r: 170 + rnd() * 190, dust: false });
    }
    PLANETS.forEach((b) => {
      const list = [];
      if (b.key === 'jupiter') {
        /* the Great Red Spot: 22° south, drifting round with the planet */
        list.push({ lat: rad(-22), lon: 1.1, r: 0.3, a: 0, c: 'rgba(196,86,52,.6)' });
      } else if (b.kind === 'rocky' && b.key !== 'earth') {
        for (let i = 0; i < 9; i += 1) {
          list.push({
            lat: (rnd() - 0.5) * 2.2,
            lon: rnd() * Math.PI * 2,
            r: 0.12 + rnd() * 0.3,
            a: rnd() * Math.PI,
            c: 'rgba(0,0,0,.18)'
          });
        }
      }
      spots[b.key] = list;
    });

    /* Earth's continents: soft blobs at real latitudes and longitudes so the
       land turns with the planet — Africa, the Americas, Europe, Asia, Australia.
       rx and ry are half-widths in degrees. */
    const LAND = [
      { lon: 12, lat: 26, rx: 18, ry: 8, c: 'sand' }, { lon: -4, lat: 10, rx: 12, ry: 8 },
      { lon: 20, lat: 0, rx: 12, ry: 11 }, { lon: 38, lat: -2, rx: 7, ry: 12 }, { lon: 24, lat: -25, rx: 9, ry: 8 },
      { lon: 47, lat: -20, rx: 2.5, ry: 5 },
      { lon: 8, lat: 49, rx: 12, ry: 6 }, { lon: 16, lat: 63, rx: 5, ry: 6 }, { lon: -4, lat: 40, rx: 4, ry: 3.5 },
      { lon: 14, lat: 42, rx: 4, ry: 3 }, { lon: -2, lat: 54, rx: 2, ry: 3 }, { lon: 30, lat: 52, rx: 12, ry: 7 },
      { lon: 50, lat: 40, rx: 12, ry: 8 }, { lon: 45, lat: 27, rx: 9, ry: 8 }, { lon: 78, lat: 21, rx: 7, ry: 9 },
      { lon: 75, lat: 48, rx: 18, ry: 8 }, { lon: 100, lat: 62, rx: 30, ry: 9 }, { lon: 105, lat: 32, rx: 14, ry: 10 },
      { lon: 104, lat: 14, rx: 7, ry: 8 }, { lon: 138, lat: 36, rx: 2, ry: 5 }, { lon: 118, lat: -2, rx: 12, ry: 3 },
      { lon: -105, lat: 58, rx: 22, ry: 8 }, { lon: -98, lat: 40, rx: 18, ry: 9 }, { lon: -150, lat: 63, rx: 8, ry: 5 },
      { lon: -102, lat: 22, rx: 6, ry: 5 }, { lon: -42, lat: 72, rx: 7, ry: 5 }, { lon: -86, lat: 14, rx: 5, ry: 3 },
      { lon: -81, lat: 27, rx: 2, ry: 4 },
      { lon: -65, lat: 2, rx: 11, ry: 8 }, { lon: -48, lat: -14, rx: 13, ry: 10 }, { lon: -70, lat: -28, rx: 4, ry: 14 },
      { lon: -64, lat: -36, rx: 6, ry: 6 },
      { lon: 133, lat: -25, rx: 14, ry: 7, c: 'sand' }, { lon: 147, lat: -25, rx: 4, ry: 6 }, { lon: 173, lat: -42, rx: 2, ry: 4 },
      { lon: 142, lat: -5, rx: 4, ry: 2.5 }
    ];
    /* band palettes for the gas and ice giants, north to south */
    const BAND_COLORS = {
      jupiter: ['rgba(255,240,214,.22)', 'rgba(122,74,42,.28)', 'rgba(250,214,168,.18)', 'rgba(150,90,54,.22)', 'rgba(255,232,196,.16)', 'rgba(96,60,36,.24)'],
      saturn: ['rgba(255,248,214,.18)', 'rgba(206,172,110,.16)', 'rgba(250,230,180,.14)', 'rgba(170,140,86,.14)'],
      uranus: ['rgba(220,255,255,.12)', 'rgba(70,160,180,.14)', 'rgba(200,245,250,.10)'],
      neptune: ['rgba(190,215,255,.12)', 'rgba(40,74,170,.16)', 'rgba(160,190,240,.10)']
    };

    /* ---------- maths ---------- */
    const kepler = (M, e) => {
      const m = ((M % 360) + 540) % 360 - 180;
      const mr = rad(m);
      let E = mr + e * Math.sin(mr);
      for (let i = 0; i < 7; i += 1) {
        const d = (E - e * Math.sin(E) - mr) / (1 - e * Math.cos(E));
        E -= d;
        if (Math.abs(d) < 1e-12) break;
      }
      return E;
    };

    const elementsAt = (b, days) => {
      const T = days / 36525;
      const el = b.el;
      const a = el.a + el.da * T;
      const e = clamp(el.e + el.de * T, 0.0001, 0.98);
      const i = rad(el.i + el.di * T);
      const L = el.L + el.dL * T;
      const peri = el.peri + el.dperi * T;
      const node = rad(el.node + el.dnode * T);
      return { a: a, e: e, i: i, L: L, peri: peri, node: node, M: L - peri, w: rad(peri) - node };
    };

    const orbitalPoint = (b, days, E) => {
      const el = elementsAt(b, days);
      const xp = el.a * (Math.cos(E) - el.e);
      const yp = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
      const cw = Math.cos(el.w), sw = Math.sin(el.w);
      const cn = Math.cos(el.node), sn = Math.sin(el.node);
      const ci = Math.cos(el.i), si = Math.sin(el.i);
      return {
        x: (cw * cn - sw * sn * ci) * xp + (-sw * cn - cw * sn * ci) * yp,
        y: (cw * sn + sw * cn * ci) * xp + (-sw * sn + cw * cn * ci) * yp,
        z: (sw * si) * xp + (cw * si) * yp,
        el: el
      };
    };

    const TAU_UNITS = 12;              /* world units per AU in the 1:1 scale */
    const scaleFor = (a) => (trueScale ? TAU_UNITS : (26 + 62 * Math.pow(a, 0.42)) / a);
    const radiusUnits = (km) => (km / AU_KM) * TAU_UNITS;
    const sunUnits = () => (trueScale ? radiusUnits(SUN.km) : 18);
    const sizeOf = (b) => (trueScale ? radiusUnits(b.km) : b.r * 1.45);
    /* Moon orbits: true in the 1:1 scale, log-compressed with distances otherwise,
       so the real order (Phobos to Callisto) is kept without losing inner moons. */
    const moonOrbitR = (m, b) => (trueScale
      ? radiusUnits(m.aKm)
      : Math.max(1.4, b.r * 1.45) * (1.55 + 0.85 * Math.log10(Math.max(1.2, m.aKm / b.km))));
    /* Moon radii: true in the 1:1 scale, true ratios to the planet with a floor
       so a small moon like Enceladus stays visible. */
    const moonUnits = (m, b) => (trueScale
      ? radiusUnits(m.Rkm)
      : Math.max(0.34, b.r * 1.45 * (m.Rkm / b.km)));
    const bodyUnits = (key) => {
      const parts = String(key || '').split(':');
      if (parts[0] === 'sun') return sunUnits();
      const planet = PLANETS.find((p) => p.key === parts[0]);
      if (!planet) return trueScale ? radiusUnits(6371) : 6;
      if (parts.length > 1 && MOONS[planet.key]) {
        const m = MOONS[planet.key].find((x) => x.name === parts[1]);
        if (m) return moonUnits(m, planet);
      }
      return sizeOf(planet);
    };
    const minDist = () => (trueScale ? Math.max(0.0006, bodyUnits(view.sel) * 1.9) : 60);
    const maxDist = () => (trueScale ? 4200 : 2200);
    const rgba = (hex, a) => {
      let h = String(hex || '#ffffff').replace('#', '');
      if (h.length === 3) h = h.split('').map((x) => x + x).join('');
      const n = parseInt(h, 16);
      return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    };

    const helio = (b, days) => {
      const el = elementsAt(b, days);
      const E = kepler(el.M, el.e);
      const p = orbitalPoint(b, days, E);
      const s = scaleFor(el.a);
      return {
        el: el,
        E: E,
        r: Math.hypot(p.x, p.y, p.z),
        ux: p.x,
        uy: p.y,
        uz: p.z,
        x: p.x * s,
        y: p.z * s,
        z: p.y * s
      };
    };

    const earthPlanet = PLANETS.find((p) => p.key === 'earth');

    const project = (x0, y0, z0) => {
      const x = x0 - view.target.x, y = y0 - view.target.y, z = z0 - view.target.z;
      const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      const depth = view.dist - z2;
      const near = Math.max(0.0005, view.dist * 0.02);
      const ok = depth > near;
      const s = Math.min(focal / Math.max(depth, near), 3e5);
      return { x: W / 2 + x1 * s, y: H / 2 - y2 * s, s: s, depth: depth, ok: ok };
    };

    /* the sky sits at infinity: only the camera's rotation moves it, so the
       stars stay put even when the 1:1 scale zooms in on one planet */
    const projectSky = (x0, y0, z0) => {
      const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
      const x1 = x0 * cy + z0 * sy;
      const z1 = -x0 * sy + z0 * cy;
      const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
      const y2 = y0 * cp - z1 * sp;
      const z2 = y0 * sp + z1 * cp;
      if (z2 > -40) return { x: 0, y: 0, s: 0, ok: false };
      const k = focal / (-z2);
      return { x: W / 2 + x1 * k, y: H / 2 - y2 * k, s: focal / 900, ok: true };
    };

    /* direction, in screen space, from a body to the Sun — taken from the 3D
       vector so the light stays right when the Sun is off screen or behind us */
    const lightAt = (x, y, z) => {
      const vx = -x, vy = -y, vz = -z;
      const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
      const x1 = vx * cy + vz * sy;
      const z1 = -vx * sy + vz * cy;
      const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
      const y2 = vy * cp - z1 * sp;
      const len = Math.hypot(x1, y2) || 1;
      return { x: x1 / len, y: -y2 / len };
    };

    const visViva = (r, a) => Math.sqrt(GM_SUN * (2 / Math.max(r, 0.0001) - 1 / a)) * AU_PER_DAY_KM_S;

    /* ---------- facts panel ---------- */
    const addRow = (list, label, value) => {
      if (!list) return;
      const li = document.createElement('li');
      const b = document.createElement('strong');
      b.textContent = label + ': ';
      li.appendChild(b);
      li.appendChild(document.createTextNode(value));
      list.appendChild(li);
    };

    const fmtRot = (h) => {
      const total = Math.round(Math.abs(h) * 3600);
      const hh = Math.floor(total / 3600);
      const mm = Math.floor((total % 3600) / 60);
      const ss = total % 60;
      let out = hh + ' h ' + mm + ' min';
      if (ss) out += ' ' + ss + ' s';
      return out + (h < 0 ? ' (retrograde)' : '');
    };
    const fmtKm = (km, d) => km.toLocaleString('en-US', { maximumFractionDigits: d == null ? 0 : d });

    const renderFacts = (announce) => {
      const key = view.sel || 'earth';
      const isMoon = key.indexOf(':') > -1;
      const parts = key.split(':');
      const planet = PLANETS.find((p) => p.key === parts[0]);
      const moon = isMoon && planet && MOONS[planet.key] ? MOONS[planet.key].find((m) => m.name === parts[1]) : null;
      const body = moon || planet || SUN;
      if (F_NAME) F_NAME.textContent = body.name;
      if (F_TYPE) F_TYPE.textContent = moon ? 'Moon of ' + planet.name : (planet ? planet.type : SUN.type);
      if (F_NOTE) F_NOTE.textContent = body.note || '';
      if (F_LIVE) F_LIVE.textContent = '';
      if (F_PHYS) F_PHYS.textContent = '';
      if (announce && ANNOUNCE) ANNOUNCE.textContent = body.name + ' selected — ' + (moon ? 'moon of ' + planet.name : (planet ? planet.type : SUN.type));

      if (moon && planet) {
        const parent = helio(planet, tDays);
        const pEl = elementsAt(planet, tDays);
        const cyc = Math.abs(moon.period);
        addRow(F_LIVE, 'Orbits', planet.name + ', once every ' + cyc.toFixed(2) + ' days' + (moon.period < 0 ? ' (retrograde)' : ''));
        addRow(F_LIVE, 'Orbital radius', moon.aKm.toLocaleString('en-US') + ' km · ' + (moon.aKm / planet.km).toFixed(1) + ' ' + planet.name + ' radii');
        addRow(F_LIVE, 'Orbital speed', ((2 * Math.PI * moon.aKm) / (cyc * 86400)).toFixed(2) + ' km/s');
        addRow(F_LIVE, 'Orbital inclination', moon.inc.toFixed(2) + '° to the ecliptic');
        addRow(F_LIVE, 'Parent distance from Sun', parent.r.toFixed(3) + ' AU · ' + (parent.r * AU_KM / 1e6).toFixed(1) + ' million km');
        addRow(F_LIVE, 'Parent period', (Math.pow(pEl.a, 1.5)).toFixed(2) + ' years');
        addRow(F_PHYS, 'Diameter', moon.dia);
        addRow(F_PHYS, 'Mean radius', fmtKm(moon.Rkm, 1) + ' km · ' + (moon.Rkm / planet.km * 100).toFixed(2) + '% of ' + planet.name + ' · ' + (moon.Rkm / AU_KM).toFixed(7) + ' AU');
        addRow(F_PHYS, 'Discovered', moon.name === 'Moon' ? 'known since prehistory' : moon.name === 'Titan' ? 'Christiaan Huygens, 1655' : moon.name === 'Triton' ? 'William Lassell, 1846' : 'telescope era (19th–20th century)');
        return;
      }

      if (!planet) {
        addRow(F_LIVE, 'Planets', '8 (Mercury to Neptune)');
        addRow(F_LIVE, 'Dwarf planets', 'Pluto, Ceres, Eris, Haumea, Makemake and more');
        addRow(F_LIVE, 'Light to Earth', '8 minutes 20 seconds');
        addRow(F_LIVE, 'Mass', SUN.phys.mass);
        addRow(F_LIVE, 'Sidereal rotation', fmtRot(SUN.rotH) + ' at the equator');
        addRow(F_LIVE, 'Obliquity', SUN.obliq.toFixed(2) + '°');
        addRow(F_LIVE, 'Equatorial radius', fmtKm(SUN.km) + ' km · ' + (SUN.km / AU_KM).toFixed(5) + ' AU');
        Object.keys(SUN.phys).forEach((k) => { if (k !== 'mass') addRow(F_PHYS, k.charAt(0).toUpperCase() + k.slice(1), SUN.phys[k]); });
        return;
      }

      const h = helio(planet, tDays);
      const el = h.el;
      const periodYears = Math.pow(el.a, 1.5);
      const periodDays = periodYears * 365.25;
      const M = ((el.M % 360) + 360) % 360;
      const daysToPeri = ((360 - M) % 360) / (360 / periodDays);
      const nu = 2 * Math.atan2(Math.sqrt(1 + el.e) * Math.sin(h.E / 2), Math.sqrt(1 - el.e) * Math.cos(h.E / 2)) / D2R;
      addRow(F_LIVE, 'Distance from Sun', h.r.toFixed(3) + ' AU · ' + (h.r * AU_KM / 1e6).toFixed(1) + ' million km');
      if (planet.key !== 'earth') {
        const ePos = helio(earthPlanet, tDays);
        const dx = h.ux - ePos.ux, dy = h.uy - ePos.uy, dz = h.uz - ePos.uz;
        const dEarth = Math.hypot(dx, dy, dz);
        addRow(F_LIVE, 'Distance from Earth', dEarth.toFixed(3) + ' AU · ' + (dEarth * AU_KM / 1e6).toFixed(1) + ' million km');
        const arcsec = 2 * Math.atan((planet.km / AU_KM) / dEarth) / D2R * 3600;
        addRow(F_LIVE, 'Apparent size from Earth', arcsec.toFixed(2) + '″ across');
        const denom = h.r * dEarth || 1;
        const cosPhase = clamp(((-h.ux) * (-dx) + (-h.uy) * (-dy) + (-h.uz) * (-dz)) / denom, -1, 1);
        const phase = Math.acos(cosPhase) / D2R;
        addRow(F_LIVE, 'Phase angle · lit', phase.toFixed(1) + '° · ' + ((1 + cosPhase) / 2 * 100).toFixed(0) + '%');
      }
      addRow(F_LIVE, 'Orbital speed', visViva(h.r, el.a).toFixed(2) + ' km/s (vis-viva)');
      addRow(F_LIVE, 'Mean orbital speed', planet.vMean.toFixed(2) + ' km/s');
      addRow(F_LIVE, 'Orbital period', periodYears.toFixed(2) + ' years (' + Math.round(periodDays).toLocaleString('en-US') + ' days, from Kepler’s third law)');
      addRow(F_LIVE, 'Eccentricity · inclination', el.e.toFixed(4) + ' · ' + (el.i / D2R).toFixed(2) + '°');
      addRow(F_LIVE, 'Perihelion · aphelion', (el.a * (1 - el.e)).toFixed(3) + ' · ' + (el.a * (1 + el.e)).toFixed(3) + ' AU');
      addRow(F_LIVE, 'Mean · true anomaly', M.toFixed(1) + '° · ' + (((nu % 360) + 360) % 360).toFixed(1) + '°');
      addRow(F_LIVE, 'Next perihelion', Math.round(daysToPeri) + ' days');
      addRow(F_LIVE, 'Sunlight travel time', (h.r * 499.005 / 60).toFixed(1) + ' minutes');
      addRow(F_LIVE, 'Sidereal rotation', fmtRot(planet.rotH));
      addRow(F_LIVE, 'Obliquity · true radius', planet.obliq.toFixed(2) + '° · ' + fmtKm(planet.km, 1) + ' km (' + (planet.km / AU_KM).toFixed(7) + ' AU)');
      Object.keys(planet.phys).forEach((k) => {
        addRow(F_PHYS, k.charAt(0).toUpperCase() + k.slice(1), planet.phys[k]);
      });
    };

    /* ---------- selection and chips ---------- */
    const buildChips = () => {
      if (!PICK) return;
      PICK.textContent = '';
      const list = [{ key: 'sun', name: 'Sun' }].concat(PLANETS.map((p) => ({ key: p.key, name: p.name })));
      const planet = PLANETS.find((p) => p.key === view.sel.split(':')[0]);
      if (planet && MOONS[planet.key]) {
        MOONS[planet.key].forEach((m) => list.push({ key: planet.key + ':' + m.name, name: m.name }));
      }
      list.forEach((item) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = item.name;
        b.setAttribute('aria-pressed', String(item.key === view.sel));
        b.addEventListener('click', () => { select(item.key); track('solar-system'); });
        PICK.appendChild(b);
      });
    };

    const select = (key) => {
      view.sel = key || 'earth';
      const parts = view.sel.split(':');
      const planet = PLANETS.find((p) => p.key === parts[0]);
      if (trueScale) {
        view.dist = clamp(bodyUnits(view.sel) * 16, minDist(), maxDist());
      } else if (parts.length > 1) view.dist = 120;
      else if (planet) {
        const a = planet.el.a;
        view.dist = clamp(scaleFor(a) * a * 2 + 90, 180, 2200);
      } else {
        view.dist = 520;
      }
      renderFacts(true);
      buildChips();
    };

    /* ---------- drawing ---------- */
    const resize = () => {
      W = stage.clientWidth || 320;
      H = stage.clientHeight || Math.round(W * 0.9);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      focal = Math.min(W, H) * 0.98;
    };

    const bodyPositions = {};
    const moonPositions = [];

    const computePositions = () => {
      PLANETS.forEach((b) => {
        const h = helio(b, tDays);
        bodyPositions[b.key] = { h: h, b: b };
      });
      moonPositions.length = 0;
      PLANETS.forEach((b) => {
        const list = MOONS[b.key];
        if (!list) return;
        const host = bodyPositions[b.key].h;
        list.forEach((m, i) => {
          /* real sidereal period (a negative period runs retrograde) and the
             plane of the orbit tilted by the moon's real inclination */
          const ang = rad(360 * (tDays / m.period) + i * 137.5);
          const R = moonOrbitR(m, b);
          const inc = rad(m.inc || 0);
          const ex = Math.cos(ang) * R;
          const ey = Math.sin(ang) * R * Math.cos(inc);
          const ez = Math.sin(ang) * R * Math.sin(inc);
          moonPositions.push({
            key: b.key + ':' + m.name,
            name: m.name,
            moon: m,
            planet: b,
            x: host.x + ex,
            y: host.y + ez,
            z: host.z + ey,
            ang: ang,
            inc: inc,
            R: R
          });
        });
      });
    };

    const drawSphere = (x, y, r, colors, light, spotsList, bands, cloud, key, spin) => {
      const lx = light.x, ly = light.y;
      const g = ctx.createRadialGradient(x + lx * r * 0.5, y + ly * r * 0.5, r * 0.04, x, y, r * 1.06);
      g.addColorStop(0, colors[0]);
      g.addColorStop(0.52, colors[1]);
      g.addColorStop(1, colors[2]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      if (r > 2.6) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.clip();
        if (bands) {
          const pal = BAND_COLORS[key] || BAND_COLORS.saturn;
          for (let k = -6; k <= 6; k += 1) {
            const yy = y + k * r * 0.16;
            ctx.fillStyle = pal[(k + 6) % pal.length];
            ctx.beginPath();
            ctx.ellipse(x, yy, r * 1.12, r * 0.085, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (key === 'earth' && r > 7) {
          LAND.forEach((b) => {
            const lon = rad(b.lon) + spin;
            const lat = rad(b.lat);
            const cl = Math.cos(lat);
            const X = Math.cos(lon) * cl;
            const Z = Math.sin(lon) * cl;
            if (Z < 0.08) return;
            const Y = Math.sin(lat);
            const px = x + X * r * 0.94;
            const py = y - Y * r * 0.94;
            ctx.fillStyle = b.c === 'sand'
              ? 'rgba(200,168,104,' + (0.34 + 0.42 * Z) + ')'
              : 'rgba(46,124,60,' + (0.42 + 0.46 * Z) + ')';
            ctx.beginPath();
            ctx.ellipse(px, py, r * Math.sin(rad(b.rx)) * (0.35 + 0.65 * Z), r * Math.sin(rad(b.ry)) * (0.5 + 0.5 * Z), -X * 0.9, 0, Math.PI * 2);
            ctx.fill();
          });
        }
        /* surface features sit on a spinning sphere: each has a latitude and
           a longitude, and turns with the planet's real sidereal rotation */
        if (spotsList) {
          spotsList.forEach((s) => {
            const lon = s.lon + spin;
            const cl = Math.cos(s.lat);
            const X = Math.cos(lon) * cl;
            const Z = Math.sin(lon) * cl;
            if (Z < 0.06) return;
            const Y = Math.sin(s.lat);
            const px = x + X * r * 0.95;
            const py = y - Y * r * 0.95;
            const kk = s.r * r * (0.26 + 0.42 * Z);
            ctx.fillStyle = s.c;
            ctx.beginPath();
            ctx.ellipse(px, py, kk, kk * (0.6 + 0.3 * Z), s.a, 0, Math.PI * 2);
            ctx.fill();
          });
        }
        if (cloud) {
          ctx.fillStyle = 'rgba(255,255,255,.3)';
          for (let k = 0; k < 4; k += 1) {
            const clon = k * 1.7 + 0.6 + spin * 1.08;
            const cl = 0.55;
            const X = Math.cos(clon) * cl;
            const Z = Math.sin(clon) * cl;
            if (Z < 0.08) continue;
            const Y = Math.sin(k * 2.3) * 0.55;
            ctx.beginPath();
            ctx.ellipse(x + X * r * 0.95, y - Y * r * 0.95, r * 0.25 * (0.4 + 0.6 * Z), r * 0.09, k * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (key === 'mars' || key === 'earth') {
          ctx.fillStyle = 'rgba(255,255,255,.66)';
          ctx.beginPath();
          ctx.ellipse(x, y - r * 0.86, r * 0.36, r * 0.12, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        /* the night side, softly curved */
        const night = ctx.createRadialGradient(x - lx * r * 1.5, y - ly * r * 1.5, r * 0.05, x - lx * r * 0.9, y - ly * r * 0.9, r * 2.3);
        night.addColorStop(0, 'rgba(2,4,12,.94)');
        night.addColorStop(0.45, 'rgba(2,4,12,.42)');
        night.addColorStop(1, 'rgba(2,4,12,0)');
        ctx.fillStyle = night;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        /* a thin sunlit rim on the day limb */
        const rim = ctx.createRadialGradient(x + lx * r * 0.2, y + ly * r * 0.2, r * 0.66, x, y, r * 1.04);
        rim.addColorStop(0, 'rgba(255,255,255,0)');
        rim.addColorStop(0.8, 'rgba(255,255,255,.05)');
        rim.addColorStop(1, 'rgba(255,255,255,.32)');
        ctx.fillStyle = rim;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        ctx.restore();
      }
    };

    /* one small off-screen tile of granulation, reused for every cell: 80 fresh
       radial gradients a frame would be slow on a phone */
    let sunGrain = null;
    const sunGrainTile = () => {
      if (sunGrain) return sunGrain;
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const g = c.getContext('2d');
      if (!g) return null;
      const gr = g.createRadialGradient(32, 32, 1, 32, 32, 30);
      gr.addColorStop(0, 'rgba(255,252,232,.95)');
      gr.addColorStop(0.42, 'rgba(255,226,132,.5)');
      gr.addColorStop(0.74, 'rgba(210,112,26,.26)');
      gr.addColorStop(1, 'rgba(120,44,0,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(32, 32, 30, 0, Math.PI * 2);
      g.fill();
      sunGrain = c;
      return c;
    };

    const drawSun = (p) => {
      const r = Math.max(trueScale ? 1.6 : 5, sunUnits() * p.s);
      const now = performance.now() / 1000;
      const x = p.x, y = p.y;
      /* the Sun turns once every 25.4 days, as its equator does */
      const rot = (tDays / (SUN.rotH / 24)) * Math.PI * 2;

      /* outer glow: a wide warm halo, then a brighter bloom close to the limb */
      const halo = ctx.createRadialGradient(x, y, r * 0.88, x, y, r * 9);
      halo.addColorStop(0, 'rgba(255,236,190,.4)');
      halo.addColorStop(0.1, 'rgba(255,198,96,.19)');
      halo.addColorStop(0.34, 'rgba(255,138,40,.07)');
      halo.addColorStop(1, 'rgba(255,110,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y, r * 9, 0, Math.PI * 2);
      ctx.fill();

      /* the corona: uneven streamers in 'lighter' blend, slowly turning */
      if (r > 3) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rays = 18;
        for (let k = 0; k < rays; k += 1) {
          const a0 = k / rays * Math.PI * 2 + now * 0.02;
          const wob = 0.55 + 0.45 * Math.sin(k * 2.3 + now * 0.35);
          const len = r * (2.5 + 2.7 * wob);
          const w = r * 0.26;
          const g2 = ctx.createLinearGradient(x + Math.cos(a0) * r, y + Math.sin(a0) * r, x + Math.cos(a0) * len, y + Math.sin(a0) * len);
          g2.addColorStop(0, 'rgba(255,226,150,.15)');
          g2.addColorStop(0.45, 'rgba(255,170,70,.06)');
          g2.addColorStop(1, 'rgba(255,120,30,0)');
          ctx.fillStyle = g2;
          const px = Math.cos(a0 + Math.PI / 2), py = Math.sin(a0 + Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a0) * r * 0.96 + px * w, y + Math.sin(a0) * r * 0.96 + py * w);
          ctx.lineTo(x + Math.cos(a0) * len, y + Math.sin(a0) * len);
          ctx.lineTo(x + Math.cos(a0) * r * 0.96 - px * w, y + Math.sin(a0) * r * 0.96 - py * w);
          ctx.closePath();
          ctx.fill();
        }
        /* prominences: red-orange loops lifting off the limb */
        if (r > 7) {
          ctx.strokeStyle = 'rgba(255,124,54,.6)';
          ctx.lineWidth = Math.max(1, r * 0.035);
          for (let k = 0; k < 5; k += 1) {
            const a = (now * 0.1 + k * 1.31) % (Math.PI * 2);
            const h = r * (0.15 + 0.1 * Math.sin(k * 3.1));
            const w = r * (0.32 + 0.08 * Math.sin(k * 1.7 + now * 0.4));
            const cx0 = x + Math.cos(a) * (r + h * 0.35);
            const cy0 = y + Math.sin(a) * (r + h * 0.35);
            ctx.beginPath();
            ctx.ellipse(cx0, cy0, w, h, a, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      /* the chromosphere: a thin orange-red rim just off the edge */
      const rim = ctx.createRadialGradient(x, y, r * 0.94, x, y, r * 1.14);
      rim.addColorStop(0, 'rgba(255,120,40,0)');
      rim.addColorStop(0.45, 'rgba(255,134,54,.32)');
      rim.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.14, 0, Math.PI * 2);
      ctx.fill();

      /* the photosphere: yellow-white in the middle, orange and darker at the
         limb (limb darkening), the way a real star looks through a filter */
      const g = ctx.createRadialGradient(x - r * 0.12, y - r * 0.12, r * 0.04, x, y, r);
      g.addColorStop(0, '#fffdf4');
      g.addColorStop(0.45, '#ffeaa6');
      g.addColorStop(0.72, '#ffcf55');
      g.addColorStop(0.9, '#ffa62b');
      g.addColorStop(1, '#e67811');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();

      if (r > 8) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.clip();
        /* granulation: cells on the sphere turning with the Sun; only the near
           side shows, and each cell shrinks and fades toward the limb */
        const tile = sunGrainTile();
        if (tile) {
          const cells = r > 22 ? 84 : 48;
          for (let i = 0; i < cells; i += 1) {
            const h1 = Math.sin(i * 12.9898) * 43758.5453;
            const h2 = Math.sin(i * 78.233) * 24634.6345;
            const lat = (h1 - Math.floor(h1) - 0.5) * Math.PI * 0.94;
            const lam = (h2 - Math.floor(h2)) * Math.PI * 2 + rot;
            const cl = Math.cos(lat);
            const sx = cl * Math.sin(lam);
            const sy = -Math.sin(lat);
            const sz = cl * Math.cos(lam);
            if (sz < 0.07) continue;
            const cs = r * 0.17 * (0.35 + 0.65 * sz);
            ctx.globalAlpha = (0.1 + 0.24 * Math.sqrt(sz)) * (0.78 + 0.22 * Math.sin(now * 0.9 + i));
            ctx.drawImage(tile, x + sx * r * 0.98 - cs, y + sy * r * 0.98 - cs, cs * 2, cs * 2);
          }
          ctx.globalAlpha = 1;
        }
        /* sunspots: a soft penumbra around a dark umbra, also turning with the Sun */
        const spots = [[0.34, 0.8, 0.1], [-0.42, 2.4, 0.085], [0.12, 4.1, 0.07], [-0.18, 5.6, 0.06]];
        spots.forEach((s) => {
          const lat = s[0] * Math.PI * 0.6;
          const lam = s[1] + rot * 0.7;
          const cl = Math.cos(lat);
          const sx = cl * Math.sin(lam);
          const sy = -Math.sin(lat);
          const sz = cl * Math.cos(lam);
          if (sz < 0.12) return;
          const sr = r * s[2] * (0.45 + 0.55 * sz);
          const px = x + sx * r * 0.94, py = y + sy * r * 0.94;
          const pe = ctx.createRadialGradient(px, py, 0, px, py, sr * 1.9);
          pe.addColorStop(0, 'rgba(96,38,6,.5)');
          pe.addColorStop(0.55, 'rgba(176,88,20,.26)');
          pe.addColorStop(1, 'rgba(200,120,40,0)');
          ctx.fillStyle = pe;
          ctx.beginPath();
          ctx.arc(px, py, sr * 1.9, 0, Math.PI * 2);
          ctx.fill();
          const um = ctx.createRadialGradient(px, py, 0, px, py, sr);
          um.addColorStop(0, 'rgba(28,10,2,.82)');
          um.addColorStop(0.72, 'rgba(52,20,4,.64)');
          um.addColorStop(1, 'rgba(96,42,10,0)');
          ctx.fillStyle = um;
          ctx.beginPath();
          ctx.arc(px, py, sr, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.restore();
      }
    };

    const ringPath = (x, y, z, radiusUnits, tiltDeg) => {
      ctx.beginPath();
      let started = false;
      for (let k = 0; k <= 64; k += 1) {
        const a = k / 64 * Math.PI * 2;
        const rx = radiusUnits * Math.cos(a);
        const rz = radiusUnits * Math.sin(a);
        const ry = rz * Math.sin(rad(tiltDeg));
        const p = project(x + rx, y + ry, z + rz * Math.cos(rad(tiltDeg)));
        if (!p.ok) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else { ctx.lineTo(p.x, p.y); }
      }
    };

    const drawShadow = (x, y, r) => {
      const sh = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 1.4);
      sh.addColorStop(0, 'rgba(0,0,0,.32)');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.4, 0, Math.PI * 2);
      ctx.fill();
    };

    const labelRequests = [];
    const pushLabel = (text, x, y, color, depth, force) => {
      labelRequests.push({ text: text, x: x, y: y, c: color, d: depth, force: !!force });
    };

    const draw = (t) => {
      raf = 0;
      if (!running) return;
      const dt = lastT ? Math.min(0.06, (t - lastT) / 1000) : 0;
      lastT = t;
      tDays += speed * dt;

      computePositions();

      /* camera follow */
      let tx = 0, ty = 0, tz = 0;
      const parts = view.sel.split(':');
      if (parts.length > 1) {
        const host = bodyPositions[parts[0]];
        const mp = trueScale ? moonPositions.find((mm) => mm.key === view.sel) : null;
        if (mp) { tx = mp.x; ty = mp.y; tz = mp.z; }
        else if (host) { tx = host.h.x; ty = host.h.y; tz = host.h.z; }
      } else if (bodyPositions[view.sel]) {
        tx = bodyPositions[view.sel].h.x;
        ty = bodyPositions[view.sel].h.y;
        tz = bodyPositions[view.sel].h.z;
      }
      view.target.x += (tx - view.target.x) * 0.09;
      view.target.y += (ty - view.target.y) * 0.09;
      view.target.z += (tz - view.target.z) * 0.09;

      /* deep space: a soft gradient, darker at the edge, then the Milky Way and stars in 'lighter' blend */
      const sky = ctx.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.85);
      sky.addColorStop(0, '#080c19');
      sky.addColorStop(0.55, '#04060f');
      sky.addColorStop(1, '#010207');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      const tw = performance.now() / 1000;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      nebula.forEach((n) => {
        const p = projectSky(n.x, n.y, n.z);
        if (!p.ok) return;
        if (n.dust) {
          ctx.globalAlpha = n.a * (0.75 + 0.25 * Math.sin(tw * 0.6 + n.x));
          ctx.fillStyle = '#b8c8ff';
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.4, n.r * p.s * 0.5), 0, Math.PI * 2);
          ctx.fill();
          return;
        }
        const rr = Math.max(8, n.r * p.s);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
        g.addColorStop(0, 'rgba(96,120,220,' + n.a + ')');
        g.addColorStop(0.5, 'rgba(70,90,180,' + (n.a * 0.5) + ')');
        g.addColorStop(1, 'rgba(40,60,140,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      /* stars, gently twinkling; the brightest get a soft glow */
      for (let i = 0; i < stars.length; i += 1) {
        const st = stars[i];
        const p = projectSky(st.x, st.y, st.z);
        if (!p.ok) continue;
        const a = st.a * (0.8 + 0.2 * Math.sin(tw * 1.1 + st.tw));
        ctx.globalAlpha = a;
        if (st.r > 1.25) {
          const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, st.r * 3.4);
          gr.addColorStop(0, st.c);
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = gr;
          ctx.beginPath();
          ctx.arc(p.x, p.y, st.r * 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = st.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      /* orbits */
      if (orbitsOn) {
        PLANETS.forEach((b) => {
          const selHere = view.sel.split(':')[0] === b.key;
          ctx.beginPath();
          let started = false;
          for (let k = 0; k <= 160; k += 1) {
            const E = k / 160 * Math.PI * 2;
            const q = orbitalPoint(b, tDays, E);
            const s = scaleFor(elementsAt(b, tDays).a);
            const p = project(q.x * s, q.z * s, q.y * s);
            if (!p.ok) { started = false; continue; }
            if (!started) { ctx.moveTo(p.x, p.y); started = true; } else { ctx.lineTo(p.x, p.y); }
          }
          if (selHere) {
            ctx.strokeStyle = 'rgba(200,255,46,.14)';
            ctx.lineWidth = 4.5;
            ctx.stroke();
          }
          ctx.strokeStyle = selHere ? 'rgba(200,255,46,.78)' : 'rgba(196,212,240,.1)';
          ctx.lineWidth = selHere ? 1.4 : 0.8;
          ctx.stroke();
        });
      }

      /* moon orbits: drawn once the planet is big enough on screen to show them,
         in the same tilted plane the moon itself moves in */
      if (moonsOn) {
        moonPositions.forEach((m) => {
          const owner = bodyPositions[m.planet.key];
          if (!owner) return;
          const hostP = project(owner.h.x, owner.h.y, owner.h.z);
          if (!hostP.ok) return;
          const hostR = Math.max(trueScale ? 0.8 : 1.4, sizeOf(m.planet) * hostP.s);
          if (hostR < (trueScale ? 1.5 : 5)) return;
          const selHere = view.sel === m.key;
          ctx.beginPath();
          let started = false;
          const ci = Math.cos(m.inc), si = Math.sin(m.inc);
          for (let k = 0; k <= 48; k += 1) {
            const a = k / 48 * Math.PI * 2;
            const R = m.R;
            const q = project(owner.h.x + Math.cos(a) * R, owner.h.y + Math.sin(a) * R * si, owner.h.z + Math.sin(a) * R * ci);
            if (!q.ok) { started = false; continue; }
            if (!started) { ctx.moveTo(q.x, q.y); started = true; } else { ctx.lineTo(q.x, q.y); }
          }
          ctx.strokeStyle = selHere ? 'rgba(25,231,255,.55)' : 'rgba(200,215,240,.13)';
          ctx.lineWidth = selHere ? 1.2 : 0.8;
          ctx.stroke();
        });
      }

      /* bodies */
      const sunP = project(0, 0, 0);
      const items = [];
      items.push({ kind: 'sun', key: 'sun', p: sunP, depth: sunP.depth });
      PLANETS.forEach((b) => {
        const h = bodyPositions[b.key];
        const p = project(h.h.x, h.h.y, h.h.z);
        items.push({ kind: 'planet', key: b.key, b: b, p: p, depth: p.depth, pos: h.h });
      });
      if (moonsOn) {
        moonPositions.forEach((m) => {
          const p = project(m.x, m.y, m.z);
          if (!p.ok) return;
          const pr = Math.max(trueScale ? 0.75 : 1.2, moonUnits(m.moon, m.planet) * p.s);
          if (pr < 0.55) return;
          items.push({ kind: 'moon', key: m.key, m: m, p: p, depth: p.depth, pr: pr });
        });
      }
      items.sort((a, c) => c.depth - a.depth);

      hitList.length = 0;
      labelRequests.length = 0;

      items.forEach((it) => {
        const p = it.p;
        if (!p.ok) return;
        if (it.kind === 'sun') {
          drawSun(p);
          const sr = Math.max(trueScale ? 1.6 : 5, sunUnits() * p.s);
          hitList.push({ key: 'sun', x: p.x, y: p.y, r: Math.max(18, sr + 6) });
          pushLabel('Sun', p.x, p.y + sr + 15, 'rgba(255,240,200,.85)', p.depth, view.sel === 'sun');
          return;
        }
        if (it.kind === 'planet') {
          const b = it.b;
          const r = Math.max(trueScale ? 1.1 : 1.4, sizeOf(b) * p.s);
          if (r < 2.6) {
            ctx.fillStyle = b.c[1];
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(trueScale ? 0.9 : 1.2, r), 0, Math.PI * 2);
            ctx.fill();
          } else {
            if (b.key === 'earth' || b.key === 'venus' || b.kind !== 'rocky') {
              const atmo = ctx.createRadialGradient(p.x, p.y, r * 0.9, p.x, p.y, r * 1.28);
              atmo.addColorStop(0, rgba(b.c[0], 0.34));
              atmo.addColorStop(0.55, rgba(b.c[0], 0.12));
              atmo.addColorStop(1, rgba(b.c[0], 0));
              ctx.fillStyle = atmo;
              ctx.beginPath();
              ctx.arc(p.x, p.y, r * 1.28, 0, Math.PI * 2);
              ctx.fill();
            }
            if (b.ring) {
              /* C, B, Cassini gap, A and F rings at the real radii, 1.24–2.33
                 Saturn radii, all in Saturn's own 26.73° equatorial plane */
              const tilt = b.obliq;
              drawShadow(p.x, p.y + r * 0.12, r);
              const rings = [
                [1.24, 'rgba(190,170,136,.16)', 0.40],
                [1.52, 'rgba(238,214,164,.34)', 0.46],
                [1.75, 'rgba(255,244,214,.52)', 0.40],
                [1.86, 'rgba(226,198,146,.42)', 0.28],
                [1.95, 'rgba(120,98,64,.20)', 0.10],
                [2.03, 'rgba(250,236,200,.44)', 0.30],
                [2.15, 'rgba(232,206,158,.34)', 0.24],
                [2.27, 'rgba(196,172,128,.22)', 0.14],
                [2.33, 'rgba(255,250,232,.16)', 0.05]
              ];
              rings.forEach((ring) => {
                ringPath(it.pos.x, it.pos.y, it.pos.z, sizeOf(b) * ring[0], tilt);
                ctx.strokeStyle = ring[1];
                ctx.lineWidth = Math.max(0.6, r * ring[2]);
                ctx.stroke();
              });
            }
            const spinDays = b.rotH / 24;
            const spin = spinDays ? 2 * Math.PI * ((tDays / spinDays) % 1) : 0;
            drawSphere(p.x, p.y, r, b.c, lightAt(it.pos.x, it.pos.y, it.pos.z), spots[b.key], b.kind === 'gas' || b.kind === 'ice', b.key === 'earth' || b.key === 'venus', b.key, spin);
          }
          if (b.key === view.sel) {
            ctx.strokeStyle = 'rgba(200,255,46,.9)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
            ctx.stroke();
          }
          pushLabel(b.name, p.x, p.y + r + 15, b.key === view.sel ? '#c8ff2e' : 'rgba(240,244,255,.8)', p.depth, b.key === view.sel);
          hitList.push({ key: b.key, x: p.x, y: p.y, r: Math.max(14, r + 6) });
          return;
        }
        /* moon */
        const pr = it.pr;
        ctx.fillStyle = it.m.moon.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
        ctx.fill();
        if (pr > 1.4) {
          const L = lightAt(it.m.x, it.m.y, it.m.z);
          const g = ctx.createRadialGradient(p.x + L.x * pr * 0.55, p.y + L.y * pr * 0.55, pr * 0.05, p.x, p.y, pr * 1.04);
          g.addColorStop(0, 'rgba(255,255,255,.5)');
          g.addColorStop(0.55, 'rgba(255,255,255,0)');
          g.addColorStop(1, 'rgba(2,4,12,.78)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
          ctx.fill();
        }
        if (it.key === view.sel) {
          ctx.strokeStyle = 'rgba(25,231,255,.9)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, pr + 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (pr > 2.6) pushLabel(it.m.name, p.x, p.y + pr + 13, it.key === view.sel ? '#19e7ff' : 'rgba(220,230,245,.7)', p.depth, it.key === view.sel);
        hitList.push({ key: it.key, x: p.x, y: p.y, r: Math.max(10, pr + 5) });
      });

      /* labels: far to near, no overlaps, the selected one always drawn */
      if (labelsOn) {
        labelRequests.sort((a, c) => c.d - a.d);
        const placed = [];
        ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.textAlign = 'center';
        const drawOne = (L) => {
          const w = ctx.measureText(L.text).width;
          const box = { x0: L.x - w / 2 - 3, x1: L.x + w / 2 + 3, y0: L.y - 11, y1: L.y + 4 };
          for (let i = 0; i < placed.length; i += 1) {
            const q = placed[i];
            if (box.x0 < q.x1 && box.x1 > q.x0 && box.y0 < q.y1 && box.y1 > q.y0) return false;
          }
          placed.push(box);
          ctx.fillStyle = L.c;
          ctx.fillText(L.text, L.x, L.y);
          return true;
        };
        ctx.shadowColor = 'rgba(0,0,0,.85)';
        ctx.shadowBlur = 4;
        labelRequests.filter((L) => L.force).forEach(drawOne);
        labelRequests.filter((L) => !L.force).forEach(drawOne);
        ctx.shadowBlur = 0;
      }

      /* a small badge that says which scale is on */
      {
        ctx.font = '600 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.textAlign = 'left';
        const badge = trueScale ? '1:1 scale · real distances and sizes' : 'Compressed view · bodies enlarged';
        const bw = Math.min(W - 24, ctx.measureText(badge).width + 16);
        ctx.fillStyle = 'rgba(8,10,18,.74)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(12, H - 30, bw, 20, 10);
        else ctx.rect(12, H - 30, bw, 20);
        ctx.fill();
        ctx.fillStyle = trueScale ? 'rgba(25,231,255,.85)' : 'rgba(200,255,46,.85)';
        ctx.fillText(badge, 20, H - 16);
      }

      raf = window.requestAnimationFrame(draw);
    };

    /* ---------- date and speed ---------- */
    const fmtDate = (days) => {
      const d = new Date(J2000 + days * 86400000);
      return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    };
    const syncDate = () => {
      if (DATE_OUT) DATE_OUT.textContent = 'Positions for ' + fmtDate(tDays);
      if (DATE_IN) {
        const d = new Date(J2000 + tDays * 86400000);
        const iso = d.toISOString().slice(0, 10);
        if (DATE_IN.value !== iso) DATE_IN.value = iso;
      }
      if (!document.hidden) renderFacts();
    };
    window.setInterval(syncDate, 1000);
    syncDate();

    const fmtSpeed = (v) => {
      if (v === 0) return 'Paused';
      const a = Math.abs(v);
      let txt;
      if (a < 1) {
        const hrs = Math.round(a * 24 * 10) / 10;
        txt = hrs + (hrs === 1 ? ' hour / second' : ' hours / second');
      } else {
        const days = Math.round(a * 10) / 10;
        txt = days + (days === 1 ? ' day / second' : ' days / second');
      }
      return txt + (v < 0 ? ' (backwards)' : '');
    };
    if (SPEED_IN) {
      SPEED_IN.addEventListener('input', () => {
        speed = clamp(Number(SPEED_IN.value) || 0, -20, 20);
        if (SPEED_OUT) SPEED_OUT.textContent = fmtSpeed(speed);
      });
      if (SPEED_OUT) SPEED_OUT.textContent = fmtSpeed(speed);
    }
    if (NOW_BTN) {
      NOW_BTN.addEventListener('click', () => {
        tDays = daysSinceJ2000(Date.now());
        syncDate();
        renderFacts();
      });
    }
    if (DATE_IN) {
      DATE_IN.addEventListener('change', () => {
        if (!DATE_IN.value) return;
        const t = Date.parse(DATE_IN.value + 'T12:00:00Z');
        if (Number.isFinite(t)) {
          tDays = daysSinceJ2000(t);
          syncDate();
          renderFacts();
        }
      });
    }
    if (ORBITS_IN) ORBITS_IN.addEventListener('change', () => { orbitsOn = !!ORBITS_IN.checked; });
    if (MOONS_IN) MOONS_IN.addEventListener('change', () => { moonsOn = !!MOONS_IN.checked; renderFacts(); });
    if (LABELS_IN) LABELS_IN.addEventListener('change', () => { labelsOn = !!LABELS_IN.checked; });
    if (SCALE_IN) {
      SCALE_IN.addEventListener('change', () => {
        trueScale = !!SCALE_IN.checked;
        view.dist = trueScale ? 900 : 300;
        view.target = { x: 0, y: 0, z: 0 };
        renderFacts();
        buildChips();
      });
    }
    if (RESET_BTN) {
      RESET_BTN.addEventListener('click', () => {
        view.yaw = -0.7;
        view.pitch = 1.0;
        view.dist = trueScale ? 900 : 300;
        view.target = { x: 0, y: 0, z: 0 };
        if (trueScale) {
          view.sel = 'earth';
          renderFacts(true);
          buildChips();
        } else select('earth');
      });
    }

    /* ---------- pointer and keyboard ---------- */
    const pointers = new Map();
    let drag = null;
    let pinch0 = 0;
    let pinchDist = 0;
    let hitList = [];

    const pickAt = (x, y) => {
      let best = null;
      let bestD = 1e9;
      hitList.forEach((h) => {
        const d = Math.hypot(h.x - x, h.y - y);
        if (d <= h.r + 8 && d < bestD) { best = h.key; bestD = d; }
      });
      if (best) select(best);
    };

    canvas.addEventListener('pointerdown', (e) => {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0 };
      if (pointers.size === 2) {
        const a = Array.from(pointers.values());
        pinchDist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        pinch0 = view.dist;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 2) {
        const a = Array.from(pointers.values());
        const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (pinchDist > 0) view.dist = clamp(pinch0 * (pinchDist / Math.max(d, 24)), minDist(), maxDist());
        return;
      }
      if (!drag) return;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      view.yaw += dx * 0.006;
      view.pitch = clamp(view.pitch + dy * 0.004, 0.12, 1.5);
    });
    const endPointer = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      if (pointers.size === 0 && drag) {
        const tap = drag.moved < 10;
        drag = null;
        if (tap) {
          const rect = canvas.getBoundingClientRect();
          pickAt(e.clientX - rect.left, e.clientY - rect.top);
        }
      }
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      view.dist = clamp(view.dist * (e.deltaY > 0 ? 1.12 : 0.89), minDist(), maxDist());
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { view.yaw -= 0.08; e.preventDefault(); }
      else if (e.key === 'ArrowRight') { view.yaw += 0.08; e.preventDefault(); }
      else if (e.key === 'ArrowUp') { view.pitch = clamp(view.pitch + 0.06, 0.12, 1.5); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { view.pitch = clamp(view.pitch - 0.06, 0.12, 1.5); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') { view.dist = clamp(view.dist * 0.88, minDist(), maxDist()); e.preventDefault(); }
      else if (e.key === '-') { view.dist = clamp(view.dist * 1.14, minDist(), maxDist()); e.preventDefault(); }
    });

    const start = () => {
      if (running || document.hidden) return;
      running = true;
      lastT = 0;
      if (!raf) raf = window.requestAnimationFrame(draw);
    };
    const stop = () => {
      running = false;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };

    resize();
    renderFacts();
    buildChips();
    if (window.ResizeObserver) {
      try { new ResizeObserver(resize).observe(stage); } catch (e) { /* ignore */ }
    }
    window.addEventListener('resize', resize);
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => { if (en.isIntersecting) start(); else stop(); });
      }, { threshold: 0.02 });
      io.observe(stage);
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
    start();
  };

  if (document.body && document.body.dataset.page === 'sky-solar') initSolar();
})();
