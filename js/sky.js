/* Tube Media — Sky: a 3D solar system and a live flight radar. No dependencies. */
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

  /* =====================================================================
     3D solar system
     ===================================================================== */
  const initSolar = () => {
    const stage = $('#ss-stage');
    const canvas = $('#ss-canvas');
    if (!stage || !canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const SPEED_IN = $('#ss-speed');
    const SPEED_OUT = $('#ss-speed-out');
    const ORBITS_IN = $('#ss-orbits');
    const LABELS_IN = $('#ss-labels');
    const RESET_BTN = $('#ss-reset');
    const DATE_OUT = $('#ss-date');
    const PICK = $('#ss-pick');
    const F_NAME = $('#ss-fname');
    const F_TYPE = $('#ss-ftype');
    const F_NOTE = $('#ss-fnote');
    const F_LIST = $('#ss-flist');

    const BODIES = [
      { key: 'mercury', name: 'Mercury', au: 0.387, L0: 252.25, n: 4.09233, inc: 7.0, r: 3.4, c: ['#efe7d8', '#b9b1a2', '#6f675c'] },
      { key: 'venus', name: 'Venus', au: 0.723, L0: 181.98, n: 1.60213, inc: 3.39, r: 5.2, c: ['#fff1c6', '#e2b06a', '#7a5a2e'] },
      { key: 'earth', name: 'Earth', au: 1.000, L0: 100.46, n: 0.98561, inc: 0, r: 5.4, c: ['#b7ecff', '#2c7fd6', '#0d2d5c'] },
      { key: 'mars', name: 'Mars', au: 1.524, L0: 355.43, n: 0.52403, inc: 1.85, r: 4.2, c: ['#ffc08a', '#c2552d', '#5a2413'] },
      { key: 'jupiter', name: 'Jupiter', au: 5.203, L0: 34.35, n: 0.08309, inc: 1.30, r: 12.5, c: ['#ffe8c2', '#c68a52', '#5c3a1c'] },
      { key: 'saturn', name: 'Saturn', au: 9.537, L0: 50.08, n: 0.03344, inc: 2.49, r: 10.2, ring: true, c: ['#fff1c8', '#d8b877', '#6b5730'] },
      { key: 'uranus', name: 'Uranus', au: 19.19, L0: 314.06, n: 0.01173, inc: 0.77, r: 7.4, c: ['#dcffff', '#7ad6e0', '#2c5a66'] },
      { key: 'neptune', name: 'Neptune', au: 30.07, L0: 304.35, n: 0.00598, inc: 1.77, r: 7.2, c: ['#c6d8ff', '#3d5fd6', '#16246b'] }
    ];

    const FACTS = {
      sun: {
        name: 'Sun', type: 'Star (G2V)',
        note: 'The star at the centre of the solar system: about 99.86% of its mass, holding the planets in orbit and giving them almost all their energy.',
        list: [['Diameter', '1,392,700 km — 109 Earths across'], ['Surface', 'about 5,500 °C'], ['Mass', 'about 333,000 Earths'], ['Age', 'about 4.6 billion years'], ['Distance to Earth', '150 million km (1 AU), 8.3 light minutes']]
      },
      mercury: {
        name: 'Mercury', type: 'Rocky planet',
        note: 'Closest to the Sun and the smallest planet: a day on Mercury is longer than its year, and its surface swings from about 430 °C to −180 °C.',
        list: [['Diameter', '4,879 km'], ['Distance from Sun', '0.387 AU — 58 million km'], ['Year', '88 Earth days'], ['Day', '59 Earth days'], ['Moons', '0']]
      },
      venus: {
        name: 'Venus', type: 'Rocky planet',
        note: 'The hottest planet: a thick carbon-dioxide atmosphere traps heat at about 465 °C, and it turns backwards slowly, slower than it orbits.',
        list: [['Diameter', '12,104 km'], ['Distance from Sun', '0.723 AU — 108 million km'], ['Year', '225 Earth days'], ['Day', '243 Earth days (retrograde)'], ['Moons', '0']]
      },
      earth: {
        name: 'Earth', type: 'Rocky planet · our home',
        note: 'The only planet known to have life and liquid water on its surface. Humans appeared in Africa about 300,000 years ago.',
        list: [['Diameter', '12,742 km'], ['Distance from Sun', '1 AU — 150 million km'], ['Year', '365.25 days'], ['Day', '24 hours'], ['Moons', '1 (the Moon)']]
      },
      mars: {
        name: 'Mars', type: 'Rocky planet',
        note: 'A cold desert twice as far from the Sun as Earth: it has the tallest volcano (Olympus Mons) and the deepest canyon in the solar system.',
        list: [['Diameter', '6,779 km'], ['Distance from Sun', '1.524 AU — 228 million km'], ['Year', '687 Earth days'], ['Day', '24 h 37 min'], ['Moons', '2 (Phobos, Deimos)']]
      },
      jupiter: {
        name: 'Jupiter', type: 'Gas giant',
        note: 'The largest planet — more massive than all the others together. Its Great Red Spot is a storm wider than Earth.',
        list: [['Diameter', '139,820 km — 11 Earths'], ['Distance from Sun', '5.20 AU — 778 million km'], ['Year', '11.9 Earth years'], ['Day', '9 h 56 min'], ['Moons', '90+']]
      },
      saturn: {
        name: 'Saturn', type: 'Gas giant',
        note: 'Famous for its rings of ice and rock. Saturn is so light that it would float in water — if there were an ocean big enough.',
        list: [['Diameter', '116,460 km — 9.1 Earths'], ['Distance from Sun', '9.54 AU — 1.43 billion km'], ['Year', '29.5 Earth years'], ['Day', '10 h 34 min'], ['Moons', '140+']]
      },
      uranus: {
        name: 'Uranus', type: 'Ice giant',
        note: 'It rolls on its side, turned about 98°, so each pole gets 42 years of sunlight and 42 years of darkness.',
        list: [['Diameter', '50,724 km — 4 Earths'], ['Distance from Sun', '19.2 AU — 2.87 billion km'], ['Year', '84 Earth years'], ['Day', '17 h 14 min'], ['Moons', '28']]
      },
      neptune: {
        name: 'Neptune', type: 'Ice giant',
        note: 'The farthest planet and the windiest: winds reach about 2,000 km/h. It was found by mathematics before it was seen by telescope, in 1846.',
        list: [['Diameter', '49,244 km — 3.9 Earths'], ['Distance from Sun', '30.1 AU — 4.5 billion km'], ['Year', '165 Earth years'], ['Day', '16 h 6 min'], ['Moons', '16']]
      }
    };

    const R = (au) => 26 + 62 * Math.pow(au, 0.42);
    const HOME = { yaw: -0.75, pitch: 1.02, dist: 760 };
    const view = { yaw: HOME.yaw, pitch: HOME.pitch, dist: HOME.dist, sel: 'earth', target: { x: 0, y: 0, z: 0 } };
    let W = 0, H = 0, focal = 400;
    let speed = SPEED_IN ? clamp(Number(SPEED_IN.value) || 0, 0, 60) : 4;
    let orbitsOn = !ORBITS_IN || ORBITS_IN.checked;
    let labelsOn = !LABELS_IN || LABELS_IN.checked;
    let simDays = 0;
    let lastT = 0;
    let running = false;
    let raf = 0;
    const pts = [];
    const stars = [];
    for (let i = 0; i < 320; i += 1) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = 1450;
      stars.push({ x: Math.cos(th) * s * r, y: u * r, z: Math.sin(th) * s * r, a: 0.25 + Math.random() * 0.55, r: 0.5 + Math.random() * 1.1 });
    }

    const resize = () => {
      W = stage.clientWidth || 320;
      H = stage.clientHeight || Math.round(W * 0.75);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      focal = Math.min(W, H) * 0.95;
    };

    const nowDays = () => (Date.now() - Date.UTC(2000, 0, 1, 12)) / 86400000 + simDays;

    const position = (b) => {
      const l = rad(b.L0 + b.n * nowDays());
      const r = R(b.au);
      const inc = rad(b.inc || 0);
      return { x: r * Math.cos(l), y: r * Math.sin(l) * Math.sin(inc), z: r * Math.sin(l) };
    };

    const project = (x0, y0, z0) => {
      const x = x0 - view.target.x, y = y0 - view.target.y, z = z0 - view.target.z;
      const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      const depth = view.dist - z2;
      const s = focal / Math.max(depth, 50);
      return { x: W / 2 + x1 * s, y: H / 2 - y2 * s, s: s, depth: depth, ok: depth > 50 };
    };

    const showFacts = (key) => {
      const f = FACTS[key] || FACTS.earth;
      if (F_NAME) F_NAME.textContent = f.name;
      if (F_TYPE) F_TYPE.textContent = f.type;
      if (F_NOTE) F_NOTE.textContent = f.note;
      if (F_LIST) {
        F_LIST.textContent = '';
        f.list.forEach((row) => {
          const li = document.createElement('li');
          const b = document.createElement('strong');
          b.textContent = row[0] + ': ';
          li.appendChild(b);
          li.appendChild(document.createTextNode(row[1]));
          F_LIST.appendChild(li);
        });
      }
    };

    const markPick = () => {
      if (!PICK) return;
      $$('button[data-body]', PICK).forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.body === view.sel));
      });
    };

    const pick = (key) => {
      view.sel = key;
      const b = BODIES.find((x) => x.key === key);
      view.dist = b ? clamp(R(b.au) * 2 + 140, 240, 1600) : HOME.dist;
      showFacts(key);
      markPick();
      track('solar-system');
    };

    if (PICK) {
      ['sun'].concat(BODIES.map((b) => b.key)).forEach((key) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.dataset.body = key;
        b.textContent = FACTS[key].name;
        b.setAttribute('aria-pressed', String(key === view.sel));
        b.addEventListener('click', () => pick(key));
        PICK.appendChild(b);
      });
    }

    if (RESET_BTN) {
      RESET_BTN.addEventListener('click', () => {
        view.yaw = HOME.yaw;
        view.pitch = HOME.pitch;
        view.dist = HOME.dist;
        view.sel = 'earth';
        view.target = { x: 0, y: 0, z: 0 };
        showFacts('earth');
        markPick();
      });
    }

    if (SPEED_IN) {
      SPEED_IN.addEventListener('input', () => {
        speed = clamp(Number(SPEED_IN.value) || 0, 0, 60);
        if (SPEED_OUT) SPEED_OUT.textContent = speed ? speed + (speed === 1 ? ' day / second' : ' days / second') : 'Paused';
        track('solar-system');
      });
      if (SPEED_OUT) SPEED_OUT.textContent = speed ? speed + ' days / second' : 'Paused';
    }
    if (ORBITS_IN) ORBITS_IN.addEventListener('change', () => { orbitsOn = !!ORBITS_IN.checked; });
    if (LABELS_IN) LABELS_IN.addEventListener('change', () => { labelsOn = !!LABELS_IN.checked; });

    const drawCircle = (x, y, r) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const draw = (t) => {
      raf = 0;
      if (!running) return;
      const dt = lastT ? Math.min(0.06, (t - lastT) / 1000) : 0;
      lastT = t;
      simDays += speed * dt;

      /* camera target glides to the selected planet, or back to the Sun */
      let tx = 0, ty = 0, tz = 0;
      if (view.sel && view.sel !== 'sun') {
        const b = BODIES.find((x) => x.key === view.sel);
        if (b) { const p = position(b); tx = p.x; ty = p.y; tz = p.z; }
      }
      view.target.x += (tx - view.target.x) * 0.08;
      view.target.y += (ty - view.target.y) * 0.08;
      view.target.z += (tz - view.target.z) * 0.08;

      ctx.fillStyle = '#04050a';
      ctx.fillRect(0, 0, W, H);

      /* stars */
      for (let i = 0; i < stars.length; i += 1) {
        const st = stars[i];
        const p = project(st.x, st.y, st.z);
        if (!p.ok) continue;
        ctx.globalAlpha = st.a;
        ctx.fillStyle = '#dbe4ff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      /* orbits */
      if (orbitsOn) {
        for (let bi = 0; bi < BODIES.length; bi += 1) {
          const b = BODIES[bi];
          const r = R(b.au);
          const inc = rad(b.inc || 0);
          ctx.beginPath();
          let started = false;
          for (let i = 0; i <= 96; i += 1) {
            const a = i / 96 * Math.PI * 2;
            const p = project(r * Math.cos(a), Math.sin(a) * r * Math.sin(inc), r * Math.sin(a));
            if (!p.ok) { started = false; continue; }
            if (!started) { ctx.moveTo(p.x, p.y); started = true; } else { ctx.lineTo(p.x, p.y); }
          }
          ctx.strokeStyle = b.key === view.sel ? 'rgba(200,255,46,.75)' : 'rgba(246,243,236,.15)';
          ctx.lineWidth = b.key === view.sel ? 2 : 1;
          ctx.stroke();
        }
      }

      /* sun glow */
      const sp = project(0, 0, 0);
      if (sp.ok) {
        const gr = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, 95 * sp.s);
        gr.addColorStop(0, 'rgba(255,232,120,.5)');
        gr.addColorStop(0.35, 'rgba(255,150,40,.16)');
        gr.addColorStop(1, 'rgba(255,140,0,0)');
        ctx.fillStyle = gr;
        drawCircle(sp.x, sp.y, 95 * sp.s);
      }

      /* bodies, far to near */
      const items = [];
      items.push({ key: 'sun', p: sp, kind: 'sun' });
      for (let bi = 0; bi < BODIES.length; bi += 1) {
        const b = BODIES[bi];
        items.push({ key: b.key, b: b, p: project.apply(null, [position(b).x, position(b).y, position(b).z]), kind: 'planet' });
      }
      items.sort((a, c) => c.p.depth - a.p.depth);
      pts.length = 0;

      /* keep labels from stacking on top of each other */
      const placed = [];
      const fits = (text, x, y, force) => {
        const w = ctx.measureText(text).width;
        const box = { x0: x - w / 2 - 3, x1: x + w / 2 + 3, y0: y - 12, y1: y + 4 };
        for (let i = 0; i < placed.length; i += 1) {
          const q = placed[i];
          if (box.x0 < q.x1 && box.x1 > q.x0 && box.y0 < q.y1 && box.y1 > q.y0) return !!force;
        }
        placed.push(box);
        return true;
      };
      ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textAlign = 'center';

      for (let i = 0; i < items.length; i += 1) {
        const it = items[i];
        const p = it.p;
        if (!p.ok) continue;
        if (it.kind === 'sun') {
          const r = Math.max(4, 17 * p.s);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          g.addColorStop(0, '#fffbe6');
          g.addColorStop(0.55, '#ffd24a');
          g.addColorStop(1, '#ff8a1a');
          ctx.fillStyle = g;
          drawCircle(p.x, p.y, r);
          if (labelsOn && fits('Sun', p.x, p.y + r + 15, view.sel === 'sun')) {
            ctx.fillStyle = 'rgba(246,243,236,.7)';
            ctx.fillText('Sun', p.x, p.y + r + 15);
          }
          pts.push({ key: 'sun', x: p.x, y: p.y, r: Math.max(18, r + 6) });
          continue;
        }
        const b = it.b;
        const r = Math.max(1.5, b.r * p.s);
        let lx = 0, ly = -1;
        if (sp.ok) {
          const dx = sp.x - p.x, dy = sp.y - p.y;
          const len = Math.hypot(dx, dy) || 1;
          lx = dx / len;
          ly = dy / len;
        }
        if (b.ring) {
          ctx.beginPath();
          let started = false;
          const rr = r * 2.25;
          const tilt = rad(24);
          for (let k = 0; k <= 56; k += 1) {
            const a = k / 56 * Math.PI * 2;
            const rx = rr * Math.cos(a);
            const rz = rr * Math.sin(a);
            const ry = rz * Math.sin(tilt);
            const rp = project(position(b).x + rx, position(b).y + ry, position(b).z + rz * Math.cos(tilt));
            if (!rp.ok) { started = false; continue; }
            if (!started) { ctx.moveTo(rp.x, rp.y); started = true; } else { ctx.lineTo(rp.x, rp.y); }
          }
          ctx.strokeStyle = 'rgba(240,222,180,.6)';
          ctx.lineWidth = Math.max(1.2, r * 0.42);
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(p.x + lx * r * 0.42, p.y + ly * r * 0.42, r * 0.06, p.x, p.y, r * 1.06);
        g.addColorStop(0, b.c[0]);
        g.addColorStop(0.55, b.c[1]);
        g.addColorStop(1, b.c[2]);
        ctx.fillStyle = g;
        drawCircle(p.x, p.y, r);
        if (b.key === view.sel) {
          ctx.strokeStyle = 'rgba(200,255,46,.92)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (labelsOn && fits(b.name, p.x, p.y + r + 15, b.key === view.sel)) {
          ctx.fillStyle = b.key === view.sel ? '#c8ff2e' : 'rgba(246,243,236,.72)';
          ctx.fillText(b.name, p.x, p.y + r + 15);
        }
        pts.push({ key: b.key, x: p.x, y: p.y, r: Math.max(15, r + 7) });
      }

      raf = window.requestAnimationFrame(draw);
    };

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

    /* controls: drag to orbit, pinch or scroll to zoom */
    const pointers = new Map();
    let drag = null;
    let pinch0 = 0;
    let pinchDist = 0;

    const pickAt = (x, y) => {
      let best = null;
      let bestD = 1e9;
      for (let i = 0; i < pts.length; i += 1) {
        const q = pts[i];
        const d = Math.hypot(q.x - x, q.y - y);
        if (d <= q.r + 8 && d < bestD) { best = q.key; bestD = d; }
      }
      if (best) pick(best);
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
        if (pinchDist > 0) view.dist = clamp(pinch0 * (pinchDist / Math.max(d, 24)), 240, 1600);
        return;
      }
      if (!drag) return;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      view.yaw += dx * 0.006;
      view.pitch = clamp(view.pitch + dy * 0.004, 0.16, 1.45);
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
      view.dist = clamp(view.dist * (e.deltaY > 0 ? 1.12 : 0.89), 240, 1600);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { view.yaw -= 0.08; e.preventDefault(); }
      else if (e.key === 'ArrowRight') { view.yaw += 0.08; e.preventDefault(); }
      else if (e.key === 'ArrowUp') { view.pitch = clamp(view.pitch + 0.06, 0.16, 1.45); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { view.pitch = clamp(view.pitch - 0.06, 0.16, 1.45); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') { view.dist = clamp(view.dist * 0.88, 240, 1600); e.preventDefault(); }
      else if (e.key === '-') { view.dist = clamp(view.dist * 1.14, 240, 1600); e.preventDefault(); }
    });

    const tickDate = () => {
      if (!DATE_OUT) return;
      const d = new Date(Date.now() + simDays * 86400000);
      DATE_OUT.textContent = 'Positions for ' + d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    };
    window.setInterval(tickDate, 1000);
    tickDate();

    resize();
    showFacts(view.sel);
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

  /* =====================================================================
     Flight radar: live aircraft on a dark map
     ===================================================================== */
  const initRadar = () => {
    const stage = $('#fr-stage');
    const canvas = $('#fr-canvas');
    if (!stage || !canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const STATUS = $('#fr-status');
    const COUNT = $('#fr-count');
    const NEXT = $('#fr-next');
    const PLACE = $('#fr-place');
    const LOCATE = $('#fr-locate');
    const ZIN = $('#fr-zoom-in');
    const ZOUT = $('#fr-zoom-out');
    const DEMO = $('#fr-demo');
    const D_NAME = $('#fr-name');
    const D_META = $('#fr-meta');
    const D_LIST = $('#fr-dlist');

    const PLACES = [
      ['kingston', 'Kingston, Jamaica', 17.98, -76.80, 150],
      ['london', 'London, UK', 51.50, -0.12, 150],
      ['newyork', 'New York, USA', 40.71, -74.00, 150],
      ['miami', 'Miami, USA', 25.76, -80.19, 150],
      ['toronto', 'Toronto, Canada', 43.65, -79.38, 150],
      ['saopaulo', 'São Paulo, Brazil', -23.55, -46.63, 150],
      ['lagos', 'Lagos, Nigeria', 6.52, 3.38, 150],
      ['accra', 'Accra, Ghana', 5.60, -0.19, 150],
      ['nairobi', 'Nairobi, Kenya', -1.29, 36.82, 150],
      ['joburg', 'Johannesburg, South Africa', -26.20, 28.05, 150],
      ['paris', 'Paris, France', 48.86, 2.35, 150],
      ['dubai', 'Dubai, UAE', 25.20, 55.27, 150],
      ['doha', 'Doha, Qatar', 25.29, 51.53, 150],
      ['mumbai', 'Mumbai, India', 19.08, 72.88, 150],
      ['tokyo', 'Tokyo, Japan', 35.68, 139.69, 150],
      ['sydney', 'Sydney, Australia', -33.87, 151.21, 150]
    ];

    const state = {
      lat: 17.98, lon: -76.80, z: 5.4,
      aircraft: [], source: '', updated: 0, sel: '', hover: '',
      countdown: 0, busy: false, error: '', route: null
    };
    const trails = {};
    const routeCache = new Map();
    let routeTried = '';
    let W = 0, H = 0, running = false, raf = 0, lastT = 0, dirty = true, fetchTimer = 0;
    let frame = 0;
    const markers = [];
    const tiles = new Map();
    const TILE = 256;

    const resize = () => {
      W = stage.clientWidth || 320;
      H = stage.clientHeight || Math.round(W * 0.72);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dirty = true;
    };

    const worldSize = () => 256 * Math.pow(2, state.z);
    const lonX = (lon) => (lon + 180) / 360 * worldSize();
    const latY = (lat) => {
      const s = Math.sin(clamp(lat, -85, 85) * D2R);
      return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * worldSize();
    };
    const unp = (wx, wy) => {
      const ws = worldSize();
      const lon = wx / ws * 360 - 180;
      const n = Math.PI - 2 * Math.PI * (wy / ws);
      const lat = Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))) * 180 / Math.PI;
      return { lat: clamp(lat, -85, 85), lon: ((lon + 540) % 360) - 180 };
    };
    const toScreen = (lat, lon) => ({
      x: W / 2 + lonX(lon) - lonX(state.lon),
      y: H / 2 + latY(lat) - latY(state.lat)
    });
    const radiusOf = () => {
      const ws = worldSize();
      const nmPerPx = 60 * Math.max(0.15, Math.cos(rad(state.lat))) * 360 / ws;
      return (Math.min(W, H) / 2) * nmPerPx;
    };
    const zFor = (nm) => {
      const cos = Math.max(0.15, Math.cos(rad(state.lat)));
      const ws = 60 * cos * 360 * (Math.min(W, H) / 2) / Math.max(20, nm);
      return clamp(Math.log2(ws / 256), 1.2, 9);
    };

    const altColor = (a) => {
      if (a.ground) return '#9c9cb0';
      const alt = Number(a.alt) || 0;
      if (alt >= 35000) return '#ff2e88';
      if (alt >= 25000) return '#ffe64d';
      if (alt >= 10000) return '#c8ff2e';
      return '#19e7ff';
    };

    const wind = (track) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((track % 360) + 360) % 360) / 45) % 8];

    const nmPerPx = () => 60 * Math.max(0.15, Math.cos(rad(state.lat))) * 360 / worldSize();

    const advance = (a, sec) => {
      const lat0 = clamp(Number(a.lat), -85, 85);
      const lon0 = Number(a.lon);
      const kt = Number(a.gs) || 0;
      if (!kt || a.ground || !Number.isFinite(lat0) || !Number.isFinite(lon0)) return { lat: lat0, lon: lon0 };
      const nm = kt * Math.max(0, sec) / 3600;
      const hd = rad(Number(a.track) || 0);
      const lat = clamp(lat0 + (nm * Math.cos(hd)) / 60, -85, 85);
      const lon = ((lon0 + (nm * Math.sin(hd)) / (60 * Math.max(0.2, Math.cos(rad(lat)))) + 540) % 360) - 180;
      return { lat: lat, lon: lon };
    };

    const drift = (a, now) => {
      const sec = Math.min(25, Math.max(0, (now - (Number(a.t) || now)) / 1000));
      return advance(a, sec);
    };

    const bearing = (lat1, lon1, lat2, lon2) => {
      const p1 = rad(lat1), p2 = rad(lat2), dl = rad(lon2 - lon1);
      const y = Math.sin(dl) * Math.cos(p2);
      const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
      return ((Math.atan2(y, x) / D2R) + 360) % 360;
    };

    const nmBetween = (lat1, lon1, lat2, lon2) => {
      const p1 = rad(lat1), p2 = rad(lat2);
      const dp = rad(lat2 - lat1), dl = rad(lon2 - lon1);
      const a = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
      return 3440.065 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const gcPoint = (lat1, lon1, lat2, lon2, f) => {
      const p1 = rad(lat1), l1 = rad(lon1), p2 = rad(lat2), l2 = rad(lon2);
      const d = 2 * Math.asin(Math.sqrt(Math.pow(Math.sin((p2 - p1) / 2), 2) + Math.cos(p1) * Math.cos(p2) * Math.pow(Math.sin((l2 - l1) / 2), 2)));
      if (!d) return { lat: lat1, lon: lon1 };
      const A = Math.sin((1 - f) * d) / Math.sin(d);
      const B = Math.sin(f * d) / Math.sin(d);
      const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
      const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
      const z = A * Math.sin(p1) + B * Math.sin(p2);
      return { lat: Math.atan2(z, Math.sqrt(x * x + y * y)) / D2R, lon: Math.atan2(y, x) / D2R };
    };

    const destPoint = (lat, lon, brgDeg, nm) => {
      const d = Math.max(0, nm) / 3440.065;
      const br = rad(brgDeg), p1 = rad(lat), l1 = rad(lon);
      const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(br));
      const l2 = l1 + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
      return { lat: p2 / D2R, lon: ((l2 / D2R + 540) % 360) - 180 };
    };

    /* a screen position that stays near the view even when the point wraps past the dateline */
    const screenOf = (lat, lon) => {
      const p = toScreen(lat, lon);
      const ws = worldSize();
      for (let i = 0; i < 3; i += 1) {
        if (p.x - W / 2 > ws / 2) p.x -= ws;
        else if (p.x - W / 2 < -ws / 2) p.x += ws;
      }
      return p;
    };

    /* the route for a callsign from the public adsbdb database (airline, origin, destination) */
    const loadRoute = async (callsign) => {
      const cs = String(callsign || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!cs) {
        routeTried = '';
        state.route = null;
        showDetail();
        return;
      }
      if (routeTried === cs) return;
      routeTried = cs;
      state.route = null;
      if (routeCache.has(cs)) {
        state.route = routeCache.get(cs);
        showDetail();
        return;
      }
      const done = (r) => {
        routeCache.set(cs, r);
        if (routeTried === cs) {
          state.route = r;
          showDetail();
          dirty = true;
        }
      };
      try {
        const res = await fetch('https://api.adsbdb.com/v0/callsign/' + encodeURIComponent(cs), { cache: 'no-store' });
        if (res.ok) {
          const j = await res.json();
          const fr = j && j.response && j.response.flightroute ? j.response.flightroute : null;
          if (fr && fr.origin && fr.destination) {
            done({
              callsign: fr.callsign || cs,
              airline: fr.airline && fr.airline.name ? fr.airline.name : '',
              o: { iata: fr.origin.iata_code, icao: fr.origin.icao_code, name: fr.origin.name, city: fr.origin.municipality, country: fr.origin.country_name, lat: Number(fr.origin.latitude), lon: Number(fr.origin.longitude) },
              d: { iata: fr.destination.iata_code, icao: fr.destination.icao_code, name: fr.destination.name, city: fr.destination.municipality, country: fr.destination.country_name, lat: Number(fr.destination.latitude), lon: Number(fr.destination.longitude) }
            });
            return;
          }
        }
      } catch (e) { /* the route lookup is optional */ }
      done(null);
    };

    const setStatus = () => {
      const n = state.aircraft.length;
      if (COUNT) COUNT.textContent = n ? n + (n === 1 ? ' aircraft' : ' aircraft') : 'No aircraft in range';
      if (!STATUS) return;
      if (state.error) {
        STATUS.textContent = state.error;
        return;
      }
      if (!state.updated) {
        STATUS.textContent = 'Asking the public flight feed…';
        return;
      }
      const d = new Date(state.updated);
      const p2 = (x) => String(x).padStart(2, '0');
      STATUS.textContent = 'Live · ' + (state.source === 'opensky' ? 'OpenSky Network' : 'adsb.lol') + ' · updated ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + ' · within ' + Math.round(Math.min(250, radiusOf())) + ' nm · routes from adsbdb.com';
    };

    const showDetail = () => {
      const a = state.aircraft.find((x) => x.id === state.sel);
      if (!a) {
        if (D_NAME) D_NAME.textContent = 'Tap an aircraft';
        if (D_META) D_META.textContent = 'Positions come from volunteer ADS-B receivers; tap a plane to read its altitude, speed and heading.';
        if (D_LIST) D_LIST.textContent = '';
        return;
      }
      if (D_NAME) D_NAME.textContent = a.callsign || a.id || 'Unknown';
      const meta = [];
      if (a.type) meta.push(a.type);
      if (a.reg) meta.push(a.reg);
      if (a.operator) meta.push(a.operator);
      if (D_META) D_META.textContent = meta.length ? meta.join(' · ') : 'No aircraft details in the public feed.';
      if (!D_LIST) return;
      D_LIST.textContent = '';
      const alt = Number(a.alt) || 0;
      loadRoute(a.callsign);
      const pos = drift(a, Date.now());
      const dnm = nmBetween(state.lat, state.lon, pos.lat, pos.lon);
      const brg = bearing(state.lat, state.lon, pos.lat, pos.lon);
      const age = Math.max(0, Math.round((Date.now() - (Number(a.t) || Date.now())) / 1000));
      const vr = Number(a.vrate) || 0;
      const gs = Number(a.gs) || 0;
      const rt = state.route;
      const cs = String(a.callsign || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      let routeText = '—';
      if (rt && rt.o && rt.d) routeText = rt.o.iata + ' → ' + rt.d.iata + ' · ' + rt.o.city + ', ' + rt.o.country + ' → ' + rt.d.city + ', ' + rt.d.country;
      else if (cs && routeTried !== cs) routeText = 'Looking up…';
      else if (cs) routeText = 'Not in the public callsign database';
      const ahead = gs > 30 ? destPoint(pos.lat, pos.lon, Number(a.track) || 0, gs * 8 / 60) : null;
      const rows = [
        ['Altitude', a.ground ? 'On the ground' : Math.round(alt).toLocaleString('en-US') + ' ft · FL' + String(Math.round(alt / 100)).padStart(3, '0')],
        ['Trend', Math.abs(vr) < 50 ? 'Level' : (vr > 0 ? 'Climbing ' : 'Descending ') + Math.abs(Math.round(vr)).toLocaleString('en-US') + ' ft/min'],
        ['Ground speed', Math.round(gs) + ' kt · ' + Math.round(gs * 1.852) + ' km/h'],
        ['Heading', Math.round(Number(a.track) || 0) + '° ' + wind(Number(a.track) || 0)],
        ['Airline', rt && rt.airline ? rt.airline : '—'],
        ['Route', routeText],
        ['Path ahead (8 min)', ahead ? ahead.lat.toFixed(2) + ', ' + ahead.lon.toFixed(2) + ' · ' + Math.round(gs * 8 / 60) + ' nm' : '—'],
        ['From the map centre', Math.round(dnm) + ' nm at ' + Math.round(brg) + '° ' + wind(brg)],
        ['Squawk', a.squawk || '—'],
        ['Position', pos.lat.toFixed(3) + ', ' + pos.lon.toFixed(3)],
        ['Fix age', age + ' s · moved by dead reckoning from speed and heading since then']
      ];
      rows.forEach((row) => {
        const li = document.createElement('li');
        const b = document.createElement('strong');
        b.textContent = row[0] + ': ';
        li.appendChild(b);
        li.appendChild(document.createTextNode(row[1]));
        D_LIST.appendChild(li);
      });
    };

    const load = async () => {
      if (state.busy) return;
      state.busy = true;
      const dist = Math.round(clamp(radiusOf(), 20, 250));
      let ok = false;
      let message = '';
      const old = new Map(state.aircraft.map((a) => [a.id, a]));
      try {
        const res = await fetch('/api/flights?lat=' + state.lat.toFixed(3) + '&lon=' + state.lon.toFixed(3) + '&dist=' + dist, { cache: 'no-store' });
        const type = res.headers.get('content-type') || '';
        if (type.indexOf('json') > -1) {
          const data = await res.json();
          if (res.ok && data && Array.isArray(data.aircraft)) {
            const now = Date.now();
            data.aircraft.forEach((a) => {
              const prev = old.get(a.id);
              if (prev && Number.isFinite(Number(prev.lat))) {
                const tr = trails[a.id] || (trails[a.id] = []);
                tr.push({ lat: Number(prev.lat), lon: Number(prev.lon) });
                if (tr.length > 12) tr.shift();
              }
              a.t = now;
            });
            const keep = {};
            data.aircraft.forEach((a) => { if (trails[a.id]) keep[a.id] = trails[a.id]; });
            Object.keys(trails).forEach((id) => { if (!keep[id]) delete trails[id]; });
            state.aircraft = data.aircraft;
            state.source = data.source || 'feed';
            state.updated = data.updated || now;
            state.error = '';
            ok = true;
          } else if (data && data.error) {
            message = String(data.error);
          }
        }
      } catch (e) {
        message = '';
      }
      if (!ok) {
        state.aircraft = [];
        state.updated = 0;
        Object.keys(trails).forEach((id) => { delete trails[id]; });
        state.error = message || 'The live flight feed is not answering right now. Tap Run so the preview runs the site with its server, or try again in a minute.';
      }
      state.busy = false;
      state.countdown = 6;
      setStatus();
      showDetail();
      dirty = true;
    };

    const scheduleFetch = (ms) => {
      if (fetchTimer) clearTimeout(fetchTimer);
      fetchTimer = setTimeout(() => { fetchTimer = 0; load(); }, ms || 0);
    };

    const tileUrl = (z, x, y) =>
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/' + z + '/' + y + '/' + x;
    const getTile = (url) => {
      let t = tiles.get(url);
      if (t) { t.used = frame; return t; }
      const img = new Image();
      t = { img: img, ok: false, used: frame };
      img.onload = () => { t.ok = true; dirty = true; };
      img.src = url;
      tiles.set(url, t);
      return t;
    };

    const drawTiles = () => {
      const z = state.z;
      const zInt = clamp(Math.round(z), 1, 8);
      const tilePx = 256 * Math.pow(2, z - zInt);
      const cxw = lonX(state.lon);
      const cyw = latY(state.lat);
      const left = cxw - W / 2;
      const top = cyw - H / 2;
      const max = Math.pow(2, zInt);
      const tx0 = Math.floor(left / tilePx);
      const tx1 = Math.floor((left + W) / tilePx);
      const ty0 = Math.floor(top / tilePx);
      const ty1 = Math.floor((top + H) / tilePx);
      for (let ty = ty0; ty <= ty1; ty += 1) {
        if (ty < 0 || ty >= max) continue;
        for (let tx = tx0; tx <= tx1; tx += 1) {
          const wx = ((tx % max) + max) % max;
          const t = getTile(tileUrl(zInt, wx, ty));
          if (!t.ok) continue;
          const dx = tx * tilePx - left;
          const dy = ty * tilePx - top;
          ctx.drawImage(t.img, dx, dy, tilePx + 0.5, tilePx + 0.5);
        }
      }
      if (tiles.size > 260) {
        tiles.forEach((v, k) => {
          if (frame - v.used > 90) tiles.delete(k);
        });
      }
    };

    const drawPlane = (x, y, trackDeg, color, size) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(trackDeg * D2R);
      const shape = () => {
        ctx.beginPath();
        ctx.moveTo(0, -size * 1.15);
        ctx.lineTo(size * 0.22, -size * 0.22);
        ctx.lineTo(size * 0.96, size * 0.16);
        ctx.lineTo(size * 0.96, size * 0.42);
        ctx.lineTo(size * 0.22, size * 0.3);
        ctx.lineTo(size * 0.28, size * 0.84);
        ctx.lineTo(size * 0.64, size * 0.96);
        ctx.lineTo(size * 0.64, size * 1.14);
        ctx.lineTo(0, size * 1.02);
        ctx.lineTo(-size * 0.64, size * 1.14);
        ctx.lineTo(-size * 0.64, size * 0.96);
        ctx.lineTo(-size * 0.28, size * 0.84);
        ctx.lineTo(-size * 0.22, size * 0.3);
        ctx.lineTo(-size * 0.96, size * 0.42);
        ctx.lineTo(-size * 0.96, size * 0.16);
        ctx.lineTo(-size * 0.22, -size * 0.22);
        ctx.closePath();
      };
      shape();
      ctx.strokeStyle = 'rgba(0,0,0,.78)';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    };

    /* demo aircraft use the same dead-reckoning helper as live ones */
    void 0;

    const draw = (t) => {
      raf = 0;
      if (!running || document.hidden) return;
      const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 0;
      lastT = t;
      frame += 1;
      const now = Date.now();
      const npix = nmPerPx();
      const rng = Math.min(250, radiusOf());

      ctx.fillStyle = '#05060a';
      ctx.fillRect(0, 0, W, H);
      drawTiles();

      /* trails: the path each aircraft has flown between feeds */
      Object.keys(trails).forEach((id) => {
        const tr = trails[id];
        if (!tr || tr.length < 2) return;
        const isSel = id === state.sel;
        ctx.strokeStyle = isSel ? 'rgba(200,255,46,.6)' : 'rgba(220,232,255,.16)';
        ctx.lineWidth = isSel ? 1.8 : 1;
        ctx.beginPath();
        tr.forEach((pt, i) => {
          const q = screenOf(pt.lat, pt.lon);
          if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
        });
        ctx.stroke();
      });

      /* the selected flight's route: origin, destination and the great-circle path */
      const rt = state.route;
      if (rt && rt.o && rt.d && Number.isFinite(rt.o.lat) && Number.isFinite(rt.d.lat)) {
        ctx.strokeStyle = 'rgba(25,231,255,.4)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        for (let k = 0; k <= 80; k += 1) {
          const g = gcPoint(rt.o.lat, rt.o.lon, rt.d.lat, rt.d.lon, k / 80);
          const q = screenOf(g.lat, g.lon);
          if (k === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        [rt.o, rt.d].forEach((ap) => {
          const q = screenOf(ap.lat, ap.lon);
          ctx.fillStyle = '#19e7ff';
          ctx.beginPath();
          ctx.arc(q.x, q.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,.8)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
          ctx.fillStyle = 'rgba(25,231,255,.95)';
          ctx.textAlign = 'center';
          ctx.fillText(ap.iata || ap.icao || '', q.x, q.y - 9);
        });
      }

      /* range ring with cardinal marks and its size */
      const R = rng / Math.max(0.01, npix);
      ctx.strokeStyle = 'rgba(200,255,46,.3)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, R, 0, Math.PI * 2);
      for (let k = 0; k < 4; k += 1) {
        const ang = k * Math.PI / 2;
        ctx.moveTo(W / 2 + Math.cos(ang) * (R - 6), H / 2 + Math.sin(ang) * (R - 6));
        ctx.lineTo(W / 2 + Math.cos(ang) * (R + 6), H / 2 + Math.sin(ang) * (R + 6));
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.fillStyle = 'rgba(200,255,46,.72)';
      ctx.textAlign = 'center';
      ctx.fillText('N', W / 2, Math.max(12, H / 2 - R + 16));
      ctx.fillText('S', W / 2, Math.min(H - 8, H / 2 + R - 26));
      ctx.fillText('E', Math.min(W - 12, W / 2 + R - 14), H / 2 + 4);
      ctx.fillText('W', Math.max(12, W / 2 - R + 14), H / 2 + 4);
      ctx.textAlign = 'left';
      ctx.fillText('Range ring: ' + Math.round(rng) + ' nm', 8, 16);

      markers.length = 0;
      const labelReqs = [];
      const z = state.z;
      let selA = null;
      for (let i = 0; i < state.aircraft.length; i += 1) {
        const a = state.aircraft[i];
        if (now - (Number(a.t) || now) > 90000) continue;
        const d = drift(a, now);
        const lat = d.lat;
        const lon = d.lon;
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const p = screenOf(lat, lon);
        if (p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) continue;
        const sel = a.id === state.sel;
        if (sel) selA = { a: a, pos: d };
        const col = altColor(a);
        const size = sel ? 8.4 : clamp(4.4 + (z - 4) * 0.9, 4.4, 8.6);
        /* a short heading line: two minutes of flight at this ground speed */
        const hd = rad(Number(a.track) || 0);
        const len = Math.min(34, ((Number(a.gs) || 0) * 2 / 60) / Math.max(0.05, npix));
        ctx.strokeStyle = sel ? 'rgba(200,255,46,.85)' : 'rgba(220,232,255,.35)';
        ctx.lineWidth = sel ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.sin(hd) * len, p.y - Math.cos(hd) * len);
        ctx.stroke();
        if (sel) {
          ctx.strokeStyle = 'rgba(200,255,46,.95)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
          ctx.stroke();
        }
        drawPlane(p.x, p.y, Number(a.track) || 0, col, size);
        if (a.callsign && (sel || z >= 6.4)) {
          labelReqs.push({ text: a.callsign, x: p.x + 11, y: p.y - 10, c: sel ? '#c8ff2e' : 'rgba(230,238,252,.85)', force: sel, d: Number(a.alt) || 0 });
        }
        markers.push({ id: a.id, x: p.x, y: p.y, lat: lat, lon: lon });
      }

      /* the selected aircraft's path ahead: 8 minutes along its heading */
      if (selA) {
        const gs = Number(selA.a.gs) || 0;
        if (!selA.a.ground && gs > 30) {
          const ahead = destPoint(selA.pos.lat, selA.pos.lon, Number(selA.a.track) || 0, gs * 8 / 60);
          ctx.strokeStyle = 'rgba(200,255,46,.55)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 6]);
          ctx.beginPath();
          for (let k = 0; k <= 32; k += 1) {
            const g = gcPoint(selA.pos.lat, selA.pos.lon, ahead.lat, ahead.lon, k / 32);
            const q = screenOf(g.lat, g.lon);
            if (k === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          const ep = screenOf(ahead.lat, ahead.lon);
          ctx.fillStyle = 'rgba(200,255,46,.9)';
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      /* labels, far to near, without overlaps; the selected one always shows */
      const placed = [];
      ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textAlign = 'left';
      const put = (L) => {
        const w = ctx.measureText(L.text).width;
        const box = { x0: L.x - 3, x1: L.x + w + 3, y0: L.y - 10, y1: L.y + 3 };
        for (let i = 0; i < placed.length; i += 1) {
          const q = placed[i];
          if (box.x0 < q.x1 && box.x1 > q.x0 && box.y0 < q.y1 && box.y1 > q.y0) return;
        }
        placed.push(box);
        ctx.fillStyle = L.c;
        ctx.fillText(L.text, L.x, L.y);
      };
      labelReqs.filter((L) => !L.force).sort((a, c) => c.d - a.d).forEach(put);
      labelReqs.filter((L) => L.force).forEach(put);

      /* scale bar in nautical miles, worked from the map centre's latitude */
      const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500];
      let pickNm = steps[0];
      steps.forEach((s) => { if (Math.abs(s / npix - 84) < Math.abs(pickNm / npix - 84)) pickNm = s; });
      const barW = pickNm / npix;
      const bx = 14, by = 46;
      ctx.fillStyle = 'rgba(8,10,16,.72)';
      ctx.fillRect(bx - 8, by - 20, barW + 16, 32);
      ctx.strokeStyle = 'rgba(246,243,236,.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bx, by - 3);
      ctx.lineTo(bx, by + 3);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + barW, by);
      ctx.moveTo(bx + barW, by - 3);
      ctx.lineTo(bx + barW, by + 3);
      ctx.stroke();
      ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(246,243,236,.85)';
      ctx.fillText(pickNm + ' nm', bx, by - 7);

      /* map credit */
      ctx.font = '10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(246,243,236,.5)';
      ctx.fillText('© Esri, HERE, Garmin, OSM', W - 6, H - 8);

      raf = window.requestAnimationFrame(draw);
    };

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

    /* drag to pan, pinch or scroll to zoom */
    const pointers = new Map();
    let drag = null;
    let pinch0 = 0;
    let pinchDist = 0;

    const tapAt = (x, y) => {
      let best = '';
      let bestD = 15;
      for (let i = 0; i < markers.length; i += 1) {
        const m = markers[i];
        const d = Math.hypot(m.x - x, m.y - y);
        if (d < bestD) { best = m.id; bestD = d; }
      }
      if (best) {
        state.sel = best;
        showDetail();
        track('flight-radar');
        dirty = true;
      }
    };

    canvas.addEventListener('pointerdown', (e) => {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0 };
      if (pointers.size === 2) {
        const a = Array.from(pointers.values());
        pinchDist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        pinch0 = state.z;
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
        if (pinchDist > 0) state.z = clamp(pinch0 + Math.log2(Math.max(d, 24) / pinchDist), 1.2, 9);
        dirty = true;
        return;
      }
      if (!drag) return;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      const c = unp(lonX(state.lon) - dx, latY(state.lat) - dy);
      state.lat = c.lat;
      state.lon = c.lon;
      dirty = true;
    });
    const endPointer = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      if (pointers.size === 0 && drag) {
        const tap = drag.moved < 10;
        drag = null;
        if (tap) {
          const rect = canvas.getBoundingClientRect();
          tapAt(e.clientX - rect.left, e.clientY - rect.top);
        } else {
          scheduleFetch(500);
        }
      } else if (pointers.size < 2) {
        scheduleFetch(600);
      }
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      state.z = clamp(state.z + (e.deltaY > 0 ? -0.25 : 0.25), 1.2, 9);
      dirty = true;
      scheduleFetch(700);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { state.lon -= 1.5; e.preventDefault(); }
      else if (e.key === 'ArrowRight') { state.lon += 1.5; e.preventDefault(); }
      else if (e.key === 'ArrowUp') { state.lat = clamp(state.lat + 1, -80, 80); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { state.lat = clamp(state.lat - 1, -80, 80); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') { state.z = clamp(state.z + 0.3, 1.2, 9); e.preventDefault(); }
      else if (e.key === '-') { state.z = clamp(state.z - 0.3, 1.2, 9); e.preventDefault(); }
      else return;
      dirty = true;
      scheduleFetch(700);
    });

    if (PLACE) {
      PLACES.forEach((p) => {
        const o = document.createElement('option');
        o.value = p[0];
        o.textContent = p[1];
        if (p[0] === 'kingston') o.selected = true;
        PLACE.appendChild(o);
      });
      PLACE.addEventListener('change', () => {
        const p = PLACES.find((x) => x[0] === PLACE.value);
        if (!p) return;
        state.lat = p[2];
        state.lon = p[3];
        state.z = zFor(p[4]);
        state.sel = '';
        state.error = '';
        state.demo = false;
        showDetail();
        setStatus();
        dirty = true;
        track('flight-radar');
        scheduleFetch(0);
      });
    }
    if (ZIN) ZIN.addEventListener('click', () => { state.z = clamp(state.z + 0.35, 1.2, 9); dirty = true; scheduleFetch(700); });
    if (ZOUT) ZOUT.addEventListener('click', () => { state.z = clamp(state.z - 0.35, 1.2, 9); dirty = true; scheduleFetch(700); });
    if (LOCATE) {
      LOCATE.addEventListener('click', () => {
        if (!navigator.geolocation) {
          if (STATUS) STATUS.textContent = 'This browser does not share a location. Pick a place from the list instead.';
          return;
        }
        if (STATUS) STATUS.textContent = 'Asking for your location…';
        navigator.geolocation.getCurrentPosition((pos) => {
          state.lat = clamp(pos.coords.latitude, -80, 80);
          state.lon = pos.coords.longitude;
          state.z = zFor(120);
          state.sel = '';
          state.demo = false;
          showDetail();
          dirty = true;
          track('flight-radar');
          scheduleFetch(0);
        }, () => {
          if (STATUS) STATUS.textContent = 'Location was not shared. Pick a place from the list instead.';
        }, { timeout: 10000, maximumAge: 60000 });
      });
    }

    const tick = () => {
      if (!running || state.busy) return;
      if (!NEXT) return;
      if (state.error) {
        NEXT.textContent = '';
        return;
      }
      state.countdown -= 1;
      if (state.countdown <= 0) {
        NEXT.textContent = 'Refreshing…';
        load();
      } else {
        NEXT.textContent = 'Refresh in ' + state.countdown + 's';
      }
    };

    resize();
    state.z = zFor(150);
    showDetail();
    setStatus();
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
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
      else if (!state.demo) { start(); scheduleFetch(0); }
      else start();
    });
    window.setInterval(tick, 1000);
    scheduleFetch(0);
    start();
  };

  const page = document.body ? (document.body.dataset.page || '') : '';
  if (page === 'sky-solar') initSolar();
  if (page === 'sky-radar') initRadar();
})();
