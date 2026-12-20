/* Tube Media Love — the 3D heart on the Love app page.

   A glossy 3D heart, built from the same outline as the artwork and puffed
   into a solid, turning under a fixed light, with two small hearts orbiting
   it. Drawn on a 2D canvas with real geometry: vertices are rotated, faces
   are lit and sorted back to front. Nothing to load and nothing sent
   anywhere. Drag it to turn it yourself.

   Honours prefers-reduced-motion (one still frame, no drag), stops drawing
   while the tab is hidden, and caps the pixel ratio at 2. */
(() => {
  const page = document.body ? document.body.getAttribute('data-page') : '';
  if (page !== 'love') return;
  const canvas = document.getElementById('lv-scene');
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = !!(reduceQuery && reduceQuery.matches);

  /* ---------- the heart outline, sampled into points ---------- */
  const SEGS = [
    [0, 58, -36, 34, -54, 14, -54, -8],
    [-54, -8, -54, -28, -40, -40, -24, -40],
    [-24, -40, -11, -40, -3, -35, 0, -26],
    [0, -26, 3, -35, 11, -40, 24, -40],
    [24, -40, 40, -40, 54, -28, 54, -8],
    [54, -8, 54, 14, 36, 34, 0, 58]
  ];
  const STEPS = 9;
  const cubic = (a, b, c, d, t) => {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  };
  const outline = [];
  for (let i = 0; i < SEGS.length; i += 1) {
    const s = SEGS[i];
    for (let k = 0; k < STEPS; k += 1) {
      const t = k / STEPS;
      const x = cubic(s[0], s[2], s[4], s[6], t);
      const y = cubic(s[1], s[3], s[5], s[7], t);
      outline.push([(x / 58) * 0.94, -((y - 9) / 58)]);
    }
  }
  const N = outline.length;

  /* ---------- the heart as a solid: rings across its thickness ---------- */
  const K = 5;
  const THICK = 0.3;
  const verts = [];
  const rings = [];
  for (let k = -K; k <= K; k += 1) {
    const a = (k / K) * (Math.PI / 2) * 0.94;
    rings.push({ s: Math.cos(a), z: Math.sin(a) * THICK });
  }
  for (let r = 0; r < rings.length; r += 1) {
    for (let i = 0; i < N; i += 1) {
      verts.push([outline[i][0] * rings[r].s, outline[i][1] * rings[r].s, rings[r].z]);
    }
  }
  const faces = [];
  for (let r = 0; r < rings.length - 1; r += 1) {
    for (let i = 0; i < N; i += 1) {
      const j = (i + 1) % N;
      faces.push([r * N + i, r * N + j, (r + 1) * N + j, (r + 1) * N + i]);
    }
  }

  /* small glowing spheres that circle it, and a few drifting sparks */
  const orbiters = [
    { radius: 1.5, tilt: 0.7, speed: 0.55, phase: 0.4, size: 26, tint: '#19e7ff' },
    { radius: 1.3, tilt: -0.55, speed: -0.42, phase: 2.1, size: 20, tint: '#c8ff2e' },
    { radius: 1.62, tilt: 0.3, speed: 0.34, phase: 4.4, size: 15, tint: '#ff8fc0' }
  ];
  const sparks = [];
  for (let i = 0; i < 34; i += 1) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = 1.5 + ((i * 0.37) % 1.4);
    sparks.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.7, z: (i % 7 - 3) * 0.45, r: 1 + (i % 3) * 0.7 });
  }

  /* ---------- lights ---------- */
  const L = (() => { const v = [-0.46, 0.72, 0.52]; const m = Math.hypot(v[0], v[1], v[2]); return [v[0] / m, v[1] / m, v[2] / m]; })();
  const H = (() => { const v = [L[0], L[1], L[2] + 1]; const m = Math.hypot(v[0], v[1], v[2]); return [v[0] / m, v[1] / m, v[2] / m]; })();
  const BASE = [255, 52, 140];
  const DARK = [96, 8, 54];
  const RIM = [255, 170, 214];
  const CAM = 4.1;
  const FOCAL = 3.4;

  let W = 0, Hh = 0, dpr = 1, S = 1;
  let yaw = -0.42, pitch = 0.18, spin = 0.34, velY = 0, velX = 0;
  let raf = 0, last = 0, running = false, dragging = false, idle = 0;
  let px = new Float32Array(verts.length), py = new Float32Array(verts.length);
  let vx = new Float32Array(verts.length), vy = new Float32Array(verts.length), vz = new Float32Array(verts.length);

  const resize = () => {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (!cw || !ch) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cw;
    Hh = ch;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(Hh * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = Math.min(W, Hh) * 0.44;
    draw();
  };

  const project = () => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cx = Math.cos(pitch), sx = Math.sin(pitch);
    for (let i = 0; i < verts.length; i += 1) {
      const v = verts[i];
      const x1 = v[0] * cy + v[2] * sy;
      const z1 = -v[0] * sy + v[2] * cy;
      const y2 = v[1] * cx - z1 * sx;
      const z2 = v[1] * sx + z1 * cx;
      vx[i] = x1; vy[i] = y2; vz[i] = z2;
      const d = CAM - z2;
      const k = (FOCAL / d) * S;
      px[i] = W / 2 + x1 * k;
      py[i] = Hh / 2 - y2 * k;
    }
  };

  const drawGlow = () => {
    const g = ctx.createRadialGradient(W / 2, Hh / 2, 0, W / 2, Hh / 2, S * 2.1);
    g.addColorStop(0, 'rgba(255,46,136,.30)');
    g.addColorStop(0.55, 'rgba(123,92,255,.14)');
    g.addColorStop(1, 'rgba(123,92,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, Hh);
  };

  const drawOrbiter = (o, t) => {
    const a = t * o.speed + o.phase;
    const x = Math.cos(a) * o.radius;
    const z = Math.sin(a) * o.radius;
    const y = Math.sin(a) * o.radius * Math.sin(o.tilt) * 0.55;
    const rotX = x * Math.cos(yaw) + z * Math.sin(yaw);
    const rotZ = -x * Math.sin(yaw) + z * Math.cos(yaw);
    const rotY = y * Math.cos(pitch) - rotZ * Math.sin(pitch);
    const rotZ2 = y * Math.sin(pitch) + rotZ * Math.cos(pitch);
    const d = CAM - rotZ2;
    if (d < 0.6) return;
    const k = (FOCAL / d) * S;
    const cx = W / 2 + rotX * k;
    const cy = Hh / 2 - rotY * k;
    const r = (o.size * k) / 60;
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    g.addColorStop(0, 'rgba(255,255,255,.95)');
    g.addColorStop(0.42, o.tint);
    g.addColorStop(1, 'rgba(20,16,30,.9)');
    ctx.save();
    ctx.shadowColor = o.tint;
    ctx.shadowBlur = r * 1.2;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawSparks = () => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (let i = 0; i < sparks.length; i += 1) {
      const s = sparks[i];
      const x1 = s.x * cy + s.z * sy;
      const z1 = -s.x * sy + s.z * cy;
      const y2 = s.y * Math.cos(pitch) - z1 * Math.sin(pitch);
      const z2 = s.y * Math.sin(pitch) + z1 * Math.cos(pitch);
      const d = CAM - z2;
      if (d < 0.5) continue;
      const k = (FOCAL / d) * S;
      const a = Math.max(0.12, Math.min(0.7, 0.55 - z2 * 0.16));
      ctx.globalAlpha = a;
      ctx.fillStyle = i % 3 === 0 ? '#19e7ff' : i % 3 === 1 ? '#ff8fc0' : '#c8ff2e';
      ctx.beginPath();
      ctx.arc(W / 2 + x1 * k, Hh / 2 - y2 * k, Math.max(0.5, (s.r * k) / 90), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const drawHeart = () => {
    project();
    const list = [];
    for (let f = 0; f < faces.length; f += 1) {
      const q = faces[f];
      const a = q[0], b = q[1], c = q[2], d = q[3];
      const ax = vx[a], ay = vy[a], az = vz[a];
      const bx = vx[b], by = vy[b], bz = vz[b];
      const cx2 = vx[c], cy2 = vy[c], cz2 = vz[c];
      const dx = vx[d], dy = vy[d], dz = vz[d];
      /* normal from two edges of the quad */
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = dx - ax, e2y = dy - ay, e2z = dz - az;
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const mx = (ax + bx + cx2 + dx) / 4;
      const my = (ay + by + cy2 + dy) / 4;
      const mz = (az + bz + cz2 + dz) / 4;
      /* outward: the shape is centred on the origin */
      if (nx * mx + ny * my + nz * mz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      /* back-face culling against the camera at +z */
      const vdx = -mx, vdy = -my, vdz = CAM - mz;
      const vl = Math.hypot(vdx, vdy, vdz) || 1;
      if ((nx * vdx + ny * vdy + nz * vdz) / vl <= 0) continue;

      const diff = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      const spec = Math.pow(Math.max(0, nx * H[0] + ny * H[1] + nz * H[2]), 30);
      const fres = Math.pow(1 - Math.max(0, (nx * vdx + ny * vdy + nz * vdz) / vl), 3);
      const t = 0.22 + diff * 0.9;
      const fog = Math.min(1, Math.max(0.5, (mz + 1.1) * 0.72 + 0.5));
      const r = Math.min(255, (DARK[0] + (BASE[0] - DARK[0]) * t + spec * 235 + fres * RIM[0] * 0.5) * fog);
      const g2 = Math.min(255, (DARK[1] + (BASE[1] - DARK[1]) * t + spec * 235 + fres * RIM[1] * 0.5) * fog);
      const b2 = Math.min(255, (DARK[2] + (BASE[2] - DARK[2]) * t + spec * 235 + fres * RIM[2] * 0.5) * fog);
      list.push({
        z: mz,
        fill: 'rgb(' + (r | 0) + ',' + (g2 | 0) + ',' + (b2 | 0) + ')',
        pts: [a, b, c, d]
      });
    }
    list.sort((p, q) => p.z - q.z);
    for (let i = 0; i < list.length; i += 1) {
      const f = list[i];
      const p = f.pts;
      ctx.beginPath();
      ctx.moveTo(px[p[0]], py[p[0]]);
      ctx.lineTo(px[p[1]], py[p[1]]);
      ctx.lineTo(px[p[2]], py[p[2]]);
      ctx.lineTo(px[p[3]], py[p[3]]);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
    }
  };

  const draw = (now) => {
    const t = typeof now === 'number' ? now / 1000 : performance.now() / 1000;
    ctx.clearRect(0, 0, W, Hh);
    drawGlow();
    drawSparks();
    drawOrbiter(orbiters[0], t);
    drawOrbiter(orbiters[1], t);
    drawHeart();
    drawOrbiter(orbiters[2], t);
  };

  const step = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (!dragging) {
      idle += dt;
      yaw += (spin + velY) * dt;
      pitch += velX * dt;
      velY *= 0.94;
      velX *= 0.94;
      if (pitch > 0.9) { pitch = 0.9; velX = 0; }
      if (pitch < -0.9) { pitch = -0.9; velX = 0; }
      if (idle > 2.5 && Math.abs(velY) < 0.05) spin += (0.34 - spin) * dt * 0.8;
    }
    draw(now);
    raf = running ? requestAnimationFrame(step) : 0;
  };

  const start = () => {
    if (reduced) { draw(); return; }
    if (running) return;
    running = true;
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(step);
  };
  const stop = () => { running = false; };

  /* drag to turn the heart */
  if (!reduced) {
    let lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      idle = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      velY = 0;
      velX = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw += dx * 0.009;
      pitch = Math.max(-0.9, Math.min(0.9, pitch + dy * 0.007));
      velY = dx * 0.09;
      velX = dy * 0.05;
      idle = 0;
    });
    const release = (e) => {
      dragging = false;
      idle = 0;
      if (e && e.pointerId != null) {
        try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* not fatal */ }
      }
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', (e) => { if (dragging && e.pointerType !== 'mouse') release(e); });
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 160);
  });
  window.addEventListener('orientationchange', () => setTimeout(resize, 260));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });

  resize();
  start();
  /* the box can settle after the first layout: measure again on the next
     frame and once the page has loaded, so the canvas is never stretched */
  requestAnimationFrame(() => { resize(); });
  window.addEventListener('load', () => { resize(); if (!reduced) start(); });
})();
