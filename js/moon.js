/* Tube Media Sky — Moon & sky now.
   Real positions for the moment: the Moon's phase and brightness from its
   age in the synodic month, and the Sun and Moon in the sky for a place,
   moved on a sky wheel. No dependencies, nothing leaves the browser. */
(() => {
  'use strict';

  const RAD = Math.PI / 180;
  const SYNODIC = 29.530588853; /* days between one new moon and the next */
  const J2000 = 2451545.0;

  /* ---------------- the maths ---------------- */

  const jdOf = (ms) => ms / 86400000 + 2440587.5;
  const norm360 = (x) => ((x % 360) + 360) % 360;

  /* Sun: standard low-precision series (good to about 0.01°) */
  const sunPos = (d) => {
    const L = 280.460 + 0.9856474 * d;
    const g = (357.528 + 0.9856003 * d) * RAD;
    const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    const eps = (23.439 - 0.0000004 * d) * RAD;
    const ra = (Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / RAD + 360) % 360;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lambda)) / RAD;
    return { ra, dec, lon: norm360(lambda / RAD) };
  };

  /* Moon: the main terms of the lunar longitude and latitude series
     (Meeus, short form) — within a degree or two, plenty for a sky wheel */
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
    const lon = lonDeg * RAD;
    const lat = latDeg * RAD;
    const eps = (23.439 - 0.0000004 * d) * RAD;
    const ra = (Math.atan2(Math.sin(lon) * Math.cos(eps) - Math.tan(lat) * Math.sin(eps), Math.cos(lon)) / RAD + 360) % 360;
    const dec = Math.asin(Math.sin(lat) * Math.cos(eps) + Math.cos(lat) * Math.sin(eps) * Math.sin(lon)) / RAD;
    return { ra, dec, lon: lonDeg, lat: latDeg };
  };

  /* The Moon's phase is taken from its real elongation from the Sun — 0° new
     moon, 90° first quarter, 180° full, 270° last quarter — so the disc, the
     name and the positions on the wheel all agree with each other and with
     the sky, whatever the Moon's distance is doing that month. */
  const PHASE_NAMES = [
    'New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous',
    'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'
  ];
  const phaseName = (f) => {
    if (f < 0.015 || f > 0.985) return PHASE_NAMES[0];
    if (Math.abs(f - 0.25) < 0.015) return PHASE_NAMES[2];
    if (Math.abs(f - 0.5) < 0.015) return PHASE_NAMES[4];
    if (Math.abs(f - 0.75) < 0.015) return PHASE_NAMES[6];
    return PHASE_NAMES[f < 0.25 ? 1 : f < 0.5 ? 3 : f < 0.75 ? 5 : 7];
  };
  const phaseAt = (ms) => {
    const d = jdOf(ms) - J2000;
    const sun = sunPos(d);
    const moon = moonPos(d);
    const el = norm360(moon.lon - sun.lon);
    const cosSep = Math.max(-1, Math.min(1, Math.cos(moon.lat * RAD) * Math.cos(el * RAD)));
    return {
      el,
      k: 0.5 * (1 - cosSep),
      age: (el / 360) * SYNODIC,
      waxing: el < 180,
      name: phaseName(el / 360)
    };
  };

  /* The moment the Moon next reaches a phase (0 = new, 180 = full). The
     elongation always grows — about 12.2° a day — so walking it forward in
     six-hour steps and interpolating the last one finds the crossing without
     ever jumping a whole month past it. */
  const nextPhase = (ms, target) => {
    const elong = (t) => {
      const d = jdOf(t) - J2000;
      return norm360(moonPos(d).lon - sunPos(d).lon);
    };
    const start = elong(ms);
    const goal = norm360(target - start);
    if (goal < 0.01) return ms;
    const step = 6 * 3600000;
    let t = ms;
    let prev = start;
    let moved = 0;
    for (let i = 0; i < 140; i += 1) {
      const next = t + step;
      const d = norm360(elong(next) - prev);
      if (moved + d >= goal) return t + step * ((goal - moved) / (d || 1));
      moved += d;
      prev = (prev + d) % 360;
      t = next;
    }
    return t;
  };

  const moonDistance = (d) => {
    const Mp = (134.963 + 13.064993 * d) * RAD;
    const D = (297.850 + 12.190749 * d) * RAD;
    return Math.round(385000.56 - 20905.355 * Math.cos(Mp) - 3699.11 * Math.cos(2 * D - Mp) - 2955.97 * Math.cos(2 * D));
  };

  /* right ascension and declination to altitude and azimuth for a place */
  const horizon = (raDeg, decDeg, latDeg, lonDeg, jd) => {
    const d = jd - J2000;
    const gmst = norm360(280.46061837 + 360.98564736629 * d);
    const H = norm360(gmst + lonDeg - raDeg) * RAD;
    const lat = latDeg * RAD;
    const dec = decDeg * RAD;
    const sinAlt = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(H);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / RAD;
    const az = norm360(Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / RAD + 180);
    return { alt, az };
  };

  const bodyAt = (ms, latDeg, lonDeg) => {
    const jd = jdOf(ms);
    const d = jd - J2000;
    const s = sunPos(d);
    const m = moonPos(d);
    return {
      sun: horizon(s.ra, s.dec, latDeg, lonDeg, jd),
      moon: horizon(m.ra, m.dec, latDeg, lonDeg, jd),
      distance: moonDistance(d)
    };
  };

  /* next rise and set of a body, found in one walk through the next 26 hours
     in 5-minute steps */
  const nextRiseSet = (ms, latDeg, lonDeg, body) => {
    const HORIZON = body === 'sun' ? -0.833 : 0.125; /* refraction and the Moon's radius */
    const step = 5 * 60000;
    let prev = null;
    let rise = null;
    let set = null;
    for (let i = 0; i <= 26 * 12 && (rise === null || set === null); i += 1) {
      const t = ms + i * step;
      const up = bodyAt(t, latDeg, lonDeg)[body].alt > HORIZON;
      if (prev !== null) {
        if (rise === null && !prev && up) rise = t;
        if (set === null && prev && !up) set = t;
      }
      prev = up;
    }
    return { rise, set };
  };

  /* ---------------- formatting ---------------- */

  const pad = (n) => String(n).padStart(2, '0');
  const clockOf = (ms) => {
    const d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  };
  const dateOf = (ms) => {
    const d = new Date(ms);
    return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  };
  const whenOf = (ms) => {
    if (ms === null) return '—';
    const d = new Date(ms);
    const diff = ms - Date.now();
    const hours = diff / 3600000;
    const side = diff >= 0 ? 'in ' : '';
    const ago = diff < 0 ? ' ago' : '';
    const rel = Math.abs(hours) < 1 ? Math.round(Math.abs(diff) / 60000) + ' min' : Math.abs(hours) < 48 ? Math.round(Math.abs(hours)) + ' h' : Math.round(Math.abs(hours) / 24) + ' days';
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) + ' · ' + side + rel + ago;
  };
  const agoOf = (ms) => {
    const diff = ms - Date.now();
    const mins = Math.round(diff / 60000);
    if (Math.abs(mins) < 90) return (mins >= 0 ? 'in ' : '') + Math.abs(mins) + ' min' + (mins < 0 ? ' ago' : '');
    const hrs = diff / 3600000;
    if (Math.abs(hrs) < 48) return (hrs >= 0 ? 'in ' : '') + Math.round(Math.abs(hrs)) + ' h' + (hrs < 0 ? ' ago' : '');
    return (hrs >= 0 ? 'in ' : '') + Math.round(Math.abs(hrs) / 24) + ' days' + (hrs < 0 ? ' ago' : '');
  };
  const dirOf = (az) => {
    const names = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    return names[Math.round(az / 22.5) % 16];
  };

  /* ---------------- drawing ---------------- */

  const fit = (canvas) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return null;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  };

  const drawMoonDisc = (canvas, phase) => {
    const box = fit(canvas);
    if (!box) return;
    const { ctx, w, h } = box;
    const k = phase.k;
    const waxing = phase.waxing;
    const r = Math.min(w, h) * 0.42;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);

    /* night-side disc */
    const dark = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
    dark.addColorStop(0, '#232634');
    dark.addColorStop(1, '#0d0f18');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = dark;
    ctx.fill();

    /* faint earthshine on the dark limb */
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.985, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(246,243,236,.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    /* the lit part: half limb + terminator ellipse */
    ctx.save();
    if (!waxing) {
      ctx.translate(cx * 2, 0);
      ctx.scale(-1, 1);
    }
    const b = Math.max(0.001, r * Math.abs(1 - 2 * k));
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, false);
    ctx.ellipse(cx, cy, b, r, 0, Math.PI / 2, -Math.PI / 2, k < 0.5);
    ctx.closePath();
    const lit = ctx.createRadialGradient(cx + r * 0.35, cy - r * 0.3, r * 0.05, cx, cy, r * 1.15);
    lit.addColorStop(0, '#fffdf3');
    lit.addColorStop(0.65, '#e8e2cf');
    lit.addColorStop(1, '#b9b29b');
    ctx.fillStyle = lit;
    ctx.fill();

    /* craters, only over the lit side */
    ctx.globalCompositeOperation = 'source-atop';
    const craters = [
      [-0.32, -0.28, 0.16], [0.12, -0.42, 0.1], [0.28, 0.05, 0.18],
      [-0.12, 0.32, 0.13], [0.42, 0.34, 0.09], [-0.48, 0.1, 0.09], [0.02, 0.02, 0.08]
    ];
    craters.forEach(([ox, oy, cr]) => {
      ctx.beginPath();
      ctx.arc(cx + ox * r, cy + oy * r, cr * r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(120,112,96,.22)';
      ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    /* soft glow around the bright limb */
    const glow = ctx.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 1.5);
    glow.addColorStop(0, 'rgba(246,243,236,' + (0.1 + 0.22 * k).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(246,243,236,0)');
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.5, 0, Math.PI * 2);
    ctx.fillStyle = glow;
    ctx.fill();
  };

  const drawWheel = (canvas, ms, latDeg, lonDeg) => {
    const box = fit(canvas);
    if (!box) return;
    const { ctx, w, h } = box;
    const cx = w / 2;
    const cy = h / 2 + (h * 0.02);
    /* a little smaller than the box so the compass ring and its labels fit
       inside the canvas on the shortest screens too */
    const R = Math.min(w, h) * 0.38;
    const pos = bodyAt(ms, latDeg, lonDeg);
    const ph = phaseAt(ms);

    /* sky tint from the Sun's height */
    const sunAlt = pos.sun.alt;
    const night = Math.max(0, Math.min(1, (sunAlt + 12) / 24)); /* 0 deep night, 1 day */
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, 'rgb(' + Math.round(8 + 34 * night) + ',' + Math.round(10 + 60 * night) + ',' + Math.round(22 + 110 * night) + ')');
    bg.addColorStop(1, 'rgb(' + Math.round(4 + 20 * night) + ',' + Math.round(5 + 30 * night) + ',' + Math.round(12 + 52 * night) + ')');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    /* stars, fading out with daylight */
    const starAlpha = 0.9 - 0.8 * night;
    if (starAlpha > 0.03) {
      ctx.save();
      let seed = 12345;
      const rnd = () => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      for (let i = 0; i < 140; i += 1) {
        const x = rnd() * w;
        const y = rnd() * h;
        const rr = 0.4 + rnd() * 1.4;
        ctx.globalAlpha = starAlpha * (0.25 + rnd() * 0.75);
        ctx.fillStyle = rnd() > 0.85 ? '#ffe9c4' : '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    /* ring helper: azimuth around, altitude from the rim (0°) to the centre (90°) */
    const at = (alt, az) => {
      const r = Math.max(0, (90 - alt) / 90) * R;
      const a = (az - 90) * RAD;
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    };

    /* rings and spokes */
    ctx.strokeStyle = 'rgba(246,243,236,.14)';
    ctx.lineWidth = 1;
    [0, 30, 60].forEach((alt) => {
      const rr = ((90 - alt) / 90) * R;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
    });
    [0, 90, 180, 270].forEach((az) => {
      const p = at(0, az);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });

    /* the horizon ring and compass */
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(200,255,46,.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(246,243,236,.82)';
    ctx.font = '700 ' + Math.max(10, Math.round(R * 0.11)) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([label, az]) => {
      const p = at(-11, az);
      ctx.fillText(label, p.x, p.y);
    });

    /* the day's tracks for the Sun and the Moon */
    const track = (body, color) => {
      ctx.beginPath();
      let drawing = false;
      for (let i = -12; i <= 36; i += 1) {
        const t = ms + i * 30 * 60000;
        const p = bodyAt(t, latDeg, lonDeg)[body];
        if (p.alt < -0.5) { drawing = false; continue; }
        const pt = at(p.alt, p.az);
        if (drawing) ctx.lineTo(pt.x, pt.y);
        else { ctx.moveTo(pt.x, pt.y); drawing = true; }
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    track('sun', 'rgba(255,214,102,.55)');
    track('moon', 'rgba(210,214,255,.5)');

    /* the Sun, when it is up */
    if (pos.sun.alt > -1) {
      const p = at(pos.sun.alt, pos.sun.az);
      const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, R * 0.26);
      g.addColorStop(0, 'rgba(255,236,160,.95)');
      g.addColorStop(0.35, 'rgba(255,196,80,.55)');
      g.addColorStop(1, 'rgba(255,180,60,0)');
      ctx.beginPath();
      ctx.arc(p.x, p.y, R * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(6, R * 0.055), 0, Math.PI * 2);
      ctx.fillStyle = '#fff4c2';
      ctx.fill();
    }

    /* the Moon, drawn with tonight's real phase */
    if (pos.moon.alt > -1) {
      const p = at(pos.moon.alt, pos.moon.az);
      const mr = Math.max(7, R * 0.07);
      const k = ph.k;
      const g = ctx.createRadialGradient(p.x, p.y, mr * 0.8, p.x, p.y, mr * 3);
      g.addColorStop(0, 'rgba(214,220,255,' + (0.16 + 0.3 * k).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(214,220,255,0)');
      ctx.beginPath();
      ctx.arc(p.x, p.y, mr * 3, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.save();
      ctx.translate(p.x, p.y);
      if (!ph.waxing) ctx.scale(-1, 1);
      ctx.beginPath();
      ctx.arc(0, 0, mr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,22,32,.85)';
      ctx.fill();
      const b = Math.max(0.001, mr * Math.abs(1 - 2 * k));
      ctx.beginPath();
      ctx.arc(0, 0, mr, -Math.PI / 2, Math.PI / 2, false);
      ctx.ellipse(0, 0, b, mr, 0, Math.PI / 2, -Math.PI / 2, k < 0.5);
      ctx.closePath();
      ctx.fillStyle = '#f2eee0';
      ctx.fill();
      ctx.restore();
    }

    /* readout of the two positions, bottom-left */
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '600 ' + Math.max(9, Math.round(R * 0.085)) + 'px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(246,243,236,.72)';
    const sunLine = pos.sun.alt > 0
      ? 'Sun ' + Math.round(pos.sun.alt) + '° up, ' + dirOf(pos.sun.az)
      : 'Sun ' + Math.round(-pos.sun.alt) + '° below the horizon';
    const moonLine = pos.moon.alt > 0
      ? 'Moon ' + Math.round(pos.moon.alt) + '° up, ' + dirOf(pos.moon.az)
      : 'Moon ' + Math.round(-pos.moon.alt) + '° below the horizon';
    ctx.fillText(sunLine, 12, h - 30);
    ctx.fillText(moonLine, 12, h - 12);
  };

  /* ---------------- the page ---------------- */

  const $ = (sel) => document.querySelector(sel);
  const wheel = $('#mn-wheel');
  const disc = $('#mn-disc');
  const miniWheel = $('#mn-mini');

  const PLACE = { name: 'Kingston, Jamaica', lat: 18.0075, lon: -76.7936 };

  const setup = () => {
    let lat = PLACE.lat;
    let lon = PLACE.lon;
    let placeName = PLACE.name;
    /* a place the reader chose on an earlier visit stays on the device */
    try {
      const saved = JSON.parse(window.localStorage.getItem('tm-place') || 'null');
      if (saved && isFinite(saved.lat) && isFinite(saved.lon)) {
        lat = +saved.lat;
        lon = +saved.lon;
        placeName = 'Your location';
      }
    } catch (e) { /* no storage: keep the default */ }

    const readout = $('#mn-readout');
    const clockEl = $('#mn-clock');
    const dateEl = $('#mn-date');
    const phaseEl = $('#mn-phase');
    const illumEl = $('#mn-illum');
    const placeEl = $('#mn-place');
    const speedEl = $('#mn-speed');
    const speedOut = $('#mn-speed-out');
    const SPEEDS = [
      { s: 1, label: 'Real time' },
      { s: 60, label: '1 minute per second' },
      { s: 600, label: '10 minutes per second' },
      { s: 3600, label: '1 hour per second' },
      { s: 18000, label: '5 hours per second' },
      { s: 86400, label: '1 day per second' }
    ];
    let speed = 1;
    let simMs = Date.now();
    let last = performance.now();
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const row = (label, value) => {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = label + ': ';
      li.appendChild(strong);
      li.appendChild(document.createTextNode(value));
      return li;
    };

    let lastRows = '';
    const paintInfo = (ms) => {
      const ph = phaseAt(ms);
      const nextFull = nextPhase(ms, 180);
      const nextNew = nextPhase(ms, 0);
      const pos = bodyAt(ms, lat, lon);
      const when = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

      if (clockEl) clockEl.innerHTML = '<strong>' + clockOf(ms) + '</strong> local';
      if (dateEl) dateEl.textContent = dateOf(ms);
      if (placeEl) placeEl.textContent = placeName;
      if (phaseEl) phaseEl.textContent = ph.name + (ph.waxing ? ' · growing' : ' · shrinking');
      if (illumEl) illumEl.textContent = Math.round(ph.k * 100) + '% lit · ' + ph.age.toFixed(1) + ' days into the lunar month';

      if (readout) {
        const sunRS = nextRiseSet(ms, lat, lon, 'sun');
        const moonRS = nextRiseSet(ms, lat, lon, 'moon');
        const rows = [
          ['Moon phase', ph.name + ' — ' + Math.round(ph.k * 100) + '% illuminated'],
          ['Moon age', ph.age.toFixed(1) + ' days since new moon'],
          ['Next full moon', when(nextFull) + ' (' + agoOf(nextFull) + ')'],
          ['Next new moon', when(nextNew) + ' (' + agoOf(nextNew) + ')'],
          ['Moon now', (pos.moon.alt > 0 ? Math.round(pos.moon.alt) + '° above the horizon, ' + dirOf(pos.moon.az) : Math.round(-pos.moon.alt) + '° below the horizon') + ' · ' + pos.distance.toLocaleString() + ' km away'],
          ['Moonrise', whenOf(moonRS.rise)],
          ['Moonset', whenOf(moonRS.set)],
          ['Sun now', pos.sun.alt > 0 ? Math.round(pos.sun.alt) + '° above the horizon, ' + dirOf(pos.sun.az) : Math.round(-pos.sun.alt) + '° below the horizon'],
          ['Sunrise', whenOf(sunRS.rise)],
          ['Sunset', whenOf(sunRS.set)],
          ['Place', placeName + ' · ' + lat.toFixed(2) + '°, ' + lon.toFixed(2) + '°']
        ];
        /* rebuild the list only when something in it has actually changed */
        const sig = rows.map((r) => r[0] + '=' + r[1]).join('|');
        if (sig !== lastRows) {
          lastRows = sig;
          readout.textContent = '';
          rows.forEach(([label, value]) => readout.appendChild(row(label, value)));
        }
      }
    };

    const paintScene = (ms) => {
      if (wheel) drawWheel(wheel, ms, lat, lon);
      if (disc) drawMoonDisc(disc, phaseAt(ms));
    };

    const paint = (ms) => {
      paintInfo(ms);
      paintScene(ms);
    };

    let lastInfo = 0;
    const frame = (now) => {
      const dt = Math.min(1000, now - last);
      last = now;
      if (speed === 1) simMs = Date.now();
      else simMs += dt * speed;
      /* the sky and the Moon redraw every frame; the slow numbers beside them
         only need to be worked out twice a second */
      if (now - lastInfo > 500) { lastInfo = now; paintInfo(simMs); }
      paintScene(simMs);
      requestAnimationFrame(frame);
    };

    if (speedEl) {
      speedEl.addEventListener('input', () => {
        const idx = Math.max(0, Math.min(SPEEDS.length - 1, parseInt(speedEl.value, 10) || 0));
        speed = SPEEDS[idx].s;
        if (speedOut) speedOut.textContent = SPEEDS[idx].label;
        if (speed === 1) simMs = Date.now();
        paint(simMs);
      });
    }
    const nowBtn = $('#mn-now');
    if (nowBtn) {
      nowBtn.addEventListener('click', () => {
        simMs = Date.now();
        if (speedEl) {
          speedEl.value = '0';
          speed = 1;
          if (speedOut) speedOut.textContent = SPEEDS[0].label;
        }
        paint(simMs);
      });
    }
    const geoBtn = $('#mn-geo');
    if (geoBtn) {
      geoBtn.addEventListener('click', () => {
        if (!navigator.geolocation) {
          geoBtn.textContent = 'Location not available';
          return;
        }
        geoBtn.textContent = 'Finding you…';
        navigator.geolocation.getCurrentPosition((p) => {
          lat = p.coords.latitude;
          lon = p.coords.longitude;
          placeName = 'Your location';
          geoBtn.textContent = 'Using your location';
          try { window.localStorage.setItem('tm-place', JSON.stringify({ lat: lat, lon: lon })); } catch (e) { /* nothing kept */ }
          paint(simMs);
        }, () => {
          geoBtn.textContent = 'Location blocked';
        }, { timeout: 10000, maximumAge: 600000 });
      });
    }

    paint(simMs);
    window.addEventListener('resize', () => paint(simMs));
    if (reduce) {
      /* a still frame, stepped once a second so the clock, the slider and the
         dates still move without running an animation */
      let lastStep = Date.now();
      setInterval(() => {
        const now = Date.now();
        simMs = speed === 1 ? now : simMs + (now - lastStep) * speed;
        lastStep = now;
        paint(simMs);
      }, 1000);
    } else {
      requestAnimationFrame(frame);
    }
  };

  const setupMini = () => {
    const text = $('#mn-mini-text');
    const paint = () => {
      const ph = phaseAt(Date.now());
      drawMoonDisc(miniWheel, ph);
      if (text) text.textContent = ph.name + ' · ' + Math.round(ph.k * 100) + '% lit';
    };
    paint();
    /* the phase moves slowly, so a refresh once a minute keeps the disc true */
    setInterval(paint, 60000);
    window.addEventListener('resize', paint);
  };

  if (wheel) setup();
  if (miniWheel) setupMini();
})();
