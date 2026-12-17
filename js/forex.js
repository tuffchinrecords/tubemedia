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
  const hexA = (hex, a) => {
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return 'rgba(200,255,46,' + a + ')';
    const n = parseInt(m[1], 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };
  const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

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
    const OHLC = $('#fx-ohlc');
    const CLOCK = $('#fx-clock');
    const TOOL_BTNS = $$('[data-fx-tool]');
    const COLOR_BTNS = $$('[data-fx-color]');
    const UNDO_BTNS = $$('[data-fx-undo]');
    const DEL_BTNS = $$('[data-fx-del]');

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

    /* chart markup: drawings live in this browser's localStorage, per pair */
    let tool = 'cursor';
    let color = '#c8ff2e';
    let selectedId = null;
    let pending = null;
    let live = null;
    let creating = false;
    let grab = null;
    let geo = { ok: false };
    const MARK_KEY = 'tm_fx_markup_v1';
    let MARK = {};
    const UNDO = new Map();

    try {
      const q = new URLSearchParams(location.search);
      const s = codeOf(q.get('symbol'));
      if (s) sel = s;
      const r = String(q.get('range') || '');
      if (r === '1d' || r === '5d' || r === '1mo') range = r;
    } catch (e) { /* ignore */ }

    let padL = 12, padR = 68, padT = 14, padB = 22;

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
      const full = !!(CARD && CARD.classList.contains('is-full'));
      padL = full ? 56 : 12;
      padR = 68;
      padT = full ? 12 : 14;
      padB = 22;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#131722';
      ctx.fillRect(0, 0, W, H);
      const cur = current();
      const dg = cur && cur.digits != null ? cur.digits : 4;
      const px = (v) => fmtPx(v, dg);
      const pts = (detail && Array.isArray(detail.points) ? detail.points : []).filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0);
      const font = '500 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      const fontB = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      if (!pts.length) {
        geo = { ok: false };
        if (OHLC) OHLC.hidden = true;
        ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillStyle = '#b2b5be';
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
      geo = { ok: true, pts, step, plotW, priceTop, priceBottom, lo, hi, pip: pipSize(cur), xOf, yOf };

      /* dotted price grid and right-hand price labels */
      const dash = (on) => { ctx.setLineDash(on ? [2, 3] : []); };
      ctx.font = font;
      ctx.textAlign = 'left';
      ctx.lineWidth = 1;
      dash(true);
      for (let k = 0; k <= 4; k += 1) {
        const v = lo + (hi - lo) * k / 4;
        const y = yOf(v);
        ctx.strokeStyle = 'rgba(240,243,250,.07)';
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.fillStyle = '#787b86';
        ctx.fillText(px(v), padL + plotW + 7, y + 3.5);
      }

      /* dotted vertical grid and time labels under the plot */
      const ticks = Math.min(5, n);
      for (let k = 0; k < ticks; k += 1) {
        const i = Math.round(k * (n - 1) / Math.max(1, ticks - 1));
        const label = range === '1mo' ? day(pts[i].t)
          : range === '5d' ? day(pts[i].t) + ' ' + clock(pts[i].t)
            : clock(pts[i].t);
        const tx = xOf(i);
        ctx.strokeStyle = 'rgba(240,243,250,.06)';
        ctx.beginPath();
        ctx.moveTo(tx, priceTop);
        ctx.lineTo(tx, volBottom);
        ctx.stroke();
        ctx.fillStyle = '#787b86';
        ctx.textAlign = 'center';
        ctx.fillText(label, clamp(tx, padL + 22, padL + plotW - 22), H - 6);
      }
      dash(false);

      /* previous close: dotted blue line */
      if (detail && detail.prev != null) {
        const y = yOf(detail.prev);
        dash(true);
        ctx.strokeStyle = 'rgba(41,98,255,.75)';
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        dash(false);
      }

      /* volume bars at the bottom, when the feed has any */
      if (hasVol && maxV > 0 && volBottom - volTop > 8) {
        pts.forEach((p, i) => {
          const h = (p.v || 0) / maxV * (volBottom - volTop);
          if (h <= 0.4) return;
          ctx.fillStyle = p.c >= p.o ? 'rgba(38,166,154,.5)' : 'rgba(239,83,80,.5)';
          ctx.fillRect(xOf(i) - cw / 2, volBottom - h, cw, h);
        });
        ctx.font = fontB;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#787b86';
        ctx.fillText('Vol', padL + 4, volTop + 10);
      }

      /* candlesticks: teal up, red down */
      pts.forEach((p, i) => {
        const x = xOf(i);
        const col = p.c >= p.o ? '#26a69a' : '#ef5350';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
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

      /* last price: dotted line and a tag with the price and the countdown to bar close */
      const last = pts[n - 1];
      const lastCol = last.c >= last.o ? '#26a69a' : '#ef5350';
      const ly = clamp(yOf(last.c), priceTop + 2, priceBottom - 2);
      const tagW = Math.max(44, padR - 6);
      dash(true);
      ctx.strokeStyle = hexA(lastCol, 0.8);
      ctx.beginPath();
      ctx.moveTo(padL, yOf(last.c));
      ctx.lineTo(padL + plotW, yOf(last.c));
      ctx.stroke();
      dash(false);
      const stepMs = range === '1d' ? 300000 : range === '5d' ? 1800000 : 86400000;
      const rem = last.t + stepMs - Date.now();
      const p2 = (v) => (v < 10 ? '0' + v : String(v));
      let cd = '';
      if (rem > 0) {
        const s = Math.floor(rem / 1000);
        const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
        cd = h > 0 ? h + ':' + p2(m) + ':' + p2(ss) : p2(m) + ':' + p2(ss);
      }
      const tagH = cd ? 30 : 16;
      const tagY = clamp(ly - tagH / 2, priceTop, Math.max(priceTop, H - padB - tagH));
      ctx.fillStyle = lastCol;
      ctx.fillRect(padL + plotW + 2, tagY, tagW, tagH);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.font = fontB;
      ctx.fillText(px(last.c), padL + plotW + 7, tagY + 11.5, tagW - 10);
      if (cd) {
        ctx.fillStyle = 'rgba(255,255,255,.82)';
        ctx.font = '500 9px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText(cd, padL + plotW + 7, tagY + 24, tagW - 10);
      }

      /* watermark: the Tube Media mark, bottom-left of the plot */
      ctx.font = '900 15px "Arial Black", Impact, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(240,243,250,.38)';
      ctx.fillText('TM', padL + 6, volBottom - 6);

      /* drawings on the chart */
      drawMarkup();

      /* crosshair: dashed lines with price and time labels on the axes */
      if (hover != null && hover >= 0 && hover < n) {
        const p = pts[hover];
        const x = xOf(hover);
        const y = yOf(p.c);
        dash(true);
        ctx.strokeStyle = 'rgba(224,227,235,.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, priceTop);
        ctx.lineTo(x, volBottom);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        dash(false);
        ctx.font = fontB;
        const py = clamp(y - 8, priceTop, H - padB - 16);
        ctx.fillStyle = '#2a2e39';
        ctx.fillRect(padL + plotW + 2, py, tagW, 16);
        ctx.fillStyle = '#f0f3fa';
        ctx.textAlign = 'left';
        ctx.fillText(px(p.c), padL + plotW + 7, py + 11.5, tagW - 10);
        const tLabel = (range === '1mo' ? day(p.t) : day(p.t) + ' ' + clock(p.t)) + ' UTC';
        ctx.font = font;
        const tW = ctx.measureText(tLabel).width + 12;
        const tx = clamp(x - tW / 2, padL, Math.max(padL, padL + plotW - tW));
        ctx.fillStyle = '#2a2e39';
        ctx.fillRect(tx, H - 18, tW, 16);
        ctx.fillStyle = '#f0f3fa';
        ctx.textAlign = 'center';
        ctx.fillText(tLabel, tx + tW / 2, H - 6);
        if (OHLC) {
          const vol = hasVol ? ' · Vol ' + big(p.v) : '';
          const line = 'O ' + px(p.o) + '  H ' + px(p.h) + '  L ' + px(p.l) + '  C ' + px(p.c) + vol;
          if (OHLC.textContent !== line || OHLC.hidden) {
            OHLC.textContent = line;
            OHLC.style.color = p.c >= p.o ? '#26a69a' : '#ef5350';
            OHLC.hidden = false;
          }
        }
      } else if (OHLC && !OHLC.hidden) {
        OHLC.hidden = true;
      }
    };

    const drawSoon = raf(draw);

    /* ---- chart markup: level, trend, zone, fib and pen drawings ---- */
    const pipSize = (it) => {
      if (it && /JPY/i.test(String(it.symbol || ''))) return 0.01;
      const d = it && it.digits != null ? it.digits : 4;
      return d >= 4 ? 0.0001 : 0;
    };
    const keyOf = () => String(sel || '');
    const loadMark = () => {
      MARK = {};
      try {
        const raw = JSON.parse(window.localStorage.getItem(MARK_KEY) || '{}');
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          Object.keys(raw).forEach((k) => {
            if (Array.isArray(raw[k])) MARK[k] = raw[k].filter((d) => d && d.kind && Array.isArray(d.pts));
          });
        }
      } catch (e) { MARK = {}; }
    };
    const saveMark = () => {
      try { window.localStorage.setItem(MARK_KEY, JSON.stringify(MARK)); } catch (e) { /* storage off */ }
    };
    const listAll = () => {
      const l = MARK[keyOf()];
      return Array.isArray(l) ? l : [];
    };
    const listFor = () => listAll().filter((d) => (d.r || '1d') === range);
    const setAll = (list) => {
      if (list && list.length) MARK[keyOf()] = list;
      else delete MARK[keyOf()];
      saveMark();
    };
    const undoKey = () => keyOf() + '|' + range;
    const markSnap = () => JSON.stringify(MARK[keyOf()] || []);
    const pushUndo = () => {
      const k = undoKey();
      const stack = UNDO.get(k) || [];
      stack.push(markSnap());
      if (stack.length > 30) stack.shift();
      UNDO.set(k, stack);
      syncButtons();
    };
    const syncButtons = () => {
      const canUndo = (UNDO.get(undoKey()) || []).length > 0;
      UNDO_BTNS.forEach((b) => { b.disabled = !canUndo; });
      const canDel = !!(selectedId && listAll().some((d) => d.id === selectedId));
      DEL_BTNS.forEach((b) => { b.disabled = !canDel; });
    };
    const undo = () => {
      const k = undoKey();
      const stack = UNDO.get(k) || [];
      const prev = stack.pop();
      if (prev == null) return;
      UNDO.set(k, stack);
      try {
        const back = JSON.parse(prev);
        if (Array.isArray(back) && back.length) MARK[keyOf()] = back;
        else delete MARK[keyOf()];
      } catch (e) { /* ignore */ }
      saveMark();
      selectedId = null;
      pending = null;
      live = null;
      creating = false;
      grab = null;
      syncButtons();
      draw();
    };
    const deleteSelected = () => {
      if (!selectedId) return;
      const list = listAll();
      if (!list.some((d) => d.id === selectedId)) { selectedId = null; syncButtons(); draw(); return; }
      pushUndo();
      setAll(list.filter((d) => d.id !== selectedId));
      selectedId = null;
      syncButtons();
      draw();
    };

    /* chart geometry, filled in by draw() */
    const xOfT = (t) => {
      if (!geo.ok) return 0;
      const pts = geo.pts;
      const n = pts.length;
      if (t <= pts[0].t) return geo.xOf(0);
      if (t >= pts[n - 1].t) return geo.xOf(n - 1);
      let a = 0, b = n - 1;
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (pts[m].t <= t) a = m; else b = m;
      }
      const span = Math.max(1, pts[b].t - pts[a].t);
      return geo.xOf(a) + (geo.xOf(b) - geo.xOf(a)) * ((t - pts[a].t) / span);
    };
    const tOfX = (x) => {
      if (!geo.ok) return 0;
      const pts = geo.pts;
      const n = pts.length;
      const i = clamp((x - padL) / Math.max(1, geo.step) - 0.5, 0, n - 1);
      const a = Math.floor(i);
      const b = Math.min(n - 1, a + 1);
      return pts[a].t + (pts[b].t - pts[a].t) * (i - a);
    };
    const pOfY = (y) => {
      if (!geo.ok) return 0;
      const f = clamp((geo.priceBottom - y) / Math.max(1, geo.priceBottom - geo.priceTop), 0, 1);
      return geo.lo + (geo.hi - geo.lo) * f;
    };
    const yOfP = (p) => {
      if (!geo.ok) return 0;
      return geo.priceBottom - (p - geo.lo) / Math.max(1e-12, geo.hi - geo.lo) * (geo.priceBottom - geo.priceTop);
    };
    const indexAt = (x) => clamp(Math.floor((x - padL) / Math.max(1, geo.step || 1)), 0, geo.pts.length - 1);
    /* y snaps to a candle high or low when within 12 px, else the price under the pointer */
    const snapY = (c, y) => {
      const yh = yOfP(c.h), yl = yOfP(c.l);
      if (Math.abs(y - yh) <= 12 && Math.abs(y - yh) <= Math.abs(y - yl)) return c.h;
      if (Math.abs(y - yl) <= 12) return c.l;
      return pOfY(y);
    };
    const snapAt = (x, y) => {
      const c = geo.pts[indexAt(x)];
      return { t: c.t, p: snapY(c, y) };
    };
    const freeAt = (x, y) => {
      const c = geo.pts[indexAt(x)];
      return { t: tOfX(x), p: snapY(c, y) };
    };
    const distSeg = (px, py, x1, y1, x2, y2) => {
      const dx = x2 - x1, dy = y2 - y1;
      const len = dx * dx + dy * dy;
      let t = len ? ((px - x1) * dx + (py - y1) * dy) / len : 0;
      t = clamp(t, 0, 1);
      return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
    };
    const hitMark = (x, y) => {
      if (!geo.ok) return null;
      const list = listFor();
      for (let k = list.length - 1; k >= 0; k -= 1) {
        const d = list[k];
        const pts = Array.isArray(d.pts) ? d.pts : [];
        if (!pts.length) continue;
        if (d.kind === 'level') {
          if (x >= padL - 2 && x <= padL + geo.plotW + 2 && Math.abs(y - yOfP(pts[0].p)) <= 9) return { id: d.id, handle: null };
        } else if (d.kind === 'zone') {
          if (pts.length < 2) continue;
          const xa = xOfT(pts[0].t), xb = xOfT(pts[1].t);
          const ya = yOfP(pts[0].p), yb = yOfP(pts[1].p);
          if (x >= Math.min(xa, xb) - 4 && x <= Math.max(xa, xb) + 4 && y >= Math.min(ya, yb) - 4 && y <= Math.max(ya, yb) + 4) return { id: d.id, handle: null };
        } else if (d.kind === 'trend') {
          if (pts.length < 2) continue;
          if (distSeg(x, y, xOfT(pts[0].t), yOfP(pts[0].p), xOfT(pts[1].t), yOfP(pts[1].p)) <= 8) return { id: d.id, handle: null };
        } else if (d.kind === 'fib') {
          if (pts.length < 2) continue;
          const xa = xOfT(pts[0].t), xb = xOfT(pts[1].t);
          const x1 = Math.min(xa, xb), x2 = Math.max(xa, xb);
          if (x < x1 - 6 || x > x2 + 6) continue;
          let hit = false;
          for (let j = 0; j < FIB_LEVELS.length; j += 1) {
            const price = pts[1].p + (pts[0].p - pts[1].p) * FIB_LEVELS[j];
            if (Math.abs(y - yOfP(price)) <= 6) { hit = true; break; }
          }
          if (hit) return { id: d.id, handle: null };
        } else if (d.kind === 'pen') {
          for (let j = 1; j < pts.length; j += 1) {
            if (distSeg(x, y, xOfT(pts[j - 1].t), yOfP(pts[j - 1].p), xOfT(pts[j].t), yOfP(pts[j].p)) <= 9) return { id: d.id, handle: null };
          }
        }
      }
      return null;
    };
    const hitHandle = (x, y) => {
      if (!selectedId || !geo.ok) return null;
      const d = listAll().find((v) => v.id === selectedId);
      if (!d || (d.r || '1d') !== range) return null;
      const pts = Array.isArray(d.pts) ? d.pts : [];
      const count = d.kind === 'pen' ? 0 : d.kind === 'level' ? 1 : Math.min(2, pts.length);
      for (let i = 0; i < count; i += 1) {
        if (Math.hypot(x - xOfT(pts[i].t), y - yOfP(pts[i].p)) <= 11) return 'p' + i;
      }
      return null;
    };

    const tag = (text, x, y, col) => {
      ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      const tw = Math.min(geo.plotW - 4, ctx.measureText(text).width + 10);
      const th = 15;
      const bx = clamp(x, padL, Math.max(padL, padL + geo.plotW - tw));
      const by = clamp(y, geo.priceTop, Math.max(geo.priceTop, H - padB - th));
      ctx.fillStyle = 'rgba(19,23,34,.94)';
      ctx.strokeStyle = hexA(col, 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, tw, th, 4);
      else ctx.rect(bx, by, tw, th);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.textAlign = 'left';
      ctx.fillText(text, bx + 5, by + 11, Math.max(10, tw - 10));
    };
    const dotAt = (x, y, col) => {
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#131722';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.stroke();
    };

    const drawMarkup = () => {
      if (!geo.ok) return;
      const cur = geo.it;
      const dg = cur && cur.digits != null ? cur.digits : 4;
      const pip = geo.pip;
      const list = listFor().slice();
      if (live && (!live.r || live.r === range)) list.push(live);
      if (pending && (!pending.r || pending.r === range)) list.push(pending);
      list.forEach((d) => {
        const col = d.color || '#c8ff2e';
        const pts = Array.isArray(d.pts) ? d.pts : [];
        if (!pts.length) return;
        const sel = d.id && d.id === selectedId;
        if (d.kind === 'level') {
          const y = yOfP(pts[0].p);
          ctx.strokeStyle = col;
          ctx.lineWidth = sel ? 2 : 1.5;
          ctx.beginPath();
          ctx.moveTo(padL, y);
          ctx.lineTo(padL + geo.plotW, y);
          ctx.stroke();
          tag(fmtPx(pts[0].p, dg), padL + geo.plotW, y - 16, col);
        } else if (d.kind === 'trend') {
          if (pts.length < 2) return;
          const xa = xOfT(pts[0].t), ya = yOfP(pts[0].p);
          const xb = xOfT(pts[1].t), yb = yOfP(pts[1].p);
          ctx.strokeStyle = col;
          ctx.lineWidth = sel ? 2.2 : 1.6;
          ctx.beginPath();
          ctx.moveTo(xa, ya);
          ctx.lineTo(xb, yb);
          ctx.stroke();
          const diff = pts[1].p - pts[0].p;
          const up = diff >= 0;
          const label = pip > 0
            ? (up ? '▲ ' : '▼ ') + Math.abs(diff / pip).toFixed(1) + ' pips'
            : (up ? '▲ ' : '▼ ') + fmtPx(Math.abs(diff), dg);
          const span = Math.hypot(xb - xa, yb - ya);
          if (span >= 8) tag(label, (xa + xb) / 2 - 28, (ya + yb) / 2 - 20, col);
        } else if (d.kind === 'zone') {
          if (pts.length < 2) return;
          const xa = xOfT(pts[0].t), xb = xOfT(pts[1].t);
          const ya = yOfP(pts[0].p), yb = yOfP(pts[1].p);
          const x = Math.min(xa, xb), w = Math.max(1, Math.abs(xb - xa));
          const top = Math.min(ya, yb), h = Math.max(1, Math.abs(yb - ya));
          ctx.fillStyle = hexA(col, 0.14);
          ctx.fillRect(x, top, w, h);
          ctx.strokeStyle = hexA(col, sel ? 0.95 : 0.7);
          ctx.lineWidth = sel ? 1.6 : 1.2;
          ctx.strokeRect(x, top, w, h);
          const hi = Math.max(pts[0].p, pts[1].p), lo = Math.min(pts[0].p, pts[1].p);
          const label = fmtPx(hi, dg) + ' – ' + fmtPx(lo, dg) + (pip > 0 ? ' · ' + ((hi - lo) / pip).toFixed(1) + ' pips' : '');
          if (w >= 6 || h >= 6) tag(label, x + 4, top + 4, col);
        } else if (d.kind === 'fib') {
          if (pts.length < 2) return;
          const xa = xOfT(pts[0].t), xb = xOfT(pts[1].t);
          const x1 = Math.min(xa, xb), w = Math.max(1, Math.abs(xb - xa));
          const pa = pts[0].p, pb = pts[1].p;
          const y0 = yOfP(pb), y1 = yOfP(pa);
          ctx.fillStyle = hexA(col, 0.07);
          ctx.fillRect(x1, Math.min(y0, y1), w, Math.max(1, Math.abs(y1 - y0)));
          ctx.strokeStyle = hexA(col, 0.55);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(xa, yOfP(pa));
          ctx.lineTo(xb, yOfP(pb));
          ctx.stroke();
          const room = w >= 12 && Math.abs(y1 - y0) >= 12;
          FIB_LEVELS.forEach((r) => {
            const price = pb + (pa - pb) * r;
            const y = yOfP(price);
            if (y < geo.priceTop - 4 || y > H - padB + 4) return;
            ctx.strokeStyle = hexA(col, r === 0 || r === 1 ? 0.85 : 0.55);
            ctx.lineWidth = r === 0 || r === 1 ? 1.4 : 1;
            ctx.beginPath();
            ctx.moveTo(x1, y);
            ctx.lineTo(x1 + w, y);
            ctx.stroke();
            if (room) tag(String(r) + ' · ' + fmtPx(price, dg), x1 + w + 2, y - 15, col);
          });
        } else if (d.kind === 'pen') {
          if (pts.length >= 2) {
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.beginPath();
            pts.forEach((pt, i) => {
              const x = xOfT(pt.t), y = yOfP(pt.p);
              if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            });
            ctx.stroke();
          }
        }
        if (sel && d.kind !== 'pen') {
          const count = d.kind === 'level' ? 1 : Math.min(2, pts.length);
          for (let i = 0; i < count; i += 1) dotAt(xOfT(pts[i].t), yOfP(pts[i].p), col);
        }
      });
      if (pending && pending.pts.length) {
        const p0 = pending.pts[0];
        dotAt(xOfT(p0.t), yOfP(p0.p), pending.color || '#c8ff2e');
      }
    };

    const commitMark = (d) => {
      pushUndo();
      const list = listAll().slice();
      d.id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      d.r = range;
      list.push(d);
      setAll(list);
      selectedId = d.id;
      syncButtons();
      draw();
    };

    const setTool = (t) => {
      if (!t) return;
      tool = t;
      pending = null;
      live = null;
      creating = false;
      grab = null;
      if (t !== 'cursor') { selectedId = null; hover = null; }
      TOOL_BTNS.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fxTool === tool)));
      try { canvas.style.touchAction = tool === 'cursor' ? '' : 'none'; } catch (e) { /* ignore */ }
      syncButtons();
      draw();
    };

    const setColor = (c) => {
      if (!c) return;
      color = c;
      COLOR_BTNS.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fxColor === color)));
      if (selectedId) {
        const list = listAll();
        const d = list.find((v) => v.id === selectedId);
        if (d && (d.color || '') !== color) {
          pushUndo();
          d.color = color;
          setAll(list);
        }
      }
      if (live) live.color = color;
      if (pending) pending.color = color;
      draw();
    };

    const localPt = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const clearDrawState = () => {
      pending = null;
      live = null;
      creating = false;
      grab = null;
      syncButtons();
    };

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
      selectedId = null;
      clearDrawState();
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

    const capture = (e) => {
      try { if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!geo.ok) return;
      const at = localPt(e);
      const x = at.x, y = at.y;
      if (tool === 'cursor') {
        if (pending) { pending = null; syncButtons(); }
        const h = hitHandle(x, y);
        if (h) {
          const d = listAll().find((v) => v.id === selectedId);
          if (d) {
            grab = { id: d.id, handle: h, t0: tOfX(x), p0: pOfY(y), orig: JSON.parse(JSON.stringify(d.pts)), x0: x, y0: y, moved: false };
            capture(e);
            e.preventDefault();
            draw();
            return;
          }
        }
        const hit = hitMark(x, y);
        if (hit) {
          const d = listAll().find((v) => v.id === hit.id);
          selectedId = hit.id;
          if (d) {
            grab = { id: d.id, handle: null, t0: tOfX(x), p0: pOfY(y), orig: JSON.parse(JSON.stringify(d.pts)), x0: x, y0: y, moved: false };
            capture(e);
          }
          syncButtons();
          draw();
          e.preventDefault();
          return;
        }
        if (selectedId) { selectedId = null; syncButtons(); }
        const i = ptIndex(e);
        if (i != null) hover = i;
        draw();
        return;
      }
      e.preventDefault();
      capture(e);
      if (tool === 'level') {
        creating = true;
        live = { kind: 'level', color: color, r: range, pts: [snapAt(x, y)] };
        draw();
        return;
      }
      if (tool === 'pen') {
        creating = true;
        live = { kind: 'pen', color: color, r: range, pts: [freeAt(x, y)] };
        live.px = x;
        live.py = y;
        draw();
        return;
      }
      /* trend, zone and fib: tap-tap on the second point, or press-drag-release */
      if (pending && pending.kind === tool) {
        pending.pts[1] = snapAt(x, y);
        const d = pending;
        pending = null;
        commitMark(d);
        return;
      }
      const p0 = snapAt(x, y);
      creating = true;
      live = { kind: tool, color: color, r: range, pts: [p0, { t: p0.t, p: p0.p }] };
      draw();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!geo.ok) return;
      const at = localPt(e);
      const x = at.x, y = at.y;
      if (grab) {
        const d = listAll().find((v) => v.id === grab.id);
        if (!d) { grab = null; return; }
        if (!grab.moved && Math.hypot(x - grab.x0, y - grab.y0) < 3) return;
        if (!grab.moved) { pushUndo(); grab.moved = true; }
        const orig = grab.orig;
        if (grab.handle && (d.kind === 'level' || d.kind === 'trend' || d.kind === 'zone' || d.kind === 'fib')) {
          const idx = grab.handle === 'p0' ? 0 : 1;
          const sp = snapAt(x, y);
          d.pts[idx] = { t: sp.t, p: sp.p };
        } else if (d.kind === 'level') {
          const sp = snapAt(x, y);
          d.pts[0] = { t: sp.t, p: sp.p };
        } else {
          const dt = tOfX(x) - grab.t0;
          const dp = pOfY(y) - grab.p0;
          d.pts = orig.map((pt) => ({ t: pt.t + dt, p: pt.p + dp }));
        }
        saveMark();
        drawSoon();
        return;
      }
      if (creating && live) {
        if (live.kind === 'level') {
          live.pts[0] = snapAt(x, y);
        } else if (live.kind === 'pen') {
          if (Math.hypot(x - live.px, y - live.py) >= 3) {
            if (live.pts.length < 400) live.pts.push(freeAt(x, y));
            live.px = x;
            live.py = y;
          }
        } else {
          live.pts[1] = snapAt(x, y);
        }
        drawSoon();
        return;
      }
      if (pending) {
        pending.pts[1] = snapAt(x, y);
        drawSoon();
        return;
      }
      if (tool === 'cursor') {
        const i = ptIndex(e);
        if (i !== hover) { hover = i; drawSoon(); }
      } else if (hover != null) {
        hover = null;
        drawSoon();
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      if (grab) {
        if (grab.moved) saveMark();
        grab = null;
        syncButtons();
        draw();
        return;
      }
      if (creating && live) {
        const d = live;
        creating = false;
        live = null;
        if (d.kind === 'level') {
          commitMark(d);
        } else if (d.kind === 'pen') {
          if (d.pts.length >= 2) commitMark(d);
          else draw();
        } else {
          const a = d.pts[0], b = d.pts[1];
          const moved = Math.hypot(xOfT(b.t) - xOfT(a.t), yOfP(b.p) - yOfP(a.p)) >= 6;
          if (moved) {
            commitMark(d);
          } else {
            d.pts[1] = { t: a.t, p: a.p };
            pending = d;
            syncButtons();
            draw();
          }
        }
      }
    });

    canvas.addEventListener('pointercancel', () => {
      if (grab) { if (grab.moved) saveMark(); grab = null; syncButtons(); draw(); }
      else if (creating || live) { creating = false; live = null; draw(); }
    });
    canvas.addEventListener('pointerleave', () => {
      if (!grab && !creating && !pending && hover != null) { hover = null; drawSoon(); }
    });

    TOOL_BTNS.forEach((b) => b.addEventListener('click', () => { setTool(b.dataset.fxTool); track('forex'); }));
    COLOR_BTNS.forEach((b) => b.addEventListener('click', () => { setColor(b.dataset.fxColor); track('forex'); }));
    UNDO_BTNS.forEach((b) => b.addEventListener('click', () => { undo(); track('forex'); }));
    DEL_BTNS.forEach((b) => b.addEventListener('click', () => { deleteSelected(); track('forex'); }));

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
        selectedId = null;
        clearDrawState();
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
      const tgt = e.target;
      if (tgt && /^(INPUT|SELECT|TEXTAREA)$/.test(tgt.tagName || '')) return;
      if (e.key === 'Escape') {
        if (pending || live || creating || grab) {
          clearDrawState();
          draw();
          e.preventDefault();
          return;
        }
        if (CARD && CARD.classList.contains('is-full')) exitFull();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!selectedId) return;
        deleteSelected();
        e.preventDefault();
      }
    });
    window.addEventListener('resize', () => { resize(); draw(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) window.clearInterval(timer);
      else { refreshAll(); start(); }
    });

    const utcNow = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' }) + ' UTC';
    const tickClock = () => {
      if (CLOCK) {
        const t = utcNow();
        if (CLOCK.textContent !== t) CLOCK.textContent = t;
      }
      if (!document.hidden) draw();
    };

    RANGE_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxRange === range)));
    loadMark();
    resize();
    setTool(tool);
    setColor(color);
    syncButtons();
    if (CLOCK) CLOCK.textContent = utcNow();
    window.setInterval(tickClock, 1000);
    draw();
    setStatus('Loading the rates…');
    (async () => {
      await refreshAll();
      start();
    })();
  };

  if (document.body && document.body.dataset.page === 'forex') initForex();
})();
