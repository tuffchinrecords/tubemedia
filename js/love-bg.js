/* Tube Media Love — the 3D backdrop and the card tilt.

   Draws soft, depth-shaded hearts drifting up behind the Love hub and the Love
   app, and tilts the cards under the pointer (Discover card on the app, the
   content cards on the hub). No dependencies: nothing to load, nothing sent
   anywhere. It honours prefers-reduced-motion (one still frame, no tilt), stops
   drawing while the tab is hidden, and caps the pixel ratio at 2 so a phone
   stays cool. */
(() => {
  const page = document.body ? document.body.getAttribute('data-page') : '';
  if (page !== 'love' && page !== 'love-hub') return;

  const reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const hoverQuery = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
  const reduced = !!(reduceQuery && reduceQuery.matches);

  /* ---------- the drifting hearts ---------- */
  const canvas = document.querySelector('.lv-bg');
  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext('2d');
    const TINTS = [
      ['#ffd0e6', '#ff2e88', '#8a0048'],
      ['#ffe3d0', '#ff7a1a', '#8a3a00'],
      ['#e6dcff', '#7b5cff', '#2a1a80'],
      ['#ffd9ee', '#ff4f9a', '#7d0044']
    ];
    let W = 0, H = 0, dpr = 1, hearts = [], raf = 0, last = 0, running = false;

    const make = (fresh) => {
      const depth = Math.random();
      return {
        x: Math.random() * W,
        y: fresh ? H + Math.random() * H * 0.4 : Math.random() * H,
        size: 12 + depth * depth * 44,
        speed: 8 + depth * 20,
        drift: (Math.random() - 0.5) * 0.9,
        wobble: Math.random() * Math.PI * 2,
        rot: (Math.random() - 0.5) * 0.5,
        spin: (Math.random() - 0.5) * 0.25,
        tint: TINTS[Math.floor(Math.random() * TINTS.length)],
        alpha: 0.16 + depth * 0.34
      };
    };

    const heartPath = (s) => {
      ctx.beginPath();
      ctx.moveTo(0, 0.36 * s);
      ctx.bezierCurveTo(-0.14 * s, 0.2 * s, -0.56 * s, -0.02 * s, -0.56 * s, -0.36 * s);
      ctx.bezierCurveTo(-0.56 * s, -0.68 * s, -0.2 * s, -0.8 * s, 0, -0.5 * s);
      ctx.bezierCurveTo(0.2 * s, -0.8 * s, 0.56 * s, -0.68 * s, 0.56 * s, -0.36 * s);
      ctx.bezierCurveTo(0.56 * s, -0.02 * s, 0.14 * s, 0.2 * s, 0, 0.36 * s);
      ctx.closePath();
    };

    const drawHeart = (h) => {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(h.rot);
      ctx.globalAlpha = h.alpha;
      heartPath(h.size);
      const g = ctx.createLinearGradient(-h.size * 0.55, -h.size * 0.7, h.size * 0.55, h.size * 0.4);
      g.addColorStop(0, h.tint[0]);
      g.addColorStop(0.45, h.tint[1]);
      g.addColorStop(1, h.tint[2]);
      ctx.fillStyle = g;
      ctx.shadowColor = h.tint[1];
      ctx.shadowBlur = h.size * 0.7;
      ctx.fill();
      /* the glossy highlight on the upper-left lobe, which is what makes it read as 3D */
      ctx.shadowBlur = 0;
      ctx.globalAlpha = h.alpha * 1.5;
      ctx.beginPath();
      ctx.ellipse(-h.size * 0.26, -h.size * 0.46, h.size * 0.2, h.size * 0.1, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fill();
      ctx.restore();
    };

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = canvas.clientWidth || window.innerWidth;
      H = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(9, Math.min(22, Math.round(W / 62)));
      hearts = [];
      for (let i = 0; i < count; i += 1) hearts.push(make(false));
      draw();
    };

    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < hearts.length; i += 1) {
        const h = hearts[i];
        h.wobble += dt * 0.7;
        h.y -= h.speed * dt;
        h.x += Math.sin(h.wobble) * h.drift;
        h.rot += h.spin * dt;
        if (h.y < -h.size * 1.4) hearts[i] = make(true);
        else if (h.x < -h.size) h.x = W + h.size;
        else if (h.x > W + h.size) h.x = -h.size;
        drawHeart(h);
      }
      raf = running ? requestAnimationFrame(step) : 0;
    };

    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < hearts.length; i += 1) drawHeart(hearts[i]);
    };

    const start = () => {
      if (reduced || running) { draw(); return; }
      running = true;
      last = performance.now();
      if (!raf) raf = requestAnimationFrame(step);
    };

    const stop = () => { running = false; };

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
  }

  /* ---------- the card tilt ---------- */
  if (reduced || !hoverQuery || !hoverQuery.matches) return;
  const selector = page === 'love' ? '#lv-card' : '.card';
  const cards = Array.prototype.slice.call(document.querySelectorAll(selector));

  const tilt = (el) => {
    let queued = 0;
    let rx = 0, ry = 0, mx = 50, my = 0;

    const apply = () => {
      queued = 0;
      el.style.transform = 'perspective(1000px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg) translateZ(0)';
      el.style.setProperty('--lv-mx', mx.toFixed(1) + '%');
      el.style.setProperty('--lv-my', my.toFixed(1) + '%');
    };
    const queue = () => { if (!queued) queued = requestAnimationFrame(apply); };

    el.addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      ry = (px - 0.5) * 9;
      rx = (0.5 - py) * 7;
      mx = px * 100;
      my = py * 100;
      queue();
    });
    const reset = () => {
      rx = 0; ry = 0; mx = 50; my = 0;
      queue();
    };
    el.addEventListener('pointerleave', reset);
    el.addEventListener('pointercancel', reset);
    el.addEventListener('blur', reset, true);
  };

  cards.forEach(tilt);
})();
