/* Tube Media Forex — live major currency pairs, with a candlestick chart.
   No dependencies: canvas chart, rates from this site's own /api/forex proxy. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const track = (tool) => {
    if (typeof window.gtag === 'function') {
      try { window.gtag('event', 'tool_use', { tool: tool, page_path: location.pathname }); } catch (e) { /* ignore */ }
    }
  };

  const fmtPx = (n, digits) => {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const d = digits == null ? 4 : digits;
    try {
      return Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    } catch (e) { return Number(n).toFixed(d); }
  };
  const pct = (n) => (Number(n) > 0 ? '+' : '') + (Number.isFinite(Number(n)) ? Number(n) : 0).toFixed(2) + '%';
  const big = (n) => {
    const v = Number(n);
    if (n == null || !Number.isFinite(v)) return '—';
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
    return String(Math.round(v));
  };
  const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  const day = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const stamp = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const tone = (n) => (Number(n) > 0 ? 'mk-up' : Number(n) < 0 ? 'mk-down' : '');

  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  /* redraw on the next frame at most: a finger dragging across the chart does
     not queue a redraw per pointer event */
  const raf = (fn) => {
    let id = 0;
    return () => {
      if (id) return;
      id = window.requestAnimationFrame(() => { id = 0; fn(); });
    };
  };
  const getMarket = async (qs, ms) => {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt) await pause(500);
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), ms || 12000);
      try {
        const res = await fetch('/api/forex' + (qs ? '?' + qs : ''), { cache: 'no-store', headers: { accept: 'application/json' }, signal: ctrl.signal });
        let data = null;
        try { data = await res.json(); } catch (e) { data = null; }
        if (res.ok && data) return data;
        last = data && data.error ? new Error(data.error) : new Error('The forex feed did not answer right now.');
      } catch (e) {
        last = new Error('The forex feed did not answer right now.');
      } finally {
        window.clearTimeout(timer);
      }
    }
    throw last || new Error('The forex feed did not answer right now.');
  };

  /* the saved snapshot (forex/snapshot.json, written by an Action every hour):
     the page falls back to it when the live feed cannot be reached at all */
  const getSnapshot = async (url) => {
    try {
      const res = await fetch(url || 'snapshot.json', { cache: 'no-store', headers: { accept: 'application/json' } });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) { return null; }
  };

  /* ?symbol=EURUSD, EUR/USD and EURUSD=X all mean the Yahoo code EURUSD=X */
  const codeOf = (raw) => {
    const s = String(raw || '').trim().toUpperCase();
    if (!s) return '';
    if (/=X$/.test(s)) return s;
    if (s === 'DXY' || s === 'DX-Y.NYB') return 'DX-Y.NYB';
    if (s === 'GOLD' || s === 'XAUUSD') return 'XAUUSD=X';
    if (/^[A-Z]{6}$/.test(s)) return s + '=X';
    return '';
  };
  const shareCode = (code) => (code === 'DX-Y.NYB' ? 'DXY' : String(code || '').replace(/=X$/, ''));

  const initForex = () => {
    const stage = $('#fx-stage');
    const canvas = $('#fx-canvas');
    if (!stage || !canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const LIST = $('#fx-list');
    const TAPE = $('#fx-tape');
    const STATUS = $('#fx-status');
    const NAME = $('#fx-name');
    const META = $('#fx-meta');
    const PRICE = $('#fx-price');
    const CHG = $('#fx-chg');
    const RANGE_BTNS = $$('[data-fx-range]');
    const REFRESH = $('#fx-refresh');
    const CARD = $('#fx-card');
    const FULL = $('#fx-full');
    const CLOSE = $('#fx-close');
    const PICK = $('#fx-pick');

    let items = [];
    let sel = 'EURUSD=X';
    let range = '1d';
    let detail = null;
    let chartState = 'loading';
    let updated = 0;
    let busy = false;
    let timer = 0;
    let retryTimer = 0;
    let stale = false;
    let hover = null;
    let W = 0, H = 0;
    let snapCache = null;
    const cache = new Map();

    try {
      const q = new URLSearchParams(location.search);
      const s = codeOf(q.get('symbol'));
      if (s) sel = s;
      const r = String(q.get('range') || '');
      if (r === '1d' || r === '5d' || r === '1mo') range = r;
    } catch (e) { /* ignore */ }

    const padL = 12, padR = 68, padT = 14, padB = 22;

    const setStatus = (t) => { if (STATUS) STATUS.textContent = t; };

    const resize = () => {
      W = stage.clientWidth || 320;
      H = stage.clientHeight || 280;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const current = () => detail || items.find((x) => x.symbol === sel) || null;

    const setHead = (it) => {
      if (!it) return;
      const dg = it.digits == null ? 4 : it.digits;
      if (NAME) NAME.textContent = it.name;
      if (META) META.textContent = it.label + (it.exchange ? ' · ' + it.exchange : '') + ' · ' + (it.currency || 'USD');
      if (PRICE) PRICE.textContent = fmtPx(it.price, dg);
      if (CHG) {
        if (it.price == null) {
          CHG.textContent = '—';
          CHG.className = 'mk-chg';
        } else {
          CHG.textContent = (it.change > 0 ? '▲ ' : it.change < 0 ? '▼ ' : '') + fmtPx(Math.abs(Number(it.change) || 0), dg) + ' · ' + pct(it.changePct);
          CHG.className = 'mk-chg ' + tone(it.changePct);
        }
      }
    };

    const renderList = () => {
      if (!LIST) return;
      LIST.textContent = '';
      items.forEach((it) => {
        const dg = it.digits == null ? 4 : it.digits;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'mk-row' + (it.symbol === sel ? ' mk-row--on' : '');
        row.setAttribute('aria-pressed', String(it.symbol === sel));
        row.dataset.sym = it.symbol;

        const sym = document.createElement('span');
        sym.className = 'mk-sym';
        sym.textContent = it.name;

        const nm = document.createElement('span');
        nm.className = 'mk-nm';
        const n1 = document.createElement('strong');
        n1.textContent = it.label;
        nm.appendChild(n1);

        const px = document.createElement('span');
        px.className = 'mk-px';
        const p1 = document.createElement('strong');
        p1.textContent = fmtPx(it.price, dg);
        const c1 = document.createElement('em');
        c1.className = tone(it.changePct);
        c1.textContent = pct(it.changePct);
        px.appendChild(p1);
        px.appendChild(c1);

        row.appendChild(sym);
        row.appendChild(nm);
        row.appendChild(px);
        LIST.appendChild(row);
      });
      fillPick();
    };

    const renderTape = () => {
      if (!TAPE) return;
      TAPE.textContent = '';
      items.concat(items).forEach((it) => {
        const dg = it.digits == null ? 4 : it.digits;
        const s = document.createElement('span');
        s.className = 'mk-tape-item';
        const b = document.createElement('b');
        b.textContent = shareCode(it.symbol);
        const p = document.createElement('span');
        p.textContent = fmtPx(it.price, dg);
        const c = document.createElement('em');
        c.className = tone(it.changePct);
        c.textContent = pct(it.changePct);
        s.appendChild(b);
        s.appendChild(p);
        s.appendChild(c);
        TAPE.appendChild(s);
      });
    };

    const draw = () => {
      if (!W || !H) return;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#070b12';
      ctx.fillRect(0, 0, W, H);
      const cur = current();
      const dg = cur && cur.digits != null ? cur.digits : 4;
      const px = (v) => fmtPx(v, dg);
      const pts = (detail && Array.isArray(detail.points) ? detail.points : []).filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0);
      const font = '600 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      if (!pts.length) {
        ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillStyle = 'rgba(220,230,245,.7)';
        ctx.textAlign = 'center';
        const msg = chartState === 'loading' ? ['Loading the chart…']
          : chartState === 'ok' ? ['No candles for this range.']
            : ['The chart did not answer', 'Tap Refresh to try again.'];
        const y0 = H / 2 - (msg.length - 1) * 8.5 + 4;
        msg.forEach((line, i) => ctx.fillText(line, W / 2, y0 + i * 17, W - 24));
        return;
      }
      const hasVol = pts.some((p) => p.v > 0);
      const volH = hasVol ? Math.min(62, Math.round(H * 0.19)) : 0;
      const plotW = Math.max(10, W - padL - padR);
      const priceTop = padT, priceBottom = H - padB - (hasVol ? volH + 8 : 0);
      const volTop = priceBottom + 10, volBottom = H - padB;
      let lo = Infinity, hi = -Infinity, maxV = 0;
      pts.forEach((p) => {
        lo = Math.min(lo, p.l, p.c);
        hi = Math.max(hi, p.h, p.c);
        if (p.v > maxV) maxV = p.v;
      });
      if (detail && detail.prev) { lo = Math.min(lo, detail.prev); hi = Math.max(hi, detail.prev); }
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1; }
      if (hi <= lo) { hi = lo + Math.max(0.5, lo * 0.01); lo -= Math.max(0.5, lo * 0.01); }
      const pad = (hi - lo) * 0.08;
      lo -= pad; hi += pad;
      const yOf = (v) => priceBottom - (v - lo) / (hi - lo) * (priceBottom - priceTop);
      const n = pts.length;
      const step = plotW / Math.max(1, n);
      const xOf = (i) => padL + (i + 0.5) * step;
      const cw = Math.max(1.4, Math.min(9, step * 0.62));

      /* price grid and labels */
      ctx.font = font;
      ctx.textAlign = 'left';
      for (let k = 0; k <= 4; k += 1) {
        const v = lo + (hi - lo) * k / 4;
        const y = yOf(v);
        ctx.strokeStyle = 'rgba(200,215,240,.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillStyle = 'rgba(200,215,240,.55)';
        ctx.fillText(px(v), padL + plotW + 6, y + 3);
      }

      /* previous close line */
      if (detail && detail.prev != null) {
        const y = yOf(detail.prev);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(255,230,77,.5)';
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.restore();
      }

      /* volume bars, when the feed has any */
      if (hasVol && maxV > 0 && volBottom - volTop > 8) {
        pts.forEach((p, i) => {
          const h = (p.v || 0) / maxV * (volBottom - volTop);
          if (h <= 0.4) return;
          ctx.fillStyle = p.c >= p.o ? 'rgba(200,255,46,.32)' : 'rgba(255,46,136,.32)';
          ctx.fillRect(xOf(i) - cw / 2, volBottom - h, cw, h);
        });
      }

      /* candlesticks */
      pts.forEach((p, i) => {
        const x = xOf(i);
        const up = p.c >= p.o;
        const col = up ? '#c8ff2e' : '#ff2e88';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, yOf(p.h));
        ctx.lineTo(x, yOf(p.l));
        ctx.stroke();
        const yO = yOf(p.o), yC = yOf(p.c);
        const top = Math.min(yO, yC);
        const bh = Math.max(1, Math.abs(yC - yO));
        ctx.fillStyle = col;
        ctx.fillRect(x - cw / 2, top, cw, bh);
      });

      /* time axis */
      ctx.fillStyle = 'rgba(200,215,240,.55)';
      ctx.textAlign = 'center';
      ctx.font = font;
      const ticks = Math.min(4, n);
      for (let k = 0; k < ticks; k += 1) {
        const i = Math.round(k * (n - 1) / Math.max(1, ticks - 1));
        const label = range === '1mo' ? day(pts[i].t)
          : range === '5d' ? day(pts[i].t) + ' ' + clock(pts[i].t)
            : clock(pts[i].t);
        const x = clamp(xOf(i), padL + 26, padL + plotW - 26);
        ctx.fillText(label, x, H - 6);
      }

      /* last price tag */
      const last = pts[n - 1];
      const ly = clamp(yOf(last.c), priceTop + 8, priceBottom - 8);
      ctx.fillStyle = last.c >= last.o ? '#c8ff2e' : '#ff2e88';
      ctx.fillRect(padL + plotW + 2, ly - 8, Math.max(40, padR - 8), 16);
      ctx.fillStyle = '#05070c';
      ctx.textAlign = 'left';
      ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.fillText(px(last.c), padL + plotW + 6, ly + 3);

      /* crosshair and tooltip */
      if (hover != null && hover >= 0 && hover < n) {
        const p = pts[hover];
        const x = xOf(hover);
        const y = yOf(p.c);
        ctx.strokeStyle = 'rgba(240,244,255,.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, priceTop);
        ctx.lineTo(x, volBottom);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        const lines = [
          (range === '1mo' ? day(p.t) : day(p.t) + ' ' + clock(p.t)) + ' UTC',
          'O ' + px(p.o) + '  H ' + px(p.h),
          'L ' + px(p.l) + '  C ' + px(p.c)
        ];
        if (hasVol) lines.push('Volume ' + big(p.v));
        ctx.font = font;
        const tw = Math.max.apply(null, lines.map((t) => ctx.measureText(t).width)) + 14;
        const th = lines.length * 13 + 8;
        const bx = clamp(x + 10, padL, Math.max(padL, padL + plotW - tw));
        const by = clamp(y - th - 8, priceTop + 2, Math.max(priceTop + 2, priceBottom - th - 2));
        ctx.fillStyle = 'rgba(8,10,18,.94)';
        ctx.strokeStyle = 'rgba(200,215,240,.35)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, tw, th, 8);
        else ctx.rect(bx, by, tw, th);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(240,244,255,.92)';
        ctx.textAlign = 'left';
        lines.forEach((t, k) => ctx.fillText(t, bx + 7, by + 15 + k * 13));
      }
    };

    const drawSoon = raf(draw);

    /* the trader view: the chart card fills the screen (native fullscreen where
       the browser allows it, a fixed overlay everywhere else) */
    const fillPick = () => {
      if (!PICK) return;
      PICK.textContent = '';
      items.forEach((it) => {
        const o = document.createElement('option');
        o.value = it.symbol;
        o.textContent = it.name;
        if (it.symbol === sel) o.selected = true;
        PICK.appendChild(o);
      });
    };

    const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;

    const relayout = () => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => { resize(); draw(); });
      });
    };

    const exitFull = () => {
      if (CARD && CARD.classList.contains('is-full')) {
        CARD.classList.remove('is-full');
        document.body.classList.remove('fx-locked');
      }
      if (fsElement()) {
        const fn = document.exitFullscreen || document.webkitExitFullscreen;
        if (fn) {
          try { const p = fn.call(document); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
        }
      }
      relayout();
    };

    const openFull = () => {
      if (!CARD) return;
      fillPick();
      CARD.classList.add('is-full');
      document.body.classList.add('fx-locked');
      relayout();
      const fn = CARD.requestFullscreen || CARD.webkitRequestFullscreen;
      if (fn) {
        try { const p = fn.call(CARD); if (p && p.catch) p.catch(() => {}); } catch (e) { /* overlay is the full screen */ }
      }
    };

    const retrySoon = () => {
      if (retryTimer || document.hidden) return;
      retryTimer = window.setTimeout(() => { retryTimer = 0; refreshAll(); }, 8000);
    };

    const loadSnap = async () => {
      if (snapCache) return snapCache;
      const s = await getSnapshot('');
      if (s) snapCache = s;
      return s || null;
    };

    /* the pair quotes from the feed; false if the answer had none */
    const takeList = (data) => {
      if (!data || !Array.isArray(data.items) || !data.items.length) return false;
      items = data.items;
      updated = data.updated || Date.now();
      stale = false;
      renderList();
      renderTape();
      return true;
    };

    const takeSnapList = async () => {
      const s = await loadSnap();
      if (!s || !Array.isArray(s.items) || !s.items.length) return false;
      items = s.items;
      updated = s.saved || Date.now();
      stale = true;
      renderList();
      renderTape();
      return true;
    };

    /* the chart from the saved snapshot, for whichever range was asked for: the
       snapshot keeps 1 day, 5 days and 1 month for every pair */
    const snapPoints = (s) => {
      const by = s && s.charts ? s.charts : null;
      if (!by) return null;
      if (by[range] && !Array.isArray(by[range])) return by[range][sel] || null;
      /* older snapshots held the 1-day candles only, keyed by symbol */
      if (range === '1d' && Array.isArray(by[sel])) return by[sel];
      return null;
    };
    const takeSnapChart = async () => {
      const s = await loadSnap();
      const it = s && Array.isArray(s.items) ? s.items.find((x) => x.symbol === sel) : null;
      const pts = snapPoints(s);
      const clean = Array.isArray(pts) ? pts.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0) : [];
      if (!it || !clean.length) return false;
      detail = Object.assign({}, it, { points: clean });
      chartState = 'snap';
      setHead(detail);
      draw();
      return true;
    };

    const takeChart = (data) => {
      if (!data || !data.item) return false;
      detail = data.item;
      chartState = 'ok';
      cache.set(range + '|' + sel, { at: Date.now(), item: detail });
      setHead(detail);
      draw();
      return true;
    };

    const loadChart = async (force) => {
      const key = range + '|' + sel;
      const hit = cache.get(key);
      if (!force && hit && Date.now() - hit.at < 25000) {
        detail = hit.item;
        chartState = 'ok';
        setHead(detail);
        draw();
        return true;
      }
      hover = null;
      detail = null;
      chartState = 'loading';
      draw();
      try {
        const data = await getMarket('symbol=' + encodeURIComponent(sel) + '&range=' + encodeURIComponent(range));
        if (!takeChart(data)) throw new Error((data && data.chartError) || 'The chart did not answer just now.');
        return true;
      } catch (e) {
        if (await takeSnapChart()) { retrySoon(); return false; }
        chartState = 'error';
        draw();
        retrySoon();
        return false;
      }
    };

    const chartStatus = (ok) => {
      if (ok || chartState === 'ok') return;
      const t = updated || Date.now();
      if (chartState === 'snap') {
        setStatus((stale ? 'Saved snapshot' : 'Live rates') + ' · showing the last saved chart for ' + shareCode(sel) + ' · retrying every 8 seconds');
        retrySoon();
      } else if (chartState === 'error') {
        setStatus((stale ? 'Saved snapshot from ' + stamp(t) : 'Live rates') + ' · the chart did not answer just now · retrying every 8 seconds');
        retrySoon();
      }
    };

    const shareUrl = () => {
      const q = new URLSearchParams();
      q.set('symbol', shareCode(sel));
      if (range !== '1d') q.set('range', range);
      try { history.replaceState(null, '', location.pathname + '?' + q.toString() + location.hash); } catch (e) { /* ignore */ }
    };

    const pick = (symbol, pre) => {
      if (!symbol) return;
      sel = symbol;
      hover = null;
      renderList();
      setHead(pre || (detail && detail.symbol === sel ? detail : items.find((x) => x.symbol === sel)));
      detail = null;
      chartState = 'loading';
      draw();
      shareUrl();
      loadChart(false).then(chartStatus);
      track('forex');
    };

    const refreshAll = async () => {
      if (busy) return;
      busy = true;
      let gotList = false;
      let chartNote = '';
      let feedLag = false;
      /* one request for both: the chart and the 12 pair quotes */
      try {
        const data = await getMarket('symbol=' + encodeURIComponent(sel) + '&range=' + encodeURIComponent(range) + '&watchlist=1');
        if (data && data.stale) feedLag = true;
        gotList = takeList(data);
        if (!takeChart(data)) {
          detail = null;
          chartNote = (data && data.chartError) || 'The chart did not answer just now.';
        }
      } catch (e) {
        chartNote = (e && e.message) || 'The forex feed did not answer just now.';
      }
      /* an older deploy, or a partial answer, can leave the list out: ask for it alone */
      if (!gotList) {
        try {
          const data = await getMarket('');
          if (data && data.stale) feedLag = true;
          gotList = takeList(data);
        } catch (e) { /* handled below */ }
      }
      if (!gotList) gotList = await takeSnapList();
      if (!gotList) {
        setStatus((chartNote || 'The forex feed did not answer right now') + ' · retrying every 8 seconds');
        retrySoon();
        busy = false;
        return;
      }
      /* no live chart: show the saved snapshot chart before giving up */
      if (!detail) {
        setHead(items.find((x) => x.symbol === sel));
        if (await takeSnapChart()) chartNote = '';
        else if (chartState !== 'snap') { chartState = 'error'; draw(); }
      }
      const t = updated || Date.now();
      if (stale) {
        setStatus('Saved snapshot from ' + stamp(t) + ' — the live feed is not answering right now; retrying every 8 seconds');
        retrySoon();
      } else if (feedLag) {
        setStatus('Showing the last live rates from ' + stamp(t) + ' · the feed did not answer just now · retrying every 8 seconds');
        retrySoon();
      } else if (!detail) {
        setStatus('Live rates · updated ' + stamp(t) + ' — ' + (chartNote || 'the chart did not answer just now') + ' · retrying every 8 seconds');
        retrySoon();
      } else if (chartState === 'snap') {
        setStatus('Live rates · updated ' + stamp(t) + ' · the chart is the last saved one; retrying every 8 seconds');
        retrySoon();
      } else {
        setStatus('Live · Yahoo Finance · updated ' + stamp(t) + ' · refreshes every 60 seconds' + (sel && !items.some((x) => x.symbol === sel) ? ' · chart: ' + shareCode(sel) : ''));
        window.clearTimeout(retryTimer);
        retryTimer = 0;
      }
      busy = false;
    };

    const start = () => {
      window.clearInterval(timer);
      if (document.hidden) return;
      timer = window.setInterval(refreshAll, 60000);
    };

    const ptIndex = (e) => {
      const pts = detail && Array.isArray(detail.points) ? detail.points : [];
      if (!pts.length) return null;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const plotW = Math.max(10, W - padL - padR);
      const step = plotW / pts.length;
      return clamp(Math.floor((x - padL) / step), 0, pts.length - 1);
    };

    canvas.addEventListener('pointermove', (e) => { const i = ptIndex(e); if (i !== hover) { hover = i; drawSoon(); } });
    canvas.addEventListener('pointerdown', (e) => { const i = ptIndex(e); if (i != null) { hover = i; drawSoon(); } });
    canvas.addEventListener('pointerleave', () => { if (hover != null) { hover = null; drawSoon(); } });

    if (LIST) {
      LIST.addEventListener('click', (e) => {
        const row = e.target && e.target.closest ? e.target.closest('button[data-sym]') : null;
        if (row && row.dataset.sym && row.dataset.sym !== sel) pick(row.dataset.sym);
        else if (row && row.dataset.sym) track('forex');
      });
    }

    RANGE_BTNS.forEach((b) => {
      b.addEventListener('click', () => {
        const r = b.dataset.fxRange;
        if (!r || r === range) return;
        range = r;
        RANGE_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxRange === range)));
        hover = null;
        detail = null;
        chartState = 'loading';
        draw();
        shareUrl();
        loadChart(false).then(chartStatus);
        track('forex');
      });
    });

    if (REFRESH) REFRESH.addEventListener('click', () => { refreshAll(); track('forex'); });
    if (FULL) FULL.addEventListener('click', () => {
      if (CARD && CARD.classList.contains('is-full')) exitFull(); else openFull();
      track('forex');
    });
    if (CLOSE) CLOSE.addEventListener('click', () => { exitFull(); track('forex'); });
    if (PICK) {
      PICK.addEventListener('change', () => {
        const v = PICK.value;
        if (v && v !== sel) pick(v);
        track('forex');
      });
    }
    const onFsChange = () => {
      if (CARD && CARD.classList.contains('is-full') && fsElement() !== CARD) exitFull();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && CARD && CARD.classList.contains('is-full')) exitFull();
    });
    window.addEventListener('resize', () => { resize(); draw(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) window.clearInterval(timer);
      else { refreshAll(); start(); }
    });

    RANGE_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxRange === range)));
    resize();
    draw();
    setStatus('Loading the rates…');
    (async () => {
      await refreshAll();
      start();
    })();
  };

  if (document.body && document.body.dataset.page === 'forex') initForex();
})();
