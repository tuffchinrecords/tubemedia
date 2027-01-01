/* Tube Media Market — live creator-economy stocks and indices, with a candlestick chart.
   No dependencies: canvas charts, quotes from this site's own /api/market proxy. */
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

  const money = (n, cur) => {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    try {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
    } catch (e) { return '$' + Number(n).toFixed(2); }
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
  const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' });
  const day = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  const stamp = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const tone = (n) => (Number(n) > 0 ? 'mk-up' : Number(n) < 0 ? 'mk-down' : '');

  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  /* redraw on the next frame at most: a finger dragging across the chart or
     the heat map does not queue a redraw per pointer event */
  const raf = (fn) => {
    let id = 0;
    return () => {
      if (id) return;
      id = window.requestAnimationFrame(() => { id = 0; fn(); });
    };
  };
  /* on the site itself the feed answers at /api/market and again at /feed/market;
     the preview copy of the page is a plain static host with no functions, so it
     asks the live site for the same feed */
  const getFeedBases = () => {
    const host = location.hostname;
    const local = host === 'youtubemedia.com' || /\.youtubemedia\.com$/.test(host);
    return local ? ['/api/market', '/feed/market'] : ['https://youtubemedia.com/api/market'];
  };
  const getMarket = async (qs, ms) => {
    let last = null;
    const bases = getFeedBases();
    const query = (base) => base + (qs ? '?' + qs : '') + (qs ? '&' : '?') + '_=' + Date.now();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt) await pause(500);
      for (const base of bases) {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), ms || 15000);
        let answered = false;
        try {
          const res = await fetch(query(base), { cache: 'no-store', headers: { accept: 'application/json' }, signal: ctrl.signal });
          answered = true;
          let data = null;
          try { data = await res.json(); } catch (e) { data = null; }
          if (res.ok && data) return data;
          last = data && data.error ? new Error(data.error) : new Error('The market feed did not answer right now.');
        } catch (e) {
          last = new Error(ctrl.signal.aborted ? 'The market feed did not answer right now.' : 'The market feed could not be reached.');
          if (ctrl.signal.aborted) answered = true;
        } finally {
          window.clearTimeout(timer);
        }
        if (answered) break;
      }
    }
    throw last || new Error('The market feed did not answer right now.');
  };

  /* the saved snapshot (market/snapshot.json, written by an Action every few hours):
     the page falls back to it when the live feed cannot be reached at all */
  const getSnapshot = async (url) => {
    try {
      const res = await fetch(url || 'snapshot.json', { cache: 'no-store', headers: { accept: 'application/json' } });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) { return null; }
  };

  /* ---------------- home page widget ---------------- */
  const initHomeMarket = () => {
    const box = $('#hm-market');
    if (!box) return;
    const grid = $('#hm-list');
    const status = $('#hm-status');
    let items = [];
    let timer = 0;
    let busy = false;

    const setStatus = (t) => { if (status) status.textContent = t; };

    const render = () => {
      if (!grid) return;
      grid.textContent = '';
      items.forEach((it) => {
        const a = document.createElement('a');
        a.className = 'mk-tick';
        a.href = 'market/index.html?symbol=' + encodeURIComponent(it.symbol);
        a.title = it.name;
        const sym = document.createElement('b');
        sym.textContent = it.symbol.replace(/^\^/, '');
        const price = document.createElement('strong');
        price.textContent = money(it.price, it.currency);
        const ch = document.createElement('em');
        ch.className = tone(it.changePct);
        ch.textContent = pct(it.changePct);
        a.appendChild(sym);
        a.appendChild(price);
        a.appendChild(ch);
        a.addEventListener('click', () => track('market'));
        grid.appendChild(a);
      });
    };

    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const data = await getMarket('');
        if (!data || !Array.isArray(data.items) || !data.items.length) throw new Error('The market feed did not answer right now.');
        /* three tiles as a preview of the market — the full list is one tap
           away on the market page */
        items = data.items.slice(0, 3);
        render();
        setStatus('Live · Yahoo Finance · updated ' + stamp(data.updated || Date.now()) + ' · refreshes every 60 seconds');
      } catch (e) {
        const snap = await getSnapshot('../market/snapshot.json');
        if (snap && Array.isArray(snap.items) && snap.items.length) {
          items = snap.items.slice(0, 3);
          render();
          setStatus('Saved snapshot from ' + stamp(snap.saved || Date.now()) + ' — the live feed is not answering; retrying every 60 seconds');
        } else if (!items.length) setStatus('The market feed is not answering right now. Open the full market for the latest try.');
        else setStatus('Showing the last prices · the feed did not answer just now');
      }
      busy = false;
    };

    const start = () => {
      window.clearInterval(timer);
      if (document.hidden) return;
      timer = window.setInterval(load, 60000);
    };

    load();
    start();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) window.clearInterval(timer);
      else { load(); start(); }
    });
  };

  /* ---------------- the full market page ---------------- */
  const initMarket = () => {
    const stage = $('#mk-stage');
    const canvas = $('#mk-canvas');
    if (!stage || !canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const LIST = $('#mk-list');
    const TAPE = $('#mk-tape');
    const STATUS = $('#mk-status');
    const NAME = $('#mk-name');
    const META = $('#mk-meta');
    const PRICE = $('#mk-price');
    const CHG = $('#mk-chg');
    const FACTS = $('#mk-facts');
    const RANGE_BTNS = $$('[data-mk-range]');
    const REFRESH = $('#mk-refresh');

    let items = [];
    let sel = '^GSPC';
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
      const s = String(q.get('symbol') || '').trim().toUpperCase();
      if (s) sel = s;
      const r = String(q.get('range') || '');
      if (r === '1d' || r === '5d' || r === '1mo') range = r;
    } catch (e) { /* ignore */ }

    const padL = 10, padR = 60, padT = 14, padB = 22;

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
      if (!it) {
        /* a symbol that is not in the list and has no chart: name the one that
           was asked for instead of leaving another name above a blank price */
        if (NAME) NAME.textContent = sel.replace(/^\^/, '');
        if (META) META.textContent = sel + ' · USD';
        if (PRICE) PRICE.textContent = '—';
        if (CHG) { CHG.textContent = '—'; CHG.className = 'mk-chg'; }
        return;
      }
      if (NAME) NAME.textContent = it.name;
      if (META) META.textContent = it.label + (it.exchange ? ' · ' + it.exchange : '') + ' · ' + (it.currency || 'USD');
      if (PRICE) PRICE.textContent = money(it.price, it.currency);
      if (CHG) {
        if (it.price == null) {
          CHG.textContent = '—';
          CHG.className = 'mk-chg';
        } else {
          CHG.textContent = (it.change > 0 ? '▲ ' : it.change < 0 ? '▼ ' : '') + money(Math.abs(it.change), it.currency) + ' · ' + pct(it.changePct);
          CHG.className = 'mk-chg ' + tone(it.changePct);
        }
      }
    };

    const barPos = (v, lo, hi) => {
      if (v == null || lo == null || hi == null || !(hi > lo)) return null;
      return clamp((v - lo) / (hi - lo) * 100, 0, 100);
    };

    const renderFacts = () => {
      if (!FACTS) return;
      FACTS.textContent = '';
      const it = current();
      if (!it) return;
      const add = (k, v) => {
        if (v == null || v === '') return;
        const li = document.createElement('li');
        const b = document.createElement('strong');
        b.textContent = k + ': ';
        li.appendChild(b);
        li.appendChild(document.createTextNode(v));
        FACTS.appendChild(li);
      };
      add('Ticker', it.symbol + ' · ' + it.name);
      add('Previous close', it.prev == null ? null : money(it.prev, it.currency));
      add('Day range', it.dayLow != null && it.dayHigh != null ? money(it.dayLow, it.currency) + ' – ' + money(it.dayHigh, it.currency) : null);
      add('52-week range', it.w52Low != null && it.w52High != null ? money(it.w52Low, it.currency) + ' – ' + money(it.w52High, it.currency) : null);
      add('Volume', it.volume == null ? null : big(it.volume));
      add('Market time', it.time ? new Date(it.time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET' : null);
      if (detail && Array.isArray(detail.points) && detail.points.length) {
        add('Candles shown', detail.points.length + ' × ' + (range === '1d' ? '5-minute' : range === '5d' ? '30-minute' : 'daily') + ' from the latest session');
      }
    };

    const renderList = () => {
      if (!LIST) return;
      LIST.textContent = '';
      items.forEach((it) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'mk-row' + (it.symbol === sel ? ' mk-row--on' : '');
        row.setAttribute('aria-pressed', String(it.symbol === sel));
        row.dataset.sym = it.symbol;

        const sym = document.createElement('span');
        sym.className = 'mk-sym';
        sym.textContent = it.symbol.replace(/^\^/, '');

        const nm = document.createElement('span');
        nm.className = 'mk-nm';
        const n1 = document.createElement('strong');
        n1.textContent = it.name;
        nm.appendChild(n1);
        const pos = barPos(it.price, it.dayLow, it.dayHigh);
        if (pos != null) {
          const bar = document.createElement('span');
          bar.className = 'mk-bar';
          bar.title = 'Today: ' + money(it.dayLow, it.currency) + ' – ' + money(it.dayHigh, it.currency);
          const i = document.createElement('i');
          i.style.left = 'calc(' + pos.toFixed(1) + '% - ' + (pos > 50 ? 3 : 0) + 'px)';
          bar.appendChild(i);
          nm.appendChild(bar);
        }

        const px = document.createElement('span');
        px.className = 'mk-px';
        const p1 = document.createElement('strong');
        p1.textContent = money(it.price, it.currency);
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
    };

    let tapeKey = '';
    const renderTape = () => {
      if (!TAPE) return;
      /* the quotes refresh every minute; when none of them changed the strip is
         left alone, so its scroll never shifts */
      const key = items.map((it) => it.symbol + '|' + it.price + '|' + it.changePct).join(' ');
      if (key === tapeKey) return;
      tapeKey = key;
      TAPE.textContent = '';
      items.concat(items).forEach((it) => {
        const s = document.createElement('span');
        s.className = 'mk-tape-item';
        const b = document.createElement('b');
        b.textContent = it.symbol.replace(/^\^/, '');
        const p = document.createElement('span');
        p.textContent = money(it.price, it.currency);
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
      const volH = Math.min(62, Math.round(H * 0.19));
      const plotW = Math.max(10, W - padL - padR);
      const priceTop = padT, priceBottom = H - padB - volH - 8;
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
        ctx.fillText(money(v, cur && cur.currency), padL + plotW + 6, y + 3);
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

      /* volume bars */
      if (maxV > 0 && volBottom - volTop > 8) {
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
      const marks = Math.min(4, n);
      for (let k = 0; k < marks; k += 1) {
        const i = Math.round(k * (n - 1) / Math.max(1, marks - 1));
        const label = range === '1mo' ? day(pts[i].t) : (range === '5d' ? day(pts[i].t) + ' ' + clock(pts[i].t) : clock(pts[i].t));
        const x = clamp(xOf(i), padL + 26, padL + plotW - 26);
        ctx.fillText(label, x, H - 6);
      }

      /* last price tag */
      const last = pts[n - 1];
      const yL = clamp(yOf(last.c), priceTop + 8, priceBottom - 8);
      ctx.fillStyle = last.c >= last.o ? '#c8ff2e' : '#ff2e88';
      ctx.fillRect(padL + plotW + 2, yL - 8, Math.max(40, padR - 8), 16);
      ctx.fillStyle = '#05070c';
      ctx.textAlign = 'left';
      ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.fillText(money(last.c, cur && cur.currency), padL + plotW + 6, yL + 3);

      /* crosshair and tooltip */
      if (hover != null && hover >= 0 && hover < n) {
        const p = pts[hover];
        const x = xOf(hover), y = yOf(p.c);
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
          (range === '1mo' ? day(p.t) : day(p.t) + ' ' + clock(p.t)),
          'O ' + money(p.o, cur && cur.currency) + '  H ' + money(p.h, cur && cur.currency),
          'L ' + money(p.l, cur && cur.currency) + '  C ' + money(p.c, cur && cur.currency),
          'Volume ' + big(p.v)
        ];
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

    /* the watchlist quotes from the feed; false if the answer had none */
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
       snapshot keeps 1 day, 5 days and 1 month for every symbol */
    const snapPoints = (s) => {
      const by = s && s.charts ? s.charts : null;
      if (!by) return null;
      if (by[range] && !Array.isArray(by[range])) return by[range][sel] || null;
      /* older snapshots held the 1-day candles only, keyed by symbol */
      if (range === '1d' && Array.isArray(by[sel])) return by[sel];
      return null;
    };
    /* the snapshot's quote for a symbol: the watchlist rows, or a company on the
       saved heat map (a tile click can open any of them) */
    const snapQuote = (s, sym) => {
      if (!s) return null;
      const it = Array.isArray(s.items) ? s.items.find((x) => x.symbol === sym) : null;
      if (it) return it;
      const st = s.heat && Array.isArray(s.heat.stocks) ? s.heat.stocks.find((x) => x.s === sym) : null;
      if (!st) return null;
      const ch = Math.round(st.p * st.c) / 100;
      return {
        symbol: st.s, name: st.n, group: 'stock', label: st.ind || st.sec || st.n, currency: 'USD', exchange: '',
        price: st.p, prev: Math.round((st.p - ch) * 100) / 100, change: ch, changePct: st.c,
        time: s.saved || Date.now(), dayHigh: null, dayLow: null, w52High: null, w52Low: null, volume: null, points: []
      };
    };
    const takeSnapChart = async () => {
      const s = await loadSnap();
      const it = snapQuote(s, sel);
      if (!it) return false;
      const pts = snapPoints(s);
      const clean = Array.isArray(pts) ? pts.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0) : [];
      if (!clean.length) {
        /* the quote is saved but this range's candles are not: show the quote */
        detail = null;
        setHead(it);
        renderFacts();
        return false;
      }
      detail = Object.assign({}, it, { points: clean });
      chartState = 'snap';
      setHead(detail);
      renderFacts();
      draw();
      return true;
    };

    const takeChart = (data) => {
      if (!data || !data.item) return false;
      detail = data.item;
      chartState = 'ok';
      cache.set(range + '|' + sel, { at: Date.now(), item: detail });
      setHead(detail);
      renderFacts();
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
        renderFacts();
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
        renderFacts();
        retrySoon();
        return false;
      }
    };

    const chartStatus = (ok) => {
      if (ok || chartState === 'ok') return;
      const t = updated || Date.now();
      if (chartState === 'snap') {
        setStatus((stale ? 'Saved snapshot' : 'Live quotes') + ' · showing the last saved chart for ' + sel + ' · retrying every 8 seconds');
        retrySoon();
      } else if (chartState === 'error') {
        setStatus((stale ? 'Saved snapshot from ' + stamp(t) : 'Live quotes') + ' · the chart did not answer just now · retrying every 8 seconds');
        retrySoon();
      }
    };

    const shareUrl = () => {
      const q = new URLSearchParams();
      q.set('symbol', sel);
      if (range !== '1d') q.set('range', range);
      try { history.replaceState(null, '', location.pathname + '?' + q.toString() + location.hash); } catch (e) { /* ignore */ }
    };

    const pick = (symbol, pre) => {
      if (!symbol) return;
      sel = symbol;
      hover = null;
      renderList();
      renderFacts();
      setHead(pre || (detail && detail.symbol === sel ? detail : items.find((x) => x.symbol === sel)));
      detail = null;
      chartState = 'loading';
      draw();
      shareUrl();
      loadChart(false).then(chartStatus);
      track('market');
    };

    const refreshAll = async () => {
      if (busy) return;
      busy = true;
      let gotList = false;
      let chartNote = '';
      let feedLag = false;
      /* one request for both: the chart and the 11 watchlist quotes */
      try {
        const data = await getMarket('symbol=' + encodeURIComponent(sel) + '&range=' + encodeURIComponent(range) + '&watchlist=1');
        if (data && data.stale) feedLag = true;
        gotList = takeList(data);
        if (!takeChart(data)) {
          detail = null;
          chartNote = (data && data.chartError) || 'The chart did not answer just now.';
        }
      } catch (e) {
        chartNote = (e && e.message) || 'The market feed did not answer just now.';
      }
      /* an older deploy, or a partial answer, can leave the list out: ask for it alone */
      if (!gotList) {
        try {
          const data = await getMarket('');
          if (data && data.stale) feedLag = true;
          gotList = takeList(data);
        } catch (e) { if (!chartNote && e && e.message) chartNote = e.message; }
      }
      if (!gotList) gotList = await takeSnapList();
      if (!gotList) {
        setStatus((chartNote || 'The market feed did not answer right now') + ' · retrying every 8 seconds');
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
      renderFacts();
      const t = updated || Date.now();
      if (stale) {
        /* say which way it failed: a blocked request and an answer the feed could
           not give need different things done about them */
        const why = chartNote.indexOf('could not be reached') > -1
          ? 'the live feed could not be reached — the request was blocked or the phone is offline'
          : 'the live feed is not answering right now';
        setStatus('Saved snapshot from ' + stamp(t) + ' — ' + why + '; retrying every 8 seconds');
        retrySoon();
      } else if (feedLag) {
        setStatus('Showing the last live prices from ' + stamp(t) + ' · the feed did not answer just now · retrying every 8 seconds');
        retrySoon();
      } else if (!detail) {
        setStatus('Live quotes · updated ' + stamp(t) + ' — ' + (chartNote || 'the chart did not answer just now') + ' · retrying every 8 seconds');
        retrySoon();
      } else if (chartState === 'snap') {
        setStatus('Live quotes · updated ' + stamp(t) + ' · the chart is the last saved one; retrying every 8 seconds');
        retrySoon();
      } else {
        setStatus('Live · Yahoo Finance · updated ' + stamp(t) + ' · refreshes every 60 seconds' + (sel && !items.some((x) => x.symbol === sel) ? ' · chart: ' + sel : ''));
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
        else if (row && row.dataset.sym) track('market');
      });
    }

    /* a tile on the heat map was picked: load that stock's chart */
    document.addEventListener('tm-market-pick', (e) => {
      const d = e && e.detail;
      if (!d || !d.symbol) return;
      pick(d.symbol, d);
      if (stage && stage.scrollIntoView) stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    RANGE_BTNS.forEach((b) => {
      b.addEventListener('click', () => {
        const r = b.dataset.mkRange;
        if (!r || r === range) return;
        range = r;
        RANGE_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.mkRange === range)));
        hover = null;
        detail = null;
        chartState = 'loading';
        draw();
        shareUrl();
        loadChart(false).then(chartStatus);
        track('market');
      });
    });

    if (REFRESH) REFRESH.addEventListener('click', () => { refreshAll(); track('market'); });
    window.addEventListener('resize', () => { resize(); draw(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) window.clearInterval(timer);
      else { refreshAll(); start(); }
    });

    RANGE_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.mkRange === range)));
    resize();
    draw();
    setStatus('Loading the market…');
    (async () => {
      await refreshAll();
      /* a link with a range or a symbol that had to be put right is written back
         so a copied address says what is actually shown */
      if (location.search) shareUrl();
      start();
    })();
  };

  /* ---------------- stock heat map and sector performance ---------------- */
  const squarify = (items, x, y, w, h) => {
    const out = [];
    const total = items.reduce((s, it) => s + it.v, 0);
    if (!(total > 0) || w <= 0 || h <= 0) return out;
    const scale = (w * h) / total;
    const nodes = items.map((it) => ({ it: it, area: Math.max(it.v * scale, 0.01) }));
    let rx = x, ry = y, rw = w, rh = h;
    let row = [];
    const worst = (r, side) => {
      let sum = 0, mx = 0, mn = Infinity;
      r.forEach((n) => {
        sum += n.area;
        if (n.area > mx) mx = n.area;
        if (n.area < mn) mn = n.area;
      });
      const s2 = sum * sum;
      const side2 = side * side;
      return Math.max((side2 * mx) / s2, s2 / (side2 * mn));
    };
    const place = (r) => {
      const sum = r.reduce((s, n) => s + n.area, 0);
      if (rw >= rh) {
        const cw = Math.min(rw, sum / Math.max(rh, 0.001));
        let yy = ry;
        r.forEach((n) => {
          const nh = Math.min(Math.max(0, ry + rh - yy), n.area / Math.max(cw, 0.001));
          out.push({ it: n.it, x: rx, y: yy, w: cw, h: nh });
          yy += nh;
        });
        rx += cw;
        rw -= cw;
      } else {
        const ch = Math.min(rh, sum / Math.max(rw, 0.001));
        let xx = rx;
        r.forEach((n) => {
          const nw = Math.min(Math.max(0, rx + rw - xx), n.area / Math.max(ch, 0.001));
          out.push({ it: n.it, x: xx, y: ry, w: nw, h: ch });
          xx += nw;
        });
        ry += ch;
        rh -= ch;
      }
    };
    for (let i = 0; i < nodes.length; i += 1) {
      if (!row.length) { row.push(nodes[i]); continue; }
      const side = Math.max(1, Math.min(rw, rh));
      if (worst(row.concat([nodes[i]]), side) <= worst(row, side)) row.push(nodes[i]);
      else { place(row); row = [nodes[i]]; }
    }
    if (row.length) place(row);
    return out;
  };

  const heatColor = (pct) => {
    const t = clamp(Math.abs(pct) / 3, 0, 1);
    const a = 0.22 + 0.78 * t;
    const base = [34, 38, 46];
    const target = pct >= 0 ? [44, 158, 82] : [186, 48, 92];
    const c = base.map((b, i) => Math.round(b + (target[i] - b) * a));
    return {
      fill: 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')',
      dark: (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) > 132
    };
  };

  const fmtCap = (n) => {
    if (!Number.isFinite(n)) return '—';
    if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(1) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(0) + 'M';
    return '$' + Math.round(n);
  };

  const initMarketHeat = () => {
    const hs = $('#mh-stage'), hc = $('#mh-canvas');
    const bs = $('#mp-stage'), bc = $('#mp-canvas');
    if (!hs || !hc || !hc.getContext) return;
    const hctx = hc.getContext('2d');
    if (!hctx) return;
    const bctx = bs && bc && bc.getContext ? bc.getContext('2d') : null;
    const hstatus = $('#mh-status'), bstatus = $('#mp-status');
    const note = $('#mh-note');
    let data = null;
    let failed = false;
    let tiles = [];
    let hover = -1;
    let hotSector = '';
    let secBoxes = [];
    let bars = [];
    let tapIdx = -1, tapAt = 0;
    let HW = 0, HH = 0, BW = 0, BH = 0;
    let timer = 0, busy = false;
    let retryTimer = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      HW = hs.clientWidth || 320;
      HH = hs.clientHeight || 320;
      hc.width = Math.max(1, Math.round(HW * dpr));
      hc.height = Math.max(1, Math.round(HH * dpr));
      hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bs && bc && bctx) {
        BW = bs.clientWidth || 320;
        BH = bs.clientHeight || 260;
        bc.width = Math.max(1, Math.round(BW * dpr));
        bc.height = Math.max(1, Math.round(BH * dpr));
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    const FAM = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    /* sector names shortened for the narrow boxes, so a title never has to be
       squeezed into the percentage beside it */
    const SEC_SHORT = {
      'Communication Services': 'COMM SV',
      'Consumer Cyclical': 'CONS CYC',
      'Consumer Defensive': 'CONS DEF',
      'Financial Services': 'FIN SV',
      'Basic Materials': 'BASIC MAT',
      'Real Estate': 'REAL ESTATE'
    };
    /* text that fits a width: it ends with an ellipsis rather than being squashed,
       and comes back empty when there is no room for it at all */
    const fitText = (txt, maxW) => {
      if (!(maxW > 0)) return '';
      if (hctx.measureText(txt).width <= maxW) return txt;
      const ell = '…';
      if (hctx.measureText(ell).width > maxW) return '';
      let s = txt;
      while (s.length > 1 && hctx.measureText(s + ell).width > maxW) s = s.slice(0, -1);
      return (s + ell).trim();
    };
    /* the label at the largest size, from maxFs down to 8px, that fits the box */
    const fitLabel = (txt, maxW, maxFs, weight) => {
      let fs = maxFs;
      for (; fs >= 8; fs -= 1) {
        hctx.font = weight + ' ' + fs + 'px ' + FAM;
        if (hctx.measureText(txt).width <= maxW) return { txt: txt, fs: fs };
      }
      hctx.font = weight + ' 8px ' + FAM;
      const cut = fitText(txt, maxW);
      return cut ? { txt: cut, fs: 8 } : null;
    };

    const drawHeat = () => {
      hctx.clearRect(0, 0, HW, HH);
      hctx.fillStyle = '#0a0d14';
      hctx.fillRect(0, 0, HW, HH);
      tiles = [];
      secBoxes = [];
      const font = '600 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      if (!data || !Array.isArray(data.stocks) || !data.stocks.length) {
        hctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        hctx.fillStyle = 'rgba(220,230,245,.7)';
        hctx.textAlign = 'center';
        hctx.fillText(failed ? 'The heat map is not answering right now.' : 'Loading the heat map…', HW / 2, HH / 2);
        return;
      }
      const secMap = new Map();
      data.stocks.forEach((st) => {
        let g = secMap.get(st.sec);
        if (!g) { g = { n: st.sec, v: 0, wsum: 0, list: [] }; secMap.set(st.sec, g); }
        g.v += st.cap;
        g.wsum += st.cap * st.c;
        g.list.push({ v: st.cap, st: st });
      });
      const sectors = Array.from(secMap.values()).sort((a, b) => b.v - a.v);
      const boxes = squarify(sectors, 0, 0, HW, HH);
      const head = 13;
      const headFont = '700 9px ' + FAM;
      boxes.forEach((b) => {
        const g = b.it;
        const pct = g.v ? g.wsum / g.v : 0;
        if (b.w > 2 && b.h > 2) secBoxes.push({ x: b.x, y: b.y, w: b.w, h: b.h, name: g.n });
        /* only a box with room for a title gets the dark header strip */
        const showHead = b.w >= 56 && b.h >= 30;
        const sh = showHead ? Math.min(head, Math.max(11, Math.round(b.h * 0.3))) : 0;
        if (showHead) {
          hctx.fillStyle = 'rgba(8,12,20,.92)';
          hctx.fillRect(b.x, b.y, b.w, sh);
          hctx.font = headFont;
          const pctTxt = (pct > 0 ? '+' : '') + pct.toFixed(2) + '%';
          const pctW = hctx.measureText(pctTxt).width;
          const ty = b.y + sh / 2 + 9 * 0.36;
          const full = g.n.toUpperCase();
          const short = SEC_SHORT[g.n] || full;
          const pick = (maxW) => (hctx.measureText(full).width <= maxW ? full
            : hctx.measureText(short).width <= maxW ? short : fitText(short, maxW));
          /* the percentage is only drawn when the name still has room beside it */
          let showPct = b.w >= 108 && pctW + 34 <= b.w;
          let nameW = b.w - 8 - (showPct ? pctW + 8 : 0);
          let label = pick(nameW);
          if (!label && showPct) { showPct = false; nameW = b.w - 8; label = pick(nameW); }
          hctx.textAlign = 'left';
          hctx.fillStyle = 'rgba(240,244,255,.85)';
          if (label) hctx.fillText(label, b.x + 4, ty);
          if (showPct) {
            hctx.textAlign = 'right';
            hctx.fillStyle = pct > 0 ? '#c8ff2e' : pct < 0 ? '#ff2e88' : 'rgba(220,230,245,.7)';
            hctx.fillText(pctTxt, b.x + b.w - 4, ty);
          }
        }
        const leaves = squarify(g.list, b.x, b.y + sh, b.w, Math.max(0, b.h - sh));
        leaves.forEach((t) => {
          const st = t.it.st;
          const x = t.x + 0.4, y = t.y + 0.4, w = Math.max(0, t.w - 0.8), h = Math.max(0, t.h - 0.8);
          if (w < 0.8 || h < 0.8) return;
          const col = heatColor(st.c);
          hctx.fillStyle = col.fill;
          hctx.fillRect(x, y, w, h);
          tiles.push({ x: x, y: y, w: w, h: h, st: st, sec: st.sec });
          if (w < 26 || h < 13) return;
          hctx.textAlign = 'center';
          hctx.fillStyle = col.dark ? '#04120a' : '#f6f3ec';
          const cx = x + w / 2;
          if (h >= 34 && w >= 40) {
            const fs = clamp(Math.round(Math.min(w / 3.2, h / 2.2)), 8, 15);
            const sym = fitLabel(st.s, w - 4, fs, '700');
            const chg = fitLabel((st.c > 0 ? '+' : '') + st.c.toFixed(2) + '%', w - 4, Math.max(8, fs - 2), '600');
            if (sym && chg) {
              hctx.font = '700 ' + sym.fs + 'px ' + FAM;
              hctx.fillText(sym.txt, cx, y + h / 2 - 1);
              hctx.font = '600 ' + chg.fs + 'px ' + FAM;
              hctx.fillText(chg.txt, cx, y + h / 2 + sym.fs + 1);
              return;
            }
          }
          const one = fitLabel(st.s, w - 4, clamp(Math.round(Math.min(w / 2.6, h * 0.62)), 8, 13), '700');
          if (!one) return;
          hctx.font = '700 ' + one.fs + 'px ' + FAM;
          hctx.fillText(one.txt, cx, y + h / 2 + one.fs * 0.36);
        });
      });
      if (hotSector) {
        tiles.forEach((t) => {
          if (t.sec !== hotSector) {
            hctx.fillStyle = 'rgba(6,8,14,.66)';
            hctx.fillRect(t.x, t.y, t.w, t.h);
          }
        });
        const box = secBoxes.find((s) => s.name === hotSector);
        if (box) {
          hctx.strokeStyle = '#c8ff2e';
          hctx.lineWidth = 2;
          hctx.strokeRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2);
        }
      }
      if (hover >= 0 && hover < tiles.length) {
        const t = tiles[hover];
        const st = t.st;
        const lines = [
          st.s + ' · ' + st.n,
          money(st.p, 'USD') + '  ' + (st.c > 0 ? '+' : '') + st.c.toFixed(2) + '%',
          'Market cap ' + fmtCap(st.cap),
          st.sec
        ];
        hctx.font = font;
        const tw = Math.min(HW - 12, Math.max.apply(null, lines.map((l) => hctx.measureText(l).width)) + 16);
        const th = lines.length * 13 + 10;
        const bx = clamp(t.x + t.w / 2 - tw / 2, 4, Math.max(4, HW - tw - 4));
        let by = t.y - th - 6;
        if (by < 4) by = Math.min(HH - th - 4, t.y + t.h + 6);
        hctx.fillStyle = 'rgba(8,10,18,.96)';
        hctx.strokeStyle = 'rgba(200,215,240,.4)';
        hctx.lineWidth = 1;
        hctx.beginPath();
        if (hctx.roundRect) hctx.roundRect(bx, by, tw, th, 8); else hctx.rect(bx, by, tw, th);
        hctx.fill();
        hctx.stroke();
        hctx.textAlign = 'left';
        lines.forEach((l, i) => {
          hctx.fillStyle = i === 1 ? (st.c > 0 ? '#c8ff2e' : st.c < 0 ? '#ff2e88' : '#f6f3ec') : 'rgba(240,244,255,.92)';
          hctx.fillText(l, bx + 8, by + 16 + i * 13);
        });
      }
    };

    const drawBars = () => {
      if (!bctx) return;
      bctx.clearRect(0, 0, BW, BH);
      bctx.fillStyle = '#070b12';
      bctx.fillRect(0, 0, BW, BH);
      bars = [];
      const list = data && Array.isArray(data.sectors) ? data.sectors : [];
      const font = '600 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      if (!list.length) {
        bctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        bctx.fillStyle = 'rgba(220,230,245,.7)';
        bctx.textAlign = 'center';
        bctx.fillText(failed ? 'Sector performance is not answering right now.' : 'Loading sector performance…', BW / 2, BH / 2);
        return;
      }
      const left = Math.min(126, Math.round(BW * 0.34));
      const right = 46;
      const top = 12, bottom = 24;
      const plotL = left + 6, plotR = BW - right;
      const cx = (plotL + plotR) / 2;
      const half = Math.max(12, (plotR - plotL) / 2);
      const rows = list.length;
      const rh = Math.min(30, (BH - top - bottom) / Math.max(1, rows));
      let maxAbs = 0.5;
      list.forEach((s) => { if (Math.abs(s.pct) > maxAbs) maxAbs = Math.abs(s.pct); });
      bctx.save();
      bctx.setLineDash([3, 4]);
      bctx.strokeStyle = 'rgba(200,215,240,.12)';
      bctx.lineWidth = 1;
      [-1, -0.5, 0.5, 1].forEach((f) => {
        const x = cx + f * half;
        bctx.beginPath();
        bctx.moveTo(x, top);
        bctx.lineTo(x, BH - bottom);
        bctx.stroke();
      });
      bctx.restore();
      bctx.strokeStyle = 'rgba(200,215,240,.28)';
      bctx.beginPath();
      bctx.moveTo(cx, top);
      bctx.lineTo(cx, BH - bottom + 4);
      bctx.stroke();
      bctx.fillStyle = 'rgba(200,215,240,.6)';
      bctx.font = font;
      bctx.textAlign = 'center';
      bctx.fillText('0%', cx, BH - 7);
      bctx.textAlign = 'right';
      bctx.fillText('+' + maxAbs.toFixed(1) + '%', plotR, BH - 7);
      bctx.textAlign = 'left';
      bctx.fillText('-' + maxAbs.toFixed(1) + '%', plotL, BH - 7);
      const fsz = Math.min(11, Math.max(9, Math.round(rh * 0.42)));
      list.forEach((s, i) => {
        const y = top + i * rh;
        const cy = y + rh / 2;
        bars.push({ name: s.name, y: y, h: rh });
        if (hotSector === s.name) {
          bctx.fillStyle = 'rgba(200,255,46,.1)';
          bctx.fillRect(0, y, BW, rh);
        }
        bctx.font = '600 ' + fsz + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        bctx.textAlign = 'right';
        bctx.fillStyle = 'rgba(240,244,255,.88)';
        bctx.fillText(s.name, left, cy + fsz * 0.34, Math.max(10, left - 6));
        const len = clamp(Math.abs(s.pct) / maxAbs, 0, 1) * half;
        const bh = Math.max(5, rh - 8);
        const col = s.pct > 0 ? [46, 154, 82] : s.pct < 0 ? [186, 48, 92] : [96, 102, 116];
        const grad = bctx.createLinearGradient(cx, 0, cx + (s.pct >= 0 ? 1 : -1) * Math.max(1, half), 0);
        grad.addColorStop(0, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',.5)');
        grad.addColorStop(1, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',1)');
        bctx.fillStyle = grad;
        if (s.pct >= 0) bctx.fillRect(cx, cy - bh / 2, Math.max(1, len), bh);
        else bctx.fillRect(cx - Math.max(1, len), cy - bh / 2, Math.max(1, len), bh);
        bctx.font = '700 ' + fsz + 'px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        bctx.fillStyle = s.pct > 0 ? '#c8ff2e' : s.pct < 0 ? '#ff2e88' : 'rgba(240,244,255,.8)';
        const txt = (s.pct > 0 ? '+' : '') + s.pct.toFixed(2) + '%';
        if (s.pct >= 0) {
          bctx.textAlign = 'left';
          bctx.fillText(txt, Math.min(plotR + 2, cx + len + 4), cy + fsz * 0.34, right - 4);
        } else {
          bctx.textAlign = 'right';
          bctx.fillText(txt, Math.max(plotL + 2, cx - len - 4), cy + fsz * 0.34);
        }
      });
    };

    const heatSoon = raf(drawHeat);
    const barsSoon = raf(drawBars);

    const load = async () => {
      if (busy) return;
      busy = true;
      try {
        const d = await getMarket('heat=1');
        if (!d || !Array.isArray(d.stocks)) throw new Error(d && d.error ? d.error : 'The heat map did not answer right now.');
        data = d;
        failed = false;
        if (d.stale) {
          if (hstatus) hstatus.textContent = 'Showing the last live prices from ' + stamp(d.updated || Date.now()) + ' · the feed did not answer just now · retrying every 8 seconds';
          if (bstatus) bstatus.textContent = 'Last live sector performance · ' + data.sectors.length + ' sectors · retrying the live feed every 8 seconds';
          if (note) note.textContent = 'These are the last live prices (' + stamp(d.updated || Date.now()) + '), because the live feed cannot be reached right now. A live sample of US stocks, not the full S&P 500 list.';
          if (!retryTimer && !document.hidden) {
            retryTimer = window.setTimeout(() => { retryTimer = 0; load(); }, 8000);
          }
        } else {
          window.clearTimeout(retryTimer);
          retryTimer = 0;
          if (hstatus) hstatus.textContent = 'Live · Yahoo Finance · ' + data.count + ' companies · updated ' + stamp(d.updated || Date.now()) + ' · every 60 seconds';
          if (bstatus) bstatus.textContent = 'Market-cap weighted move by sector · ' + data.sectors.length + ' sectors · hover or tap a bar to highlight it above';
          if (note) note.textContent = 'Universe: the most active, large-cap and big movers among US-listed companies that Yahoo Finance screens (worth $5 billion or more) — ' + data.count + ' of them today, a live sample of the market, not the full S&P 500 list. Sizes are market cap; colours are today’s % change. Click (or double-tap) a tile to load its chart above.';
        }
        if (bs) {
          bs.style.height = Math.max(210, data.sectors.length * 30 + 44) + 'px';
          resize();
        }
        hover = -1;
        drawHeat();
        drawBars();
      } catch (e) {
        const snap = await getSnapshot('');
        if (snap && snap.heat && Array.isArray(snap.heat.stocks) && snap.heat.stocks.length) {
          data = {
            count: snap.heat.count || snap.heat.stocks.length,
            stocks: snap.heat.stocks,
            sectors: Array.isArray(snap.heat.sectors) ? snap.heat.sectors : [],
            updated: snap.saved || Date.now()
          };
          failed = false;
          if (bs) {
            bs.style.height = Math.max(210, data.sectors.length * 30 + 44) + 'px';
            resize();
          }
          hover = -1;
          drawHeat();
          drawBars();
          if (hstatus) hstatus.textContent = 'Saved snapshot from ' + stamp(snap.saved || Date.now()) + ' — the live heat map is not answering right now; retrying every 8 seconds';
          if (bstatus) bstatus.textContent = 'Saved snapshot · ' + data.sectors.length + ' sectors · retrying the live feed every 8 seconds';
          if (note) note.textContent = 'These are the last saved prices (snapshot from ' + stamp(snap.saved || Date.now()) + '), because the live feed cannot be reached right now. A live sample of US stocks, not the full S&P 500 list.';
        } else {
          failed = true;
          if (hstatus) hstatus.textContent = e && e.message ? e.message : 'The heat map did not answer right now.';
          if (bstatus) bstatus.textContent = 'Sector performance will come back when the feed answers.';
          drawHeat();
          drawBars();
        }
        if (!retryTimer && !document.hidden) {
          retryTimer = window.setTimeout(() => { retryTimer = 0; load(); }, 8000);
        }
      }
      busy = false;
    };

    const start = () => {
      window.clearInterval(timer);
      if (document.hidden) return;
      timer = window.setInterval(load, 60000);
    };

    const tileAt = (e) => {
      const rect = hc.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      for (let i = tiles.length - 1; i >= 0; i -= 1) {
        const t = tiles[i];
        if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return i;
      }
      return -1;
    };
    const pickSymbol = (st) => {
      if (!st) return;
      const ch = Math.round(st.p * st.c) / 100;
      document.dispatchEvent(new CustomEvent('tm-market-pick', { detail: {
        symbol: st.s, name: st.n, label: st.n + ' · ' + st.sec, exchange: st.sec, currency: 'USD',
        price: st.p, change: ch, changePct: st.c, prev: Math.round((st.p - ch) * 100) / 100
      } }));
    };
    hc.addEventListener('pointermove', (e) => {
      const i = tileAt(e);
      if (i !== hover) { hover = i; heatSoon(); }
    });
    hc.addEventListener('pointerdown', (e) => {
      const i = tileAt(e);
      hover = i;
      heatSoon();
      if (i < 0) return;
      const now = Date.now();
      if (e.pointerType !== 'touch' || (tapIdx === i && now - tapAt < 900)) {
        tapIdx = -1;
        pickSymbol(tiles[i].st);
      } else {
        tapIdx = i;
        tapAt = now;
      }
    });
    hc.addEventListener('pointerleave', () => {
      if (hover !== -1) { hover = -1; heatSoon(); }
    });

    const barAt = (e) => {
      if (!bc) return '';
      const rect = bc.getBoundingClientRect();
      const y = e.clientY - rect.top;
      for (let i = 0; i < bars.length; i += 1) {
        if (y >= bars[i].y && y < bars[i].y + bars[i].h) return bars[i].name;
      }
      return '';
    };
    if (bc) {
      bc.addEventListener('pointermove', (e) => {
        const s = barAt(e);
        if (s !== hotSector) { hotSector = s; heatSoon(); barsSoon(); }
      });
      bc.addEventListener('pointerdown', (e) => {
        const s = barAt(e);
        hotSector = hotSector === s ? '' : s;
        heatSoon();
        barsSoon();
      });
      bc.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'touch') return;
        if (hotSector) { hotSector = ''; heatSoon(); barsSoon(); }
      });
    }

    window.addEventListener('resize', () => { resize(); drawHeat(); drawBars(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) window.clearInterval(timer);
      else { load(); start(); }
    });

    resize();
    drawHeat();
    drawBars();
    load();
    start();
  };

  if (document.body && document.body.dataset.page === 'market') { initMarket(); initMarketHeat(); }
  if (document.body && document.body.dataset.page === 'home') initHomeMarket();
})();
