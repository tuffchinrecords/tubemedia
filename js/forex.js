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
  const FEXT_LEVELS = [1.272, 1.618, 2];

  /* indicators (the best five): worked out in the browser from the candles */
  const smaSeries = (vals, period) => {
    const out = new Array(vals.length).fill(null);
    let sum = 0;
    for (let i = 0; i < vals.length; i += 1) {
      sum += vals[i];
      if (i >= period) sum -= vals[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  };
  const emaSeries = (vals, period) => {
    const out = new Array(vals.length).fill(null);
    const k = 2 / (period + 1);
    let prev = null;
    for (let i = 0; i < vals.length; i += 1) {
      const v = vals[i];
      if (v == null || !Number.isFinite(v)) continue;
      prev = prev == null ? v : v * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  };
  const rsiSeries = (vals, period) => {
    const out = new Array(vals.length).fill(null);
    if (vals.length <= period) return out;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i += 1) {
      const ch = vals[i] - vals[i - 1];
      if (ch >= 0) gain += ch; else loss -= ch;
    }
    let ag = gain / period, al = loss / period;
    out[period] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    for (let i = period + 1; i < vals.length; i += 1) {
      const ch = vals[i] - vals[i - 1];
      const g = ch > 0 ? ch : 0;
      const l = ch < 0 ? -ch : 0;
      ag = (ag * (period - 1) + g) / period;
      al = (al * (period - 1) + l) / period;
      out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    }
    return out;
  };
  const bollingerSeries = (vals, period, mult) => {
    const out = new Array(vals.length).fill(null);
    for (let i = period - 1; i < vals.length; i += 1) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j += 1) sum += vals[j];
      const mid = sum / period;
      let v = 0;
      for (let j = i - period + 1; j <= i; j += 1) {
        const d = vals[j] - mid;
        v += d * d;
      }
      const sd = Math.sqrt(v / period);
      out[i] = { mid: mid, up: mid + mult * sd, lo: mid - mult * sd };
    }
    return out;
  };
  const macdSeries = (vals) => {
    const e12 = emaSeries(vals, 12);
    const e26 = emaSeries(vals, 26);
    const line = vals.map((v, i) => (e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null));
    const sig = emaSeries(line, 9);
    const hist = line.map((v, i) => (v != null && sig[i] != null ? v - sig[i] : null));
    return { line: line, sig: sig, hist: hist };
  };

  /* trading sessions: standard local hours of each centre, converted with its own
     daylight saving through the browser's time-zone data */
  const SESSIONS = [
    { key: 'sydney', name: 'Sydney', tz: 'Australia/Sydney', open: 7 * 60, close: 16 * 60 },
    { key: 'tokyo', name: 'Tokyo', tz: 'Asia/Tokyo', open: 9 * 60, close: 18 * 60 },
    { key: 'london', name: 'London', tz: 'Europe/London', open: 8 * 60, close: 17 * 60 },
    { key: 'newyork', name: 'New York', tz: 'America/New_York', open: 8 * 60, close: 17 * 60 }
  ];
  const TZ_FMT = new Map();
  const tzFmt = (tz) => {
    if (TZ_FMT.has(tz)) return TZ_FMT.get(tz);
    let f = null;
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) { f = null; }
    TZ_FMT.set(tz, f);
    return f;
  };
  const tzOffsetMs = (tz, ms) => {
    const f = tzFmt(tz);
    if (!f) return 0;
    try {
      const parts = f.formatToParts(new Date(ms));
      const v = {};
      parts.forEach((p) => { if (p.type) v[p.type] = p.value; });
      let h = Number(v.hour);
      if (h === 24) h = 0;
      const asUtc = Date.UTC(Number(v.year), Number(v.month) - 1, Number(v.day), h, Number(v.minute), Number(v.second));
      return asUtc - Math.floor(ms / 1000) * 1000;
    } catch (e) { return 0; }
  };
  const localParts = (tz, ms) => {
    const d = new Date(ms + tzOffsetMs(tz, ms));
    return {
      y: d.getUTCFullYear(), mo: d.getUTCMonth(), day: d.getUTCDate(),
      wd: d.getUTCDay(), hh: d.getUTCHours(), mm: d.getUTCMinutes(),
      mins: d.getUTCHours() * 60 + d.getUTCMinutes()
    };
  };
  /* the UTC instant when the clock in tz reads y-mo-day hour:min */
  const utcAtLocal = (tz, y, mo, day, hour, min) => {
    const base = Date.UTC(y, mo, day, hour, min, 0);
    let t = base;
    for (let i = 0; i < 3; i += 1) t = base - tzOffsetMs(tz, t);
    return t;
  };
  /* the next Sunday 17:00 in New York, when the FX week reopens */
  const nyWeekOpen = (now) => {
    const ny = localParts('America/New_York', now);
    for (let add = 0; add < 8; add += 1) {
      const d = new Date(Date.UTC(ny.y, ny.mo, ny.day + add));
      if (d.getUTCDay() !== 0) continue;
      const t = utcAtLocal('America/New_York', d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 17, 0);
      if (t > now) return t;
    }
    return now + 7 * 86400000;
  };
  /* session shading colours and the session each bar timestamp falls in */
  const SHADE = {
    sydney: { label: 'Sydney', short: 'Syd', rgb: [25, 231, 255] },
    tokyo: { label: 'Tokyo', short: 'Tyo', rgb: [123, 92, 255] },
    london: { label: 'London', short: 'Ldn', rgb: [255, 230, 77] },
    newyork: { label: 'New York', short: 'NY', rgb: [255, 122, 26] },
    overlap: { label: 'London–New York', short: 'LDN–NY', rgb: [255, 46, 136] }
  };
  const sessionAt = (t) => {
    const ny = localParts('America/New_York', t);
    const weekOpen = (ny.wd === 0 && ny.mins >= 17 * 60) || (ny.wd >= 1 && ny.wd <= 4) || (ny.wd === 5 && ny.mins < 17 * 60);
    if (!weekOpen) return null;
    const open = [];
    SESSIONS.forEach((s) => {
      const lp = localParts(s.tz, t);
      if (lp.wd >= 1 && lp.wd <= 5 && lp.mins >= s.open && lp.mins < s.close) open.push(s.key);
    });
    if (!open.length) return null;
    if (open.indexOf('london') > -1 && open.indexOf('newyork') > -1) {
      return { key: 'overlap', label: SHADE.overlap.label, short: SHADE.overlap.short, rgb: SHADE.overlap.rgb };
    }
    if (open.length === 1) {
      const d = SHADE[open[0]];
      return { key: open[0], label: d.label, short: d.short, rgb: d.rgb };
    }
    let r = 0, g = 0, b = 0;
    open.forEach((k) => { const c = SHADE[k].rgb; r += c[0]; g += c[1]; b += c[2]; });
    const n = open.length;
    return {
      key: open.join('+'),
      label: open.map((k) => SHADE[k].label).join(' + '),
      short: open.map((k) => SHADE[k].short).join('+'),
      rgb: [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
    };
  };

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
  /* on the site itself the feed answers at /api/forex and again at /feed/forex;
     the preview copy of the page is a plain static host with no functions, so it
     asks the live site for the same feed */
  const getFeedBases = () => {
    const host = location.hostname;
    const local = host === 'youtubemedia.com' || /\.youtubemedia\.com$/.test(host);
    return local ? ['/api/forex', '/feed/forex'] : ['https://youtubemedia.com/api/forex'];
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
          last = data && data.error ? new Error(data.error) : new Error('The forex feed did not answer right now.');
        } catch (e) {
          /* no answer at all: the request was blocked or the phone is offline */
          last = new Error(ctrl.signal.aborted ? 'The forex feed did not answer right now.' : 'The forex feed could not be reached.');
          if (ctrl.signal.aborted) answered = true;
        } finally {
          window.clearTimeout(timer);
        }
        if (answered) break;
      }
    }
    throw last || new Error('The forex feed did not answer right now.');
  };

  /* the saved snapshot (forex/snapshot.json, written by an Action every hour):
     the page falls back to it when the live feed cannot be reached at all.
     The time in the address asks for the fresh file, past any edge cache. */
  const getSnapshot = async (url) => {
    try {
      const base = url || 'snapshot.json';
      const res = await fetch(base + (base.indexOf('?') > -1 ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store', headers: { accept: 'application/json' } });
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
    const HEAT = $('#fx-heat');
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
    const SET_SIDE = $$('[data-fx-side]');
    const SET_ENTRY = $('#fx-set-entry');
    const SET_STOP = $('#fx-set-stop');
    const SET_TP1 = $('#fx-set-tp1');
    const SET_TP2 = $('#fx-set-tp2');
    const SET_BAL = $('#fx-set-bal');
    const SET_RISK = $('#fx-set-risk');
    const SET_OUT = $('#fx-set-out');
    const SET_WARN = $('#fx-set-warn');
    const SET_LINE = $('#fx-set-line');
    const SET_LAST = $('#fx-set-last');
    const SET_CLEAR = $('#fx-set-clear');
    const IND_BTN = $('#fx-ind-btn');
    const IND_PANEL = $('#fx-ind');
    const IND_BTNS = $$('[data-fx-ind]');
    const IND_LEGEND = $('#fx-ind-legend');
    const SIG_BTN = $('#fx-sig-btn');
    const SIG_LEGEND = $('#fx-sig-legend');
    const SHADE_BTN = $('#fx-shade-btn');
    const SHADE_LEGEND = $('#fx-shade-legend');
    const FEXT_LEGEND = $('#fx-fib-legend');
    const ZRESET = $('#fx-zreset');
    const ZIN = $('#fx-zin');
    const ZOUT = $('#fx-zout');
    const SESS_UTC = $('#fx-sess-utc');
    const SESS_NEXT = $('#fx-sess-next');
    const SESS_LIST = $('#fx-sess-list');
    const SESS_OV = $('#fx-sess-ov');
    const SESS_AL_LIST = $('#fx-sess-al-list');
    const SESS_AL_MSG = $('#fx-sess-al-msg');
    const SESS_AL_NOTE = $('#fx-sess-al-note');
    const SESS_AL_NOTIFY = $('#fx-sess-notify');
    const SESS_AL_NSTATE = $('#fx-sess-nstate');
    const J_NOTE = $('#fx-j-note');
    const J_SAVE = $('#fx-j-save');
    const J_MSG = $('#fx-j-msg');
    const J_TOTALS = $('#fx-j-totals');
    const J_STATS = $('#fx-j-stats');
    const J_RES_NOTE = $('#fx-j-res-note');
    const J_EQ = $('#fx-j-equity');
    const J_EQ_EMPTY = $('#fx-j-eq-empty');
    const J_PAIRS = $('#fx-j-pairs');
    const J_GROUPS = $('#fx-j-groups');
    const J_WEEKS = $('#fx-j-weeks');
    const J_CAL_PREV = $('#fx-j-cal-prev');
    const J_CAL_NEXT = $('#fx-j-cal-next');
    const J_CAL_TITLE = $('#fx-j-cal-title');
    const J_CAL_GRID = $('#fx-j-cal-grid');
    const J_CAL_LIST = $('#fx-j-cal-list');
    const J_YEARS = $('#fx-j-years');
    const J_WEEKDAYS = $('#fx-j-weekdays');
    const J_YREP_YEAR = $('#fx-j-yrep-year');
    const J_YREP_COPY = $('#fx-j-yrep-copy');
    const J_YREP_PRINT = $('#fx-j-yrep-print');
    const J_YREP_MSG = $('#fx-j-yrep-msg');
    const J_YREP_BOX = $('#fx-j-yrep-box');
    const J_PRINT = $('#fx-j-print');
    const J_MREP_COPY = $('#fx-j-mrep-copy');
    const J_MREP_PRINT = $('#fx-j-mrep-print');
    const J_MREP_MSG = $('#fx-j-mrep-msg');
    const J_MREP_BOX = $('#fx-j-mrep-box');
    const J_WREP_WEEK = $('#fx-j-wrep-week');
    const J_WREP_COPY = $('#fx-j-wrep-copy');
    const J_WREP_PRINT = $('#fx-j-wrep-print');
    const J_WREP_MSG = $('#fx-j-wrep-msg');
    const J_WREP_BOX = $('#fx-j-wrep-box');
    const J_LIST = $('#fx-j-list');
    const J_JSON = $('#fx-j-export');
    const J_CSV = $('#fx-j-csv');
    const J_IMPORT = $('#fx-j-import');
    const J_FILE = $('#fx-j-file');
    const CK_CAP = $('#fx-ck-cap');
    const CK_BTNS = $$('button[data-fx-ck]');
    const CK_AUTO = $$('.fx-ck-item.is-auto');
    const CK_BAR = $('#fx-ck-bar');
    const CK_FILL = $('#fx-ck-fill');
    const CK_NUM = $('#fx-ck-num');
    const CK_VERDICT = $('#fx-ck-verdict');
    const CK_PLAN = $('#fx-ck-plan');
    const CK_COPY = $('#fx-ck-copy');
    const CK_SHARE = $('#fx-ck-share');
    const CK_PNG = $('#fx-ck-png');
    const CK_MSG = $('#fx-ck-msg');
    const CK_RR = $('#fx-ck-rr');
    const CK_RISK = $('#fx-ck-risk');
    const AL_DIR_BTNS = $$('[data-fx-al]');
    const AL_PAIR = $('#fx-al-pair');
    const AL_PRICE = $('#fx-al-price');
    const AL_ADD = $('#fx-al-add');
    const AL_MSG = $('#fx-al-msg');
    const AL_NOTE = $('#fx-al-note');
    const AL_LIST = $('#fx-al-list');
    const AL_NOTIFY = $('#fx-al-notify');
    const AL_NSTATE = $('#fx-al-nstate');
    const CONV_AMT = $('#fx-conv-amt');
    const CONV_FROM = $('#fx-conv-from');
    const CONV_TO = $('#fx-conv-to');
    const CONV_SWAP = $('#fx-conv-swap');
    const CONV_OUT = $('#fx-conv-out');
    const CONV_RATE = $('#fx-conv-rate');
    const CONV_MSG = $('#fx-conv-msg');
    const CMP_PICK = $('#fx-cmp-pick');
    const CMP = $('#fx-cmp');
    const CMP_CANVAS = $('#fx-cmp-canvas');
    const CMP_NAME = $('#fx-cmp-name');
    const CMP_PRICE = $('#fx-cmp-price');
    const CMP_CHG = $('#fx-cmp-chg');
    const cctx = CMP_CANVAS && CMP_CANVAS.getContext ? CMP_CANVAS.getContext('2d') : null;

    let items = [];
    let sel = 'XAUUSD=X';
    let range = '1d';
    /* the minute charts change every minute: a shorter wait between refreshes */
    const refreshMs = () => (range === '1m' ? 20000 : range === '5m' ? 30000 : 60000);
    const RANGE_KEYS = ['1m', '5m', '15m', '1h', '4h', '1d', '5d', '1mo', '3mo', '6mo', '1y'];
    const RANGE_STEP = {
      '1m': 60000, '5m': 300000,
      '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 300000, '5d': 1800000,
      '1mo': 86400000, '3mo': 86400000, '6mo': 86400000, '1y': 86400000
    };
    /* day-labelled ranges: the time axis shows the date, not a clock time */
    const dayBar = (r) => r === '4h' || r === '1mo' || r === '3mo' || r === '6mo' || r === '1y';
    /* ranges over three months: the label carries a short year so the bars stay clear */
    const wideBar = (r) => r === '3mo' || r === '6mo' || r === '1y';
    const dayY = (ms) => day(ms) + " '" + String(new Date(ms).getUTCFullYear()).slice(2);
    const tLab = (t, r) => {
      const d = wideBar(r) ? dayY(t) : day(t);
      return dayBar(r) ? d : r === '1d' ? clock(t) : d + ' ' + clock(t);
    };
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

    /* compare view: a second pair under the chart, kept in the address bar */
    let cmp = '';
    let cmpDetail = null;
    let cmpState = '';
    let CW = 0, CH = 0;
    const cmpCache = new Map();

    /* chart markup: drawings live in this browser's localStorage, per pair */
    let tool = 'cursor';
    let color = '#c8ff2e';
    let selectedId = null;
    let pending = null;
    let live = null;
    let creating = false;
    let grab = null;
    let geo = { ok: false };
    /* zoom: a slice of candles in view; in memory only, never stored */
    let zoom = null;
    let zoomDrag = null;
    /* two fingers on the chart: pinch to zoom into the candles between them */
    let pinch = null;
    /* drag the chart sideways: move along the candles, back into history or forward again */
    let panDrag = null;
    const pointers = new Map();
    /* measure: two snap points on the plot; in memory only, never stored */
    let measure = null;
    const MARK_KEY = 'tm_fx_markup_v1';
    let MARK = {};
    const UNDO = new Map();

    /* trade setup: entry, stop-loss, targets and position size (in memory only) */
    const setup = { side: 'long', entry: NaN, stop: NaN, tp1: NaN, tp2: NaN, balance: 5000, riskPct: 1 };
    let setupGrab = null;

    /* indicators: only the best five, off until switched on */
    const ind = { sma: false, ema: false, bb: false, rsi: false, macd: false };

    /* buy and sell signals: a simple EMA rule, off until switched on (in memory only) */
    let sigOn = false;
    /* the price scale: drag the price axis to stretch or squeeze it; 1 is the default */
    let yScale = 1;
    let yScaleDrag = null;
    let lastAxisTap = 0;

    /* session shading: off until switched on; computed in the browser only */
    let shadeSessions = false;
    let shadeCache = null;

    /* pre-trade checklist: five ticks by hand, two measured from the setup */
    const check = { trend: false, level: false, entry: false, stop: false, session: false };

    /* price alerts: above or below a price, one fire each, this device only */
    let alerts = [];
    let alertDir = 'above';

    /* currency converter: how each currency on the board gets to USD */
    const CONV = [
      { code: 'USD', pair: '', quote: '', inv: false },
      { code: 'EUR', pair: 'EUR/USD', quote: 'EURUSD=X', inv: false },
      { code: 'GBP', pair: 'GBP/USD', quote: 'GBPUSD=X', inv: false },
      { code: 'JPY', pair: 'USD/JPY', quote: 'USDJPY=X', inv: true },
      { code: 'AUD', pair: 'AUD/USD', quote: 'AUDUSD=X', inv: false },
      { code: 'CAD', pair: 'USD/CAD', quote: 'USDCAD=X', inv: true },
      { code: 'CHF', pair: 'USD/CHF', quote: 'USDCHF=X', inv: true },
      { code: 'NZD', pair: 'NZD/USD', quote: 'NZDUSD=X', inv: false },
      { code: 'XAU', pair: 'XAU/USD', quote: 'XAUUSD=X', inv: false }
    ];

    /* pinned pairs: this browser's localStorage only, at the top of the Pairs list */
    const PIN_KEY = 'tm_fx_pins_v1';
    let PIN = [];
    const loadPins = () => {
      PIN = [];
      try {
        const raw = JSON.parse(window.localStorage.getItem(PIN_KEY) || '[]');
        if (Array.isArray(raw)) {
          raw.forEach((s) => {
            if (typeof s === 'string' && s && PIN.indexOf(s) < 0) PIN.push(s);
          });
        }
      } catch (e) { PIN = []; }
    };
    const savePins = () => {
      try { window.localStorage.setItem(PIN_KEY, JSON.stringify(PIN)); } catch (e) { /* storage off */ }
    };
    const isPinned = (symbol) => PIN.indexOf(symbol) > -1;
    const togglePin = (symbol) => {
      if (!symbol) return;
      if (isPinned(symbol)) PIN = PIN.filter((s) => s !== symbol);
      else PIN = PIN.concat([symbol]);
      savePins();
      renderList();
      renderTape();
      if (LIST) {
        const again = LIST.querySelector('button[data-fx-pin="' + symbol + '"]');
        if (again) { try { again.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    };

    try {
      const q = new URLSearchParams(location.search);
      const s = codeOf(q.get('symbol'));
      if (s) sel = s;
      const r = String(q.get('range') || '');
      if (RANGE_KEYS.indexOf(r) > -1) range = r;
      const side = String(q.get('dir') || '').toLowerCase();
      if (side === 'short' || side === 'long') setup.side = side;
      ['entry', 'stop', 'tp1', 'tp2'].forEach((k) => {
        const v = parseFloat(q.get(k));
        if (Number.isFinite(v) && v > 0) setup[k] = v;
      });
      const cc = codeOf(q.get('compare'));
      if (cc && cc !== sel) cmp = cc;
    } catch (e) { /* ignore */ }

    let padL = 12, padR = 68, padT = 14, padB = 22;

    const setStatus = (t) => { if (STATUS) STATUS.textContent = t; };

    const resize = () => {
      W = canvas.clientWidth || stage.clientWidth || 320;
      H = canvas.clientHeight || stage.clientHeight || 280;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (CMP_CANVAS && CMP && !CMP.hidden && cctx) {
        CW = CMP_CANVAS.clientWidth || W;
        CH = CMP_CANVAS.clientHeight || 180;
        CMP_CANVAS.width = Math.max(1, Math.round(CW * dpr));
        CMP_CANVAS.height = Math.max(1, Math.round(CH * dpr));
        cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    const current = () => detail || items.find((x) => x.symbol === sel) || null;

    const setHead = (it) => {
      if (!it) return;
      const dg = it.digits == null ? 4 : it.digits;
      if (NAME) NAME.textContent = it.name;
      if (META) {
        const lab = it.label || '';
        const ex = it.exchange && lab.indexOf(it.exchange) === -1 ? ' · ' + it.exchange : '';
        META.textContent = lab + ex + ' · ' + (it.currency || 'USD');
      }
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

    /* currency converter: USD per unit of each currency, from the quotes on the board */
    const convUsd = (code) => {
      const c = CONV.find((x) => x.code === code);
      if (!c) return { pair: code };
      if (!c.quote) return { v: 1 };
      const it = items.find((x) => x.symbol === c.quote);
      const p = it && it.price != null ? Number(it.price) : NaN;
      if (!Number.isFinite(p) || p <= 0) return { pair: c.pair };
      return { v: c.inv ? 1 / p : p };
    };

    const fmtConvRate = (v) => {
      if (!Number.isFinite(v)) return '—';
      const a = Math.abs(v);
      try {
        if (a >= 100) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        if (a >= 1) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
        return v.toLocaleString('en-US', { maximumSignificantDigits: 5 });
      } catch (e) { return String(v); }
    };

    const renderConv = () => {
      if (!CONV_OUT && !CONV_RATE && !CONV_MSG) return;
      const from = String((CONV_FROM && CONV_FROM.value) || 'XAU').toUpperCase();
      const to = String((CONV_TO && CONV_TO.value) || 'USD').toUpperCase();
      const raw = CONV_AMT ? String(CONV_AMT.value).trim() : '';
      const amt = raw === '' ? NaN : Number(raw);
      if (CONV_MSG) { CONV_MSG.textContent = ''; CONV_MSG.className = 'fx-conv-msg'; }
      if (CONV_RATE) CONV_RATE.textContent = '—';
      if (CONV_OUT) CONV_OUT.textContent = '—';
      const uf = convUsd(from);
      const ut = convUsd(to);
      const miss = [];
      if (uf.pair && miss.indexOf(uf.pair) < 0) miss.push(uf.pair);
      if (ut.pair && miss.indexOf(ut.pair) < 0) miss.push(ut.pair);
      if (miss.length) {
        if (CONV_MSG) {
          CONV_MSG.textContent = items.length
            ? 'The ' + miss.join(' and ') + (miss.length > 1 ? ' rates are' : ' rate is') + ' not on the board right now, so this conversion cannot be shown.'
            : 'The rates are not on the board yet, so this conversion cannot be shown.';
          CONV_MSG.className = 'fx-conv-msg is-bad';
        }
        return;
      }
      const rate = uf.v / ut.v;
      if (CONV_RATE) {
        const when = updated ? (stale ? ' · saved snapshot from ' + stamp(updated) : ' · rates updated ' + stamp(updated)) : '';
        CONV_RATE.textContent = '1 ' + from + ' = ' + fmtConvRate(rate) + ' ' + to + when;
      }
      if (!Number.isFinite(amt) || amt < 0) {
        if (CONV_MSG) {
          CONV_MSG.textContent = 'Enter an amount of 0 or more to convert.';
          CONV_MSG.className = 'fx-conv-msg is-bad';
        }
        return;
      }
      const out = amt * rate;
      if (CONV_OUT) {
        const shown = amt.toLocaleString('en-US', { maximumFractionDigits: 8 });
        const dg = to === 'XAU' && Math.abs(out) < 1 ? 4 : 2;
        CONV_OUT.textContent = shown + ' ' + from + ' = ' + fmtPx(out, dg) + ' ' + to;
      }
    };

    /* heat map: one tile per pair on the board, shaded by today's change */
    const renderHeat = () => {
      if (!HEAT) return;
      HEAT.textContent = '';
      if (!items.length) {
        const none = document.createElement('p');
        none.className = 'fx-heat-empty';
        none.textContent = 'The heat map appears once the rates are on the board.';
        HEAT.appendChild(none);
        return;
      }
      items.forEach((it) => {
        const v = Number(it.changePct);
        const ok = it.price != null && Number.isFinite(v);
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'fx-heat-t' + (it.symbol === sel ? ' is-on' : '');
        tile.dataset.sym = it.symbol;
        tile.setAttribute('aria-pressed', String(it.symbol === sel));
        tile.setAttribute('aria-label', ok
          ? it.name + ': ' + (v > 0 ? 'up ' : v < 0 ? 'down ' : 'unchanged ') + Math.abs(v).toFixed(2) + '% today'
          : it.name + ': today\'s change is not on the board');
        if (ok && v !== 0) {
          const s = clamp(Math.abs(v) / 1.5, 0, 1);
          const a = (0.12 + 0.55 * s).toFixed(3);
          tile.style.background = v > 0 ? 'rgba(38,166,154,' + a + ')' : 'rgba(239,83,80,' + a + ')';
        }
        const code = document.createElement('span');
        code.className = 'fx-heat-c';
        code.textContent = it.name;
        const ch = document.createElement('span');
        ch.className = 'fx-heat-p';
        ch.textContent = ok ? pct(v) : '—';
        tile.appendChild(code);
        tile.appendChild(ch);
        HEAT.appendChild(tile);
      });
    };

    const renderList = () => {
      if (!LIST) return;
      LIST.textContent = '';
      const rowFor = (it) => {
        const dg = it.digits == null ? 4 : it.digits;
        const row = document.createElement('div');
        row.className = 'fx-row' + (it.symbol === sel ? ' fx-row--on' : '');

        const main = document.createElement('button');
        main.type = 'button';
        main.className = 'fx-row-main';
        main.setAttribute('aria-pressed', String(it.symbol === sel));
        main.dataset.sym = it.symbol;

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

        main.appendChild(sym);
        main.appendChild(nm);
        main.appendChild(px);

        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'fx-pin';
        pin.dataset.fxPin = it.symbol;
        const on = isPinned(it.symbol);
        pin.setAttribute('aria-pressed', String(on));
        pin.setAttribute('aria-label', (on ? 'Unpin ' : 'Pin ') + it.name);
        pin.title = on ? 'Unpin ' + it.name : 'Pin ' + it.name;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        ['M9 4h6l-1 5 3 2v2H7v-2l3-2-1-5z', 'M12 13v7'].forEach((d) => {
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', d);
          svg.appendChild(path);
        });
        pin.appendChild(svg);

        row.appendChild(main);
        row.appendChild(pin);
        return row;
      };
      const pinned = items.filter((it) => isPinned(it.symbol));
      const rest = items.filter((it) => !isPinned(it.symbol));
      if (pinned.length) {
        const title = document.createElement('p');
        title.className = 'fx-pin-title';
        title.textContent = 'Favourites';
        LIST.appendChild(title);
        pinned.forEach((it) => LIST.appendChild(rowFor(it)));
      }
      rest.forEach((it) => LIST.appendChild(rowFor(it)));
      fillPick();
      fillCmpPick();
      renderSetup();
      renderConv();
      renderHeat();
    };

    let tapeKey = '';
    const renderTape = () => {
      if (!TAPE) return;
      const first = items.filter((it) => isPinned(it.symbol));
      const after = items.filter((it) => !isPinned(it.symbol));
      const order = first.concat(after);
      /* the rates refresh every minute; when none of them changed, and the pins
         are the same, the strip is left alone so its scroll never shifts */
      const key = order.map((it) => it.symbol + '|' + it.price + '|' + it.changePct).join(' ');
      if (key === tapeKey) return;
      tapeKey = key;
      TAPE.textContent = '';
      order.concat(order).forEach((it) => {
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

    /* buy and sell signals: EMA 9 crossing EMA 21 on the closes — a simple, readable
       rule on past candles (in the browser only); it can be wrong, and is not advice */
    const emaSeries = (vals, per) => {
      const out = new Array(vals.length).fill(NaN);
      if (!vals.length || per < 1) return out;
      const k = 2 / (per + 1);
      let prev = vals[0];
      out[0] = prev;
      for (let i = 1; i < vals.length; i += 1) {
        prev = vals[i] * k + prev * (1 - k);
        out[i] = prev;
      }
      return out;
    };
    const signalsOf = (list) => {
      const out = [];
      if (!Array.isArray(list) || list.length < 24) return { sig: out, fast: [], slow: [] };
      const closes = list.map((p) => p.c);
      const fast = emaSeries(closes, 9);
      const slow = emaSeries(closes, 21);
      for (let i = 22; i < list.length; i += 1) {
        const a = fast[i - 1] - slow[i - 1];
        const b = fast[i] - slow[i];
        if (a <= 0 && b > 0) out.push({ i: i, kind: 'buy', t: list[i].t });
        else if (a >= 0 && b < 0) out.push({ i: i, kind: 'sell', t: list[i].t });
      }
      return { sig: out, fast: fast, slow: slow };
    };

    const draw = () => {
      if (!W || !H) return;
      const full = !!(CARD && CARD.classList.contains('is-full'));
      padL = full ? 56 : 12;
      padR = 68;
      padT = full ? 12 : 14;
      padB = shadeSessions ? 36 : 22;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#131722';
      ctx.fillRect(0, 0, W, H);
      const cur = current();
      const dg = cur && cur.digits != null ? cur.digits : 4;
      const px = (v) => fmtPx(v, dg);
      const allPts = (detail && Array.isArray(detail.points) ? detail.points : []).filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0);
      let from = 0;
      let pts = allPts;
      if (zoom) {
        const za = clamp(Math.round(Math.min(zoom.a, zoom.b)), 0, Math.max(0, allPts.length - 1));
        const zb = clamp(Math.round(Math.max(zoom.a, zoom.b)), 0, Math.max(0, allPts.length - 1));
        if (allPts.length && zb - za >= 1) {
          pts = allPts.slice(za, zb + 1);
          from = za;
        } else {
          zoom = null;
          zoomDrag = null;
          measure = null;
          syncZoom();
        }
      }
      const fs = full ? 11 : 10;
      const font = '500 ' + fs + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      const fontB = '600 ' + fs + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      /* the axis ink is a touch brighter in Trader view, where the chart fills the screen */
      const axisInk = full ? '#a2a6b1' : '#787b86';
      if (!pts.length) {
        geo = { ok: false };
        syncZoom();
        if (OHLC) OHLC.hidden = true;
        if (IND_LEGEND) IND_LEGEND.hidden = true;
        if (SHADE_LEGEND) SHADE_LEGEND.hidden = true;
        if (FEXT_LEGEND && !FEXT_LEGEND.hidden) FEXT_LEGEND.hidden = true;
        if (SIG_LEGEND && !SIG_LEGEND.hidden) SIG_LEGEND.hidden = true;
        ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillStyle = '#b2b5be';
        ctx.textAlign = 'center';
        const msg = chartState === 'loading' ? ['Loading the chart…']
          : chartState === 'ok' ? ['No candles for this range.']
            : stale ? ['No saved chart for this range', 'The rates are the saved snapshot — tap Refresh to try again.']
              : ['The chart did not answer', 'Tap Refresh to try again.'];
        const y0 = H / 2 - (msg.length - 1) * 8.5 + 4;
        msg.forEach((line, i) => ctx.fillText(line, W / 2, y0 + i * 17, W - 24));
        drawCmp();
        return;
      }
      const hasVol = pts.some((p) => p.v > 0);
      const plotW = Math.max(10, W - padL - padR);
      /* panes under the price chart, in TradingView order: volume, RSI, MACD */
      const active = [];
      if (hasVol) active.push('vol');
      if (ind.rsi) active.push('rsi');
      if (ind.macd) active.push('macd');
      const avail = H - padT - padB;
      const gapP = 6;
      let paneH = Math.min(58, Math.max(30, Math.round(avail * 0.15)));
      while (active.length && avail - active.length * (paneH + gapP) < 96 && paneH > 24) paneH -= 2;
      const panes = {};
      let cursor = H - padB;
      for (let k = active.length - 1; k >= 0; k -= 1) {
        const key = active[k];
        panes[key] = { top: cursor - paneH, bottom: cursor };
        cursor -= paneH + gapP;
      }
      const priceTop = padT;
      const priceBottom = active.length ? Math.max(priceTop + 40, cursor) : H - padB;
      const chartBottom = H - padB;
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
      /* the price scale: drag the price axis to stretch or squeeze it around the middle */
      if (yScale !== 1) {
        const mid = (lo + hi) / 2;
        const half = (hi - lo) / 2 * yScale;
        lo = mid - half;
        hi = mid + half;
      }
      const yOf = (v) => priceBottom - (v - lo) / (hi - lo) * (priceBottom - priceTop);
      const n = pts.length;
      /* keep some air between the candles and the price axis on the right, so the
         latest bars are not pinned against the edge */
      const rightGap = Math.max(16, Math.min(Math.round(plotW * 0.13), 60));
      const span = Math.max(10, plotW - rightGap);
      const step = span / Math.max(1, n);
      const xOf = (i) => padL + (i + 0.5) * step;
      const cw = Math.max(1.4, Math.min(full ? 12 : 9, step * 0.62));
      geo = { ok: true, it: cur, pts, step, span, plotW, priceTop, priceBottom, chartBottom, panes, lo, hi, pip: pipSize(cur), xOf, yOf, cw, from, all: allPts };
      syncZoom();

      /* session shading: tints each bar by the forex session it falls in */
      if (shadeSessions) {
        if (SHADE_LEGEND) SHADE_LEGEND.hidden = false;
        if (!shadeCache || shadeCache.ref !== detail || shadeCache.n !== n || shadeCache.from !== from) {
          shadeCache = { ref: detail, n: n, from: from, list: pts.map((p) => sessionAt(p.t)) };
        }
        const slist = shadeCache.list;
        let si = 0;
        while (si < n) {
          const info = slist[si];
          if (!info) { si += 1; continue; }
          let sj = si + 1;
          while (sj < n && slist[sj] && slist[sj].key === info.key) sj += 1;
          const xa = clamp(xOf(si) - cw / 2, padL, padL + plotW);
          const xb = clamp(xOf(sj - 1) + cw / 2, padL, padL + plotW);
          if (xb - xa > 0.5) {
            ctx.fillStyle = 'rgba(' + info.rgb[0] + ',' + info.rgb[1] + ',' + info.rgb[2] + ',.09)';
            ctx.fillRect(xa, priceTop, xb - xa, priceBottom - priceTop);
          }
          si = sj;
        }
      } else if (SHADE_LEGEND && !SHADE_LEGEND.hidden) {
        SHADE_LEGEND.hidden = true;
      }

      /* the last-price tag: its box is worked out first, so the axis labels and the
         header keep clear of it. It shows the price and the wall-clock countdown to
         bar close, or the saved chart's own last bar time when the feed is down */
      const dash = (on) => { ctx.setLineDash(on ? [2, 3] : []); };
      let lastTag = null;
      let tagBox = null;
      if (from + n >= allPts.length) {
        const last = pts[n - 1];
        const lastCol = last.c >= last.o ? '#26a69a' : '#ef5350';
        const stepMs = RANGE_STEP[range] || 86400000;
        const p2 = (v) => (v < 10 ? '0' + v : String(v));
        let cd = '';
        if (chartState === 'snap') {
          /* the saved chart's last bar is not the bar open now: say when its
             price was, rather than count down to a bar that is not drawn */
          cd = dayBar(range) ? day(last.t) : clock(last.t);
        } else {
          const rem = Math.max(0, (Math.floor(Date.now() / stepMs) + 1) * stepMs - Date.now());
          if (rem > 0) {
            const s = Math.floor(rem / 1000);
            const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
            cd = h > 0 ? h + ':' + p2(m) + ':' + p2(ss) : p2(m) + ':' + p2(ss);
          }
        }
        const ly = clamp(yOf(last.c), priceTop + 2, priceBottom - 2);
        const tagW = Math.max(44, padR - 6);
        const tagH = cd ? 30 : 16;
        const tagY = clamp(ly - tagH / 2, priceTop, Math.max(priceTop, priceBottom - tagH));
        lastTag = { last: last, col: lastCol, ly: ly, cd: cd, tagW: tagW, tagH: tagH, tagY: tagY };
        tagBox = { y0: tagY - 2, y1: tagY + tagH + 2 };
      }

      /* dotted price grid and right-hand price labels, skipping labels under the tag */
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
        if (tagBox && y + 4.5 > tagBox.y0 && y - 8.5 < tagBox.y1) continue;
        ctx.fillStyle = axisInk;
        ctx.fillText(px(v), padL + plotW + 7, y + 3.5);
      }

      /* dotted vertical grid and time labels under the plot: each gridline sits on a
         real bar, snapped to a tidy step (every 30 minutes on intraday charts), with
         as many labels as fit and none overlapping */
      const labOf = (t) => tLab(t, range);
      const stepMs = RANGE_STEP[range] || 86400000;
      const snapMs = Math.max(stepMs, Math.ceil(1800000 / stepMs) * stepMs);
      const tStart = pts[0].t, tEnd = pts[n - 1].t;
      const want = Math.max(2, Math.min(6, Math.floor(plotW / 86) + 1, n));
      let lastIdx = -1;
      let placedRight = -1e9;
      for (let k = 0; k < want; k += 1) {
        const targetT = tStart + (tEnd - tStart) * k / Math.max(1, want - 1);
        let i = Math.round((Math.round(targetT / snapMs) * snapMs - tStart) / stepMs);
        i = clamp(i, 0, n - 1);
        if (i === lastIdx) continue;
        lastIdx = i;
        const tx = xOf(i);
        ctx.strokeStyle = 'rgba(240,243,250,.06)';
        ctx.beginPath();
        ctx.moveTo(tx, priceTop);
        ctx.lineTo(tx, chartBottom);
        ctx.stroke();
        const label = labOf(pts[i].t);
        ctx.font = font;
        ctx.textAlign = 'left';
        const lw = ctx.measureText(label).width;
        const lx = clamp(tx - lw / 2, padL + 2, Math.max(padL + 2, padL + plotW - lw - 2));
        if (lx < placedRight + 10) continue;
        placedRight = lx + lw;
        ctx.fillStyle = axisInk;
        ctx.fillText(label, lx, H - 6);
      }
      dash(false);

      /* session names along the bottom of the chart, when shading is on */
      if (shadeSessions && shadeCache) {
        const slist = shadeCache.list;
        ctx.font = '600 9px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.textAlign = 'center';
        let si = 0;
        while (si < n) {
          const info = slist[si];
          if (!info) { si += 1; continue; }
          let sj = si + 1;
          while (sj < n && slist[sj] && slist[sj].key === info.key) sj += 1;
          const xa = clamp(xOf(si) - cw / 2, padL, padL + plotW);
          const xb = clamp(xOf(sj - 1) + cw / 2, padL, padL + plotW);
          const bw = xb - xa;
          if (bw > 6) {
            ctx.fillStyle = 'rgba(' + info.rgb[0] + ',' + info.rgb[1] + ',' + info.rgb[2] + ',.28)';
            ctx.fillRect(xa + 0.5, chartBottom + 2, Math.max(1, bw - 1), 12);
            let text = '';
            if (ctx.measureText(info.label).width + 6 <= bw) text = info.label;
            else if (info.short && ctx.measureText(info.short).width + 6 <= bw) text = info.short;
            if (text) {
              ctx.fillStyle = '#f6f3ec';
              ctx.fillText(text, (xa + xb) / 2, chartBottom + 11, Math.max(10, bw - 6));
            }
          }
          si = sj;
        }
      }

      /* watermark: the Tube Media mark, bottom-left of the plot, behind the lines and candles */
      ctx.font = '900 15px "Arial Black", Impact, Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(240,243,250,.22)';
      ctx.fillText('TM', padL + 6, priceBottom - 6);

      /* clip a pane to its own box, so stretched candles and lines stay inside it */
      const clipPlot = (top, bottom, fn) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(padL, top, plotW, Math.max(1, bottom - top));
        ctx.clip();
        fn();
        ctx.restore();
      };

      /* previous close: dotted blue line */
      if (detail && detail.prev != null) {
        clipPlot(priceTop, priceBottom, () => {
          const y = yOf(detail.prev);
          dash(true);
          ctx.strokeStyle = 'rgba(41,98,255,.75)';
          ctx.beginPath();
          ctx.moveTo(padL, y);
          ctx.lineTo(padL + plotW, y);
          ctx.stroke();
          dash(false);
        });
      }

      /* volume bars in the volume pane, when the feed has any */
      const vp = panes.vol;
      if (vp && maxV > 0 && vp.bottom - vp.top > 8) {
        clipPlot(vp.top, vp.bottom, () => {
          pts.forEach((p, i) => {
            const h = (p.v || 0) / maxV * (vp.bottom - vp.top);
            if (h <= 0.4) return;
            ctx.fillStyle = p.c >= p.o ? 'rgba(38,166,154,.5)' : 'rgba(239,83,80,.5)';
            ctx.fillRect(xOf(i) - cw / 2, vp.bottom - h, cw, h);
          });
        });
        ctx.font = fontB;
        ctx.textAlign = 'left';
        ctx.fillStyle = axisInk;
        ctx.fillText('Vol', padL + 4, vp.top + 10);
      }

      /* candlesticks: teal up, red down */
      clipPlot(priceTop, priceBottom, () => {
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
      });

      /* indicators: only the best five, drawn from the same candles */
      const closes = pts.map((p) => p.c);
      const strokeSeries = (series, col, width) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = width || 1.4;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < n; i += 1) {
          const v = series[i];
          if (v == null || !Number.isFinite(v)) { started = false; continue; }
          const x = xOf(i), y = yOf(v);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      const legendBits = [];
      if (ind.bb) {
        const bb = bollingerSeries(closes, 20, 2);
        clipPlot(priceTop, priceBottom, () => {
          ctx.fillStyle = 'rgba(179,136,255,.07)';
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < n; i += 1) {
            const b = bb[i];
            if (!b) continue;
            const x = xOf(i);
            if (!started) { ctx.moveTo(x, yOf(b.up)); started = true; } else ctx.lineTo(x, yOf(b.up));
          }
          for (let i = n - 1; i >= 0; i -= 1) {
            const b = bb[i];
            if (!b) continue;
            ctx.lineTo(xOf(i), yOf(b.lo));
          }
          if (started) { ctx.closePath(); ctx.fill(); }
          strokeSeries(bb.map((b) => (b ? b.mid : null)), 'rgba(179,136,255,.9)', 1.2);
          strokeSeries(bb.map((b) => (b ? b.up : null)), 'rgba(179,136,255,.55)', 1);
          strokeSeries(bb.map((b) => (b ? b.lo : null)), 'rgba(179,136,255,.55)', 1);
        });
        const lb = bb[n - 1];
        if (lb) legendBits.push('BB 20 2 ' + px(lb.up) + ' / ' + px(lb.lo));
      }
      if (ind.sma) {
        const s = smaSeries(closes, 20);
        clipPlot(priceTop, priceBottom, () => strokeSeries(s, '#4c8dff', 1.4));
        if (s[n - 1] != null) legendBits.push('SMA 20 ' + px(s[n - 1]));
      }
      if (ind.ema) {
        const e = emaSeries(closes, 50);
        clipPlot(priceTop, priceBottom, () => strokeSeries(e, '#ff9800', 1.4));
        if (e[n - 1] != null) legendBits.push('EMA 50 ' + px(e[n - 1]));
      }
      if (ind.rsi && panes.rsi) {
        const pn = panes.rsi, h = pn.bottom - pn.top;
        const ys = (v) => pn.bottom - (v / 100) * h;
        dash(true);
        ctx.strokeStyle = 'rgba(240,243,250,.14)';
        ctx.lineWidth = 1;
        [30, 50, 70].forEach((lv) => {
          ctx.beginPath();
          ctx.moveTo(padL, ys(lv));
          ctx.lineTo(padL + plotW, ys(lv));
          ctx.stroke();
        });
        dash(false);
        const ser = rsiSeries(closes, 14);
        clipPlot(pn.top, pn.bottom, () => {
          ctx.strokeStyle = '#b388ff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < n; i += 1) {
            const v = ser[i];
            if (v == null || !Number.isFinite(v)) { started = false; continue; }
            const x = xOf(i), y = ys(v);
            if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
          }
          ctx.stroke();
        });
        const rv = ser[n - 1];
        ctx.font = fontB;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#b388ff';
        ctx.fillText('RSI 14' + (rv != null ? ' ' + rv.toFixed(1) : ''), padL + 4, pn.top + 10);
        if (rv != null) legendBits.push('RSI 14 ' + rv.toFixed(1));
      }
      if (ind.macd && panes.macd) {
        const pn = panes.macd, h = pn.bottom - pn.top;
        const md = macdSeries(closes);
        let ml = Infinity, mh = -Infinity;
        for (let i = 0; i < n; i += 1) {
          [md.line[i], md.sig[i], md.hist[i]].forEach((v) => {
            if (v != null && Number.isFinite(v)) { ml = Math.min(ml, v); mh = Math.max(mh, v); }
          });
        }
        if (!Number.isFinite(ml) || !Number.isFinite(mh)) { ml = -1; mh = 1; }
        ml = Math.min(ml, 0);
        mh = Math.max(mh, 0);
        if (mh <= ml) mh = ml + 1e-9;
        const yPad = (mh - ml) * 0.12;
        ml -= yPad;
        mh += yPad;
        const ys = (v) => pn.bottom - (v - ml) / (mh - ml) * h;
        dash(true);
        ctx.strokeStyle = 'rgba(240,243,250,.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, ys(0));
        ctx.lineTo(padL + plotW, ys(0));
        ctx.stroke();
        dash(false);
        const zeroY = ys(0);
        for (let i = 0; i < n; i += 1) {
          const v = md.hist[i];
          if (v == null || !Number.isFinite(v)) continue;
          const y = ys(v);
          ctx.fillStyle = v >= 0 ? 'rgba(38,166,154,.6)' : 'rgba(239,83,80,.6)';
          ctx.fillRect(xOf(i) - cw / 2, Math.min(zeroY, y), cw, Math.max(1, Math.abs(y - zeroY)));
        }
        clipPlot(pn.top, pn.bottom, () => {
          ctx.strokeStyle = '#4c8dff';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < n; i += 1) {
            const v = md.line[i];
            if (v == null || !Number.isFinite(v)) { started = false; continue; }
            const x = xOf(i), y = ys(v);
            if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.strokeStyle = '#ff9800';
          ctx.beginPath();
          started = false;
          for (let i = 0; i < n; i += 1) {
            const v = md.sig[i];
            if (v == null || !Number.isFinite(v)) { started = false; continue; }
            const x = xOf(i), y = ys(v);
            if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
          }
          ctx.stroke();
        });
        ctx.font = fontB;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#b2b5be';
        ctx.fillText('MACD 12 26 9', padL + 4, pn.top + 10);
      }
      if (IND_LEGEND) {
        if (legendBits.length) {
          const t = legendBits.join('  ·  ');
          if (IND_LEGEND.textContent !== t || IND_LEGEND.hidden) {
            IND_LEGEND.textContent = t;
            IND_LEGEND.hidden = false;
          }
        } else if (!IND_LEGEND.hidden) {
          IND_LEGEND.hidden = true;
        }
      }

      /* trade setup: risk/reward box and levels */
      drawSetup();

      /* zoom drag: the slice of candles the visitor is dragging across */
      if (zoomDrag) {
        const zx0 = clamp(Math.min(zoomDrag.x0, zoomDrag.x1), padL, padL + plotW);
        const zx1 = clamp(Math.max(zoomDrag.x0, zoomDrag.x1), padL, padL + plotW);
        if (zx1 - zx0 > 0.5) {
          ctx.fillStyle = 'rgba(41,98,255,.16)';
          ctx.fillRect(zx0, priceTop, zx1 - zx0, chartBottom - priceTop);
          ctx.strokeStyle = '#2962ff';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(zx0 + 0.5, priceTop);
          ctx.lineTo(zx0 + 0.5, chartBottom);
          ctx.moveTo(zx1 - 0.5, priceTop);
          ctx.lineTo(zx1 - 0.5, chartBottom);
          ctx.stroke();
        }
      }

      /* last price: dotted line and the tag worked out at the top, with the countdown */
      if (lastTag) {
        const last = lastTag.last;
        dash(true);
        ctx.strokeStyle = hexA(lastTag.col, 0.8);
        ctx.beginPath();
        ctx.moveTo(padL, yOf(last.c));
        ctx.lineTo(padL + plotW, yOf(last.c));
        ctx.stroke();
        dash(false);
        ctx.fillStyle = lastTag.col;
        ctx.fillRect(padL + plotW + 2, lastTag.tagY, lastTag.tagW, lastTag.tagH);
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'left';
        ctx.font = fontB;
        ctx.fillText(px(last.c), padL + plotW + 7, lastTag.tagY + 11.5, lastTag.tagW - 10);
        if (lastTag.cd) {
          ctx.fillStyle = 'rgba(255,255,255,.85)';
          ctx.font = '600 9px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
          ctx.fillText(lastTag.cd, padL + plotW + 7, lastTag.tagY + 24, lastTag.tagW - 10);
        }
      }

      /* buy and sell signals: an EMA 9/21 cross on the closes, drawn on the candles —
         the two EMAs faint behind them so the cross can be seen, and a marker with
         a Buy or Sell pill on every cross */
      if (sigOn) {
        const sg = signalsOf(allPts);
        const sig = sg.sig;
        /* on a busy chart the markers would bury the candles: mark the newest 24 in view */
        const SIG_MAX = 24;
        const visSig = [];
        for (let j = 0; j < sig.length; j += 1) {
          const vi = sig[j].i - from;
          if (vi >= 0 && vi < n) visSig.push(sig[j]);
        }
        const marked = Math.min(visSig.length, SIG_MAX);
        clipPlot(priceTop, priceBottom, () => {
          const strokeEma = (series, col) => {
            if (!Array.isArray(series) || !series.length) return;
            ctx.setLineDash([]);
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            let started = false;
            for (let i = 0; i < n; i += 1) {
              const v = series[from + i];
              if (!Number.isFinite(v)) { started = false; continue; }
              const x = xOf(i), y = yOf(v);
              if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
            }
            ctx.stroke();
          };
          strokeEma(sg.fast, 'rgba(255,183,77,.8)');
          strokeEma(sg.slow, 'rgba(179,136,255,.8)');
          const tri = Math.max(5, Math.min(7.5, step * 1.05));
          const pills = step >= 7.5;
          for (let j = visSig.length - marked; j < visSig.length; j += 1) {
            const s = visSig[j];
            const vi = s.i - from;
            if (vi < 0 || vi >= n) continue;
            const p = pts[vi];
            const x = xOf(vi);
            const isBuy = s.kind === 'buy';
            const col = isBuy ? '#00e5a0' : '#ff4d6d';
            const y = isBuy ? clamp(yOf(p.l) + tri + 5, priceTop + tri + 2, priceBottom - 3)
              : clamp(yOf(p.h) - tri - 5, priceTop + 3, priceBottom - tri - 2);
            ctx.fillStyle = col;
            ctx.strokeStyle = 'rgba(8,12,18,.9)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            if (isBuy) {
              ctx.moveTo(x, y - tri);
              ctx.lineTo(x - tri * 0.9, y);
              ctx.lineTo(x + tri * 0.9, y);
            } else {
              ctx.moveTo(x, y + tri);
              ctx.lineTo(x - tri * 0.9, y);
              ctx.lineTo(x + tri * 0.9, y);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            if (pills) {
              const word = isBuy ? 'Buy' : 'Sell';
              ctx.font = fontB;
              const tw = ctx.measureText(word).width + 10;
              const th = 14;
              const bx = clamp(x - tw / 2, padL, Math.max(padL, padL + plotW - tw));
              const by = isBuy ? Math.min(priceBottom - th, y + 4) : Math.max(priceTop, y - th - 4);
              ctx.fillStyle = isBuy ? 'rgba(0,229,160,.2)' : 'rgba(255,77,109,.2)';
              ctx.beginPath();
              if (ctx.roundRect) ctx.roundRect(bx, by, tw, th, 3);
              else ctx.rect(bx, by, tw, th);
              ctx.fill();
              ctx.strokeStyle = col;
              ctx.lineWidth = 1;
              ctx.stroke();
              ctx.fillStyle = isBuy ? '#b6ffe4' : '#ffd0d9';
              ctx.textAlign = 'center';
              ctx.fillText(word, bx + tw / 2, by + 10.5);
            }
          }
        });
        if (SIG_LEGEND) {
          let buys = 0, sells = 0, lastSig = null;
          for (let j = 0; j < visSig.length; j += 1) {
            if (visSig[j].kind === 'buy') buys += 1; else sells += 1;
            lastSig = visSig[j];
          }
          const inView = buys + sells;
          const part = inView && lastSig
            ? buys + ' buy' + (buys === 1 ? '' : 's') + ', ' + sells + ' sell' + (sells === 1 ? '' : 's') + ' in view' +
              (marked < inView ? ' · newest ' + marked + ' marked' : '') +
              ' · last ' + (lastSig.kind === 'buy' ? 'Buy' : 'Sell') + ' · ' + tLab(lastSig.t, range) + ' UTC'
            : 'no cross in view';
          const txt = 'Signals · EMA 9/21 · ' + part + ' · not financial advice';
          if (SIG_LEGEND.textContent !== txt) SIG_LEGEND.textContent = txt;
          if (SIG_LEGEND.hidden) SIG_LEGEND.hidden = false;
        }
      } else if (SIG_LEGEND && !SIG_LEGEND.hidden) {
        SIG_LEGEND.hidden = true;
      }

      /* drawings on the chart, clipped to the price pane */
      clipPlot(priceTop, priceBottom, drawMarkup);

      /* measure box and label, clipped to the price pane */
      clipPlot(priceTop, priceBottom, drawMeasure);

      /* small legend for the Fibonacci extension on this chart */
      if (FEXT_LEGEND) {
        let fd = null;
        const feList = listFor().filter((v) => v.kind === 'fibext');
        if (selectedId) fd = feList.find((v) => v.id === selectedId) || null;
        if (!fd && feList.length) fd = feList[feList.length - 1];
        const fg = fd ? fextGeo(fd) : null;
        if (fg) {
          const isIndex = cur && String(cur.symbol || '') === 'DX-Y.NYB';
          const bits = fg.levels.map((lv) => lv.label + ' ' + (isIndex || !(geo.pip > 0)
            ? fmtPx(lv.price, dg)
            : signedNum((lv.price - fg.c.p) / geo.pip, 1) + ' pips'));
          const fl = 'Fib extension  ' + bits.join(' · ');
          if (FEXT_LEGEND.textContent !== fl) FEXT_LEGEND.textContent = fl;
          if (FEXT_LEGEND.hidden) FEXT_LEGEND.hidden = false;
        } else if (!FEXT_LEGEND.hidden) {
          FEXT_LEGEND.hidden = true;
        }
      }

      /* crosshair: dashed lines with price and time labels on the axes */
      const hv = hover == null ? -1 : hover - from;
      if (hv >= 0 && hv < n) {
        const p = pts[hv];
        const x = xOf(hv);
        const tagW = Math.max(44, padR - 6);
        const y = yOf(p.c);
        dash(true);
        ctx.strokeStyle = 'rgba(224,227,235,.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, priceTop);
        ctx.lineTo(x, chartBottom);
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
        const tLabel = tLab(p.t, range) + ' UTC';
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
      drawCmp();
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
    const markSnap = () => JSON.stringify(listFor());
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
        if (Array.isArray(back)) {
          /* restore this range's drawings only; other ranges are left as they are */
          const keep = listAll().filter((d) => (d.r || '1d') !== range);
          const next = keep.concat(back);
          if (next.length) MARK[keyOf()] = next;
          else delete MARK[keyOf()];
        }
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
      if (!n) return 0;
      if (n < 2) return geo.xOf(0);
      if (t < pts[0].t) {
        const span = Math.max(1, pts[1].t - pts[0].t);
        return geo.xOf(0) + (geo.xOf(1) - geo.xOf(0)) * ((t - pts[0].t) / span);
      }
      if (t > pts[n - 1].t) {
        const span = Math.max(1, pts[n - 1].t - pts[n - 2].t);
        return geo.xOf(n - 1) + (geo.xOf(n - 1) - geo.xOf(n - 2)) * ((t - pts[n - 1].t) / span);
      }
      if (t === pts[n - 1].t) return geo.xOf(n - 1);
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
    /* a channel: p0->p1 is the base trendline and p2 sets the vertical offset of
       the parallel rail that runs alongside it */
    const chanGeo = (d) => {
      const pts = Array.isArray(d.pts) ? d.pts : [];
      if (pts.length < 2) return null;
      const a = pts[0], b = pts[1], c = pts[2] || b;
      const dt = b.t - a.t;
      const slope = dt !== 0 ? (b.p - a.p) / dt : 0;
      const baseAt = (t) => a.p + slope * (t - a.t);
      return { a: a, b: b, c: c, offset: c.p - baseAt(c.t), baseAt: baseAt };
    };
    const chanLabel = (dp, pip, dg, isIndex) => {
      const v = Math.abs(dp);
      if (isIndex) return v.toFixed(2) + ' points';
      if (pip > 0) return (v / pip).toFixed(1) + ' pips';
      return fmtPx(v, dg);
    };
    /* a Fibonacci extension: A start, B end of the swing and C the retracement
       point; each level is C plus the level times the A->B swing */
    const fextGeo = (d) => {
      const pts = Array.isArray(d.pts) ? d.pts : [];
      if (pts.length < 3) return null;
      const a = pts[0], b = pts[1], c = pts[2];
      const swing = b.p - a.p;
      return {
        a: a, b: b, c: c, swing: swing,
        levels: FEXT_LEVELS.map((r) => ({ r: r, label: Number.isInteger(r) ? r.toFixed(1) : String(r), price: c.p + r * swing }))
      };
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
        } else if (d.kind === 'fibext') {
          const g = fextGeo(d);
          if (!g) continue;
          const xc = xOfT(g.c.t);
          if (x < Math.max(xc, padL) - 6 || x > padL + geo.plotW + 4) continue;
          let hit = false;
          for (let j = 0; j < g.levels.length; j += 1) {
            if (Math.abs(y - yOfP(g.levels[j].price)) <= 6) { hit = true; break; }
          }
          if (hit) return { id: d.id, handle: null };
        } else if (d.kind === 'channel') {
          const g = chanGeo(d);
          if (!g) continue;
          const xa = xOfT(g.a.t), xb = xOfT(g.b.t);
          const ya1 = yOfP(g.a.p), yb1 = yOfP(g.b.p);
          const ya2 = yOfP(g.a.p + g.offset), yb2 = yOfP(g.b.p + g.offset);
          if (distSeg(x, y, xa, ya1, xb, yb1) <= 8 || distSeg(x, y, xa, ya2, xb, yb2) <= 8) return { id: d.id, handle: null };
          const x1 = Math.min(xa, xb), x2 = Math.max(xa, xb);
          if (x >= x1 - 4 && x <= x2 + 4) {
            const t = tOfX(x);
            const yb = yOfP(g.baseAt(t)), yp = yOfP(g.baseAt(t) + g.offset);
            if (y >= Math.min(yb, yp) - 4 && y <= Math.max(yb, yp) + 4) return { id: d.id, handle: null };
          }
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
      const count = d.kind === 'pen' ? 0 : d.kind === 'level' ? 1 : (d.kind === 'channel' || d.kind === 'fibext') ? Math.min(3, pts.length) : Math.min(2, pts.length);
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
      const by = clamp(y, geo.priceTop, Math.max(geo.priceTop, geo.priceBottom - th));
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
          const mx = (xa + xb) / 2;
          if (span >= 8 && mx >= padL && mx <= padL + geo.plotW) tag(label, mx - 28, (ya + yb) / 2 - 20, col);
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
          if ((w >= 6 || h >= 6) && x + w >= padL && x <= padL + geo.plotW) tag(label, x + 4, top + 4, col);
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
            if (room) {
              const lx = x1 + w + 2;
              if (lx >= padL && lx <= padL + geo.plotW) tag(String(r) + ' · ' + fmtPx(price, dg), lx, y - 15, col);
            }
          });
        } else if (d.kind === 'fibext') {
          const g = fextGeo(d);
          if (!g) {
            if (pts.length === 2) {
              ctx.strokeStyle = hexA(col, 0.7);
              ctx.lineWidth = 1.2;
              ctx.setLineDash([4, 3]);
              ctx.beginPath();
              ctx.moveTo(xOfT(pts[0].t), yOfP(pts[0].p));
              ctx.lineTo(xOfT(pts[1].t), yOfP(pts[1].p));
              ctx.stroke();
              ctx.setLineDash([]);
            }
            return;
          }
          const xc = xOfT(g.c.t);
          const xr = padL + geo.plotW;
          if (xc > xr + 4) return;
          const isIndex = cur && String(cur.symbol || '') === 'DX-Y.NYB';
          ctx.strokeStyle = hexA(col, sel ? 0.95 : 0.75);
          ctx.lineWidth = sel ? 1.6 : 1.2;
          g.levels.forEach((lv) => {
            const y = yOfP(lv.price);
            const x0 = clamp(xc, padL, xr);
            ctx.beginPath();
            ctx.moveTo(x0, y);
            ctx.lineTo(xr, y);
            ctx.stroke();
            if (y < geo.priceTop - 4 || y > geo.priceBottom + 4) return;
            const txt = lv.label + ' · ' + fmtPx(lv.price, dg) + (isIndex || !(pip > 0) ? '' : ' · ' + Math.abs((lv.price - g.c.p) / pip).toFixed(1) + ' pips');
            tag(txt, x0 + 4, y - 15, col);
          });
        } else if (d.kind === 'channel') {
          const g = chanGeo(d);
          if (!g) return;
          const xa = xOfT(g.a.t), xb = xOfT(g.b.t);
          const x1 = Math.min(xa, xb), x2 = Math.max(xa, xb);
          if (x2 < padL - 4 || x1 > padL + geo.plotW + 4) return;
          const ya1 = yOfP(g.a.p), yb1 = yOfP(g.b.p);
          const ya2 = yOfP(g.a.p + g.offset), yb2 = yOfP(g.b.p + g.offset);
          ctx.fillStyle = hexA(col, 0.1);
          ctx.beginPath();
          ctx.moveTo(xa, ya1);
          ctx.lineTo(xb, yb1);
          ctx.lineTo(xb, yb2);
          ctx.lineTo(xa, ya2);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.lineWidth = sel ? 2 : 1.6;
          ctx.beginPath();
          ctx.moveTo(xa, ya1);
          ctx.lineTo(xb, yb1);
          ctx.moveTo(xa, ya2);
          ctx.lineTo(xb, yb2);
          ctx.stroke();
          const isIndex = cur && String(cur.symbol || '') === 'DX-Y.NYB';
          const mx = (xa + xb) / 2;
          const midP = (g.a.p + g.b.p) / 2;
          const my = Math.min(yOfP(midP), yOfP(midP + g.offset));
          if (pts.length >= 3 && mx >= padL && mx <= padL + geo.plotW) tag(chanLabel(g.offset, pip, dg, isIndex), mx - 28, my - 18, col);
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
          const count = d.kind === 'level' ? 1 : (d.kind === 'channel' || d.kind === 'fibext') ? Math.min(3, pts.length) : Math.min(2, pts.length);
          for (let i = 0; i < count; i += 1) dotAt(xOfT(pts[i].t), yOfP(pts[i].p), col);
        }
      });
      if (pending && pending.pts.length) {
        const p0 = pending.pts[0];
        dotAt(xOfT(p0.t), yOfP(p0.p), pending.color || '#c8ff2e');
      }
    };

    /* measure: a box between two snapped points, with the move, percentage and time */
    const spanTxt = (ms) => {
      const total = Math.max(0, Math.round(Math.abs(ms) / 60000));
      const d = Math.floor(total / 1440);
      const h = Math.floor((total % 1440) / 60);
      const m = total % 60;
      if (d > 0) return d + 'd' + (h ? ' ' + h + 'h' : '');
      if (h > 0) return h + 'h' + (m ? ' ' + m + 'm' : '');
      return m + 'm';
    };
    const measureAt = (x, y) => {
      const cx = clamp(x, padL + 1, Math.max(padL + 1, padL + geo.plotW - 1));
      const cy = clamp(y, geo.priceTop, geo.priceBottom);
      return snapAt(cx, cy);
    };
    const drawMeasure = () => {
      if (!measure || !geo.ok) return;
      const cur = geo.it;
      const dg = cur && cur.digits != null ? cur.digits : 4;
      const isIndex = cur && String(cur.symbol || '') === 'DX-Y.NYB';
      const pip = geo.pip;
      const xa = xOfT(measure.a.t), xb = xOfT(measure.b.t);
      const ya = yOfP(measure.a.p), yb = yOfP(measure.b.p);
      const diff = measure.b.p - measure.a.p;
      const col = diff > 0 ? '#26a69a' : diff < 0 ? '#ef5350' : '#787b86';
      const x = Math.min(xa, xb), w = Math.max(1, Math.abs(xb - xa));
      const top = Math.min(ya, yb), h = Math.max(1, Math.abs(yb - ya));
      ctx.fillStyle = hexA(col, 0.12);
      ctx.fillRect(x, top, w, h);
      ctx.strokeStyle = hexA(col, 0.8);
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x, top, w, h);
      dotAt(xa, ya, col);
      dotAt(xb, yb, col);
      const sign = diff >= 0 ? '+' : '−';
      const move = isIndex
        ? sign + Math.abs(diff).toFixed(2) + ' points'
        : sign + (pip > 0 ? (Math.abs(diff) / pip).toFixed(1) + ' pips' : fmtPx(Math.abs(diff), dg));
      const base = Math.abs(measure.a.p);
      const pctTxt = base > 0 ? sign + (Math.abs(diff) / base * 100).toFixed(2) + '%' : '—%';
      tag(move + ' · ' + pctTxt + ' · ' + spanTxt(measure.b.t - measure.a.t), x + 4, top - 18, col);
    };

    /* ---- trade setup: entry, stop-loss, targets, position size ---- */
    const pipStepOf = (it) => {
      const sym = it ? String(it.symbol || '') : '';
      if (sym === 'DX-Y.NYB') return 0.01;
      if (sym === 'XAUUSD=X') return 0.01;
      if (/JPY/i.test(sym)) return 0.01;
      return 0.0001;
    };
    const baseOf = (it) => {
      const sym = it ? String(it.symbol || '') : '';
      if (sym === 'XAUUSD=X') return 'oz';
      if (sym === 'DX-Y.NYB') return '';
      const m = /^([A-Z]{3})[A-Z]{3}=X$/.exec(sym);
      return m ? m[1] : '';
    };
    const quoteOf = (it) => {
      const sym = it ? String(it.symbol || '') : '';
      if (sym === 'DX-Y.NYB') return '';
      if (sym === 'XAUUSD=X') return 'USD';
      const m = /^[A-Z]{3}([A-Z]{3})=X$/.exec(sym);
      return m ? m[1] : 'USD';
    };
    const priceOf = (sym) => {
      const it = items.find((x) => x.symbol === sym);
      const v = it ? Number(it.price) : NaN;
      return Number.isFinite(v) && v > 0 ? v : NaN;
    };
    const toUsd = (ccy) => {
      if (ccy === 'USD') return 1;
      if (ccy === 'JPY') { const p = priceOf('USDJPY=X'); return p > 0 ? 1 / p : NaN; }
      if (ccy === 'GBP') return priceOf('GBPUSD=X');
      if (ccy === 'CHF') { const p = priceOf('USDCHF=X'); return p > 0 ? 1 / p : NaN; }
      if (ccy === 'CAD') { const p = priceOf('USDCAD=X'); return p > 0 ? 1 / p : NaN; }
      if (ccy === 'AUD') return priceOf('AUDUSD=X');
      if (ccy === 'NZD') return priceOf('NZDUSD=X');
      if (ccy === 'EUR') return priceOf('EURUSD=X');
      return NaN;
    };
    const usd = (v) => {
      if (!Number.isFinite(v)) return '—';
      try {
        return (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      } catch (e) { return (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2); }
    };
    const setupCalc = () => {
      const it = current();
      const sym = it ? String(it.symbol || '') : '';
      const index = sym === 'DX-Y.NYB';
      const pipStep = pipStepOf(it);
      const lot = sym === 'XAUUSD=X' ? 100 : 100000;
      const pvQuote = pipStep * lot;
      const conv = index ? NaN : toUsd(quoteOf(it));
      const pvUsd = Number.isFinite(conv) ? pvQuote * conv : NaN;
      const e = Number(setup.entry), s = Number(setup.stop), t1 = Number(setup.tp1), t2 = Number(setup.tp2);
      const hasE = Number.isFinite(e) && e > 0;
      const hasS = Number.isFinite(s) && s > 0;
      const has1 = Number.isFinite(t1) && t1 > 0;
      const has2 = Number.isFinite(t2) && t2 > 0;
      const dir = setup.side === 'short' ? -1 : 1;
      const riskPips = hasE && hasS ? (e - s) * dir / pipStep : NaN;
      const tp1Pips = hasE && has1 ? (t1 - e) * dir / pipStep : NaN;
      const tp2Pips = hasE && has2 ? (t2 - e) * dir / pipStep : NaN;
      const stopWrong = hasE && hasS && riskPips <= 0;
      const tp1Wrong = hasE && has1 && tp1Pips <= 0;
      const tp2Wrong = hasE && has2 && tp2Pips <= 0;
      const riskOk = hasE && hasS && riskPips > 0;
      const rr1 = riskOk && has1 && tp1Pips > 0 ? tp1Pips / riskPips : NaN;
      const rr2 = riskOk && has2 && tp2Pips > 0 ? tp2Pips / riskPips : NaN;
      const bal = Number(setup.balance), rp = Number(setup.riskPct);
      const hasBal = Number.isFinite(bal) && bal > 0;
      const pctOk = Number.isFinite(rp) && rp > 0 && rp <= 100;
      const riskMoney = hasBal && pctOk ? bal * rp / 100 : NaN;
      let lots = NaN;
      if (riskOk && riskMoney > 0 && Number.isFinite(pvUsd) && pvUsd > 0) lots = riskMoney / (riskPips * pvUsd);
      const profit1 = Number.isFinite(lots) && has1 && tp1Pips > 0 ? lots * tp1Pips * pvUsd : NaN;
      const profit2 = Number.isFinite(lots) && has2 && tp2Pips > 0 ? lots * tp2Pips * pvUsd : NaN;
      return { it, sym, index, pipStep, lot, pvQuote, pvUsd, e, s, t1, t2, hasE, hasS, has1, has2, riskPips, tp1Pips, tp2Pips, stopWrong, tp1Wrong, tp2Wrong, riskOk, rr1, rr2, bal, rp, hasBal, pctOk, riskMoney, lots, profit1, profit2 };
    };
    const syncSetupInputs = () => {
      const els = { entry: SET_ENTRY, stop: SET_STOP, tp1: SET_TP1, tp2: SET_TP2 };
      Object.keys(els).forEach((k) => {
        const el = els[k];
        if (!el || document.activeElement === el) return;
        const v = Number(setup[k]);
        el.value = Number.isFinite(v) && v > 0 ? String(Math.round(v * 1e6) / 1e6) : '';
      });
      if (SET_BAL && document.activeElement !== SET_BAL) SET_BAL.value = Number.isFinite(setup.balance) ? String(setup.balance) : '';
      if (SET_RISK && document.activeElement !== SET_RISK) SET_RISK.value = Number.isFinite(setup.riskPct) ? String(setup.riskPct) : '';
    };
    const renderSetup = () => {
      const c = setupCalc();
      const it = c.it;
      const dg = it && it.digits != null ? it.digits : 4;
      const unit = c.index ? 'points' : 'pips';
      const pips = (v) => (Number.isFinite(v) ? v.toFixed(1) + ' ' + unit : '—');
      if (SET_OUT) {
        SET_OUT.textContent = '';
        const add = (k, v) => {
          const r = document.createElement('div');
          r.className = 'fx-set-row';
          const a = document.createElement('span');
          a.textContent = k;
          const b = document.createElement('strong');
          b.textContent = v;
          r.appendChild(a);
          r.appendChild(b);
          SET_OUT.appendChild(r);
        };
        add('Risk (entry to stop)', pips(c.riskPips));
        add('Reward to target 1', pips(c.tp1Pips));
        add('R:R to target 1', Number.isFinite(c.rr1) ? '1 : ' + c.rr1.toFixed(2) : '—');
        if (c.has2) {
          add('Reward to target 2', pips(c.tp2Pips));
          add('R:R to target 2', Number.isFinite(c.rr2) ? '1 : ' + c.rr2.toFixed(2) : '—');
        }
        if (c.index) {
          add('Pip value', '—');
        } else {
          const pv = Number.isFinite(c.pvUsd) ? usd(c.pvUsd) + ' per standard lot'
            : Number.isFinite(c.pvQuote) ? fmtPx(c.pvQuote, dg) + ' ' + quoteOf(it) + ' per standard lot' : '—';
          add('Pip value', pv);
        }
        if (Number.isFinite(c.lots)) {
          const base = baseOf(it);
          const units = base ? ' · ' + Math.round(c.lots * c.lot).toLocaleString('en-US') + ' ' + base : '';
          add('Position size', c.lots.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' lots' + units);
        } else {
          add('Position size', '—');
        }
        const rpStr = Number.isFinite(c.rp) ? String(Math.round(c.rp * 100) / 100) : '?';
        add('Money at risk', Number.isFinite(c.riskMoney) && Number.isFinite(c.lots) ? usd(c.riskMoney) + ' (' + rpStr + '% of ' + usd(c.bal) + ')' : '—');
        add('Profit at target 1', usd(c.profit1));
        if (c.has2) add('Profit at target 2', usd(c.profit2));
      }
      if (SET_LINE) {
        if (c.stopWrong) {
          SET_LINE.textContent = 'Stop-loss on the wrong side of entry';
          SET_LINE.style.color = '#ff7a1a';
          SET_LINE.hidden = false;
        } else if (!c.hasE || !c.hasS) {
          SET_LINE.hidden = true;
        } else {
          const bits = [];
          if (Number.isFinite(c.rr1)) bits.push(c.has2 && Number.isFinite(c.rr2) ? 'R:R 1 : ' + c.rr1.toFixed(2) + ' / ' + c.rr2.toFixed(2) : 'R:R 1 : ' + c.rr1.toFixed(2));
          if (Number.isFinite(c.lots)) bits.push(c.lots.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' lots');
          if (Number.isFinite(c.riskMoney) && Number.isFinite(c.lots)) bits.push('risk ' + usd(c.riskMoney));
          if (bits.length) {
            SET_LINE.textContent = bits.join(' · ');
            SET_LINE.style.color = Number.isFinite(c.rr1) && c.rr1 < 1 ? '#ff7a1a' : '#d1d4dc';
            SET_LINE.hidden = false;
          } else {
            SET_LINE.hidden = true;
          }
        }
      }
      if (SET_WARN) {
        const w = [];
        if (c.stopWrong) w.push('Stop-loss is on the wrong side of entry for a ' + setup.side + ' — it must be ' + (setup.side === 'short' ? 'above' : 'below') + ' entry.');
        if (c.tp1Wrong) w.push('Target 1 is not on the profit side of entry for a ' + setup.side + ' — it must be ' + (setup.side === 'short' ? 'below' : 'above') + ' entry.');
        if (c.tp2Wrong) w.push('Target 2 is not on the profit side of entry for a ' + setup.side + ' — it must be ' + (setup.side === 'short' ? 'below' : 'above') + ' entry.');
        if (Number.isFinite(c.rr1) && c.rr1 < 1) w.push('Risk/reward to target 1 is 1 : ' + c.rr1.toFixed(2) + ' — under 1: the reward is smaller than the risk.');
        if (Number.isFinite(c.rr2) && c.rr2 < 1) w.push('Risk/reward to target 2 is 1 : ' + c.rr2.toFixed(2) + ' — under 1: the reward is smaller than the risk.');
        if (!c.hasE || !c.hasS) w.push('Enter an entry and a stop-loss, or drag them on the chart with the Setup tool, to size the trade.');
        if (c.hasBal && !c.pctOk) w.push('Risk per trade must be more than 0% and at most 100% of the account balance.');
        if (!c.hasBal) w.push('Enter an account balance to size the position.');
        if (c.hasE && c.hasS && !c.index && !Number.isFinite(c.pvUsd)) w.push('The quote currency could not be converted to USD from the rates on this board right now, so pip value and position size are not shown.');
        if (c.index) w.push('DXY is an index, so pip value, position size and money at risk are not shown; distances are in index points.');
        SET_WARN.textContent = w.join(' ');
      }
    };
    const updateSetup = () => { renderSetup(); renderCheck(); draw(); };
    const resetSetup = () => {
      setup.entry = NaN;
      setup.stop = NaN;
      setup.tp1 = NaN;
      setup.tp2 = NaN;
      setupGrab = null;
      syncSetupInputs();
    };
    const setupLineAt = (x, y) => {
      if (!geo.ok) return null;
      if (x < padL - 4 || x > padL + geo.plotW + 4) return null;
      let best = null, dist = 11;
      const rows = [['entry', setup.entry], ['stop', setup.stop], ['tp1', setup.tp1], ['tp2', setup.tp2]];
      rows.forEach((row) => {
        const v = Number(row[1]);
        if (!(v > 0)) return;
        const yy = clamp(yOfP(v), geo.priceTop, geo.priceBottom);
        const d = Math.abs(y - yy);
        if (d < dist) { dist = d; best = row[0]; }
      });
      return best;
    };
    const drawSetup = () => {
      if (!geo.ok) return;
      const it = geo.it;
      const dg = it && it.digits != null ? it.digits : 4;
      const e = Number(setup.entry), s = Number(setup.stop), t1 = Number(setup.tp1), t2 = Number(setup.tp2);
      const yE = Number.isFinite(e) && e > 0 ? clamp(yOfP(e), geo.priceTop, geo.priceBottom) : NaN;
      const yS = Number.isFinite(s) && s > 0 ? clamp(yOfP(s), geo.priceTop, geo.priceBottom) : NaN;
      const y1 = Number.isFinite(t1) && t1 > 0 ? clamp(yOfP(t1), geo.priceTop, geo.priceBottom) : NaN;
      const y2 = Number.isFinite(t2) && t2 > 0 ? clamp(yOfP(t2), geo.priceTop, geo.priceBottom) : NaN;
      if (!Number.isFinite(yE) && !Number.isFinite(yS) && !Number.isFinite(y1) && !Number.isFinite(y2)) return;
      const x0 = padL, x1 = padL + geo.plotW;
      const box = (ya, yb, col) => {
        if (!Number.isFinite(ya) || !Number.isFinite(yb)) return;
        ctx.fillStyle = col;
        ctx.fillRect(x0, Math.min(ya, yb), x1 - x0, Math.max(1, Math.abs(yb - ya)));
      };
      if (Number.isFinite(yE)) {
        if (Number.isFinite(y1)) box(yE, y1, 'rgba(38,166,154,.16)');
        if (Number.isFinite(y2)) {
          if (Number.isFinite(y1)) box(y1, y2, 'rgba(38,166,154,.09)');
          else box(yE, y2, 'rgba(38,166,154,.16)');
        }
        if (Number.isFinite(yS)) box(yE, yS, 'rgba(239,83,80,.16)');
      }
      const lines = [];
      if (Number.isFinite(yE)) lines.push({ y: yE, col: '#4c8dff', label: 'Entry · ' + fmtPx(e, dg), main: true });
      if (Number.isFinite(y1)) lines.push({ y: y1, col: '#26a69a', label: 'Target 1 · ' + fmtPx(t1, dg) });
      if (Number.isFinite(y2)) lines.push({ y: y2, col: '#26a69a', label: 'Target 2 · ' + fmtPx(t2, dg) });
      if (Number.isFinite(yS)) lines.push({ y: yS, col: '#ef5350', label: 'Stop · ' + fmtPx(s, dg) });
      lines.forEach((ln) => {
        ctx.strokeStyle = ln.col;
        ctx.lineWidth = ln.main ? 1.6 : 1.4;
        ctx.beginPath();
        ctx.moveTo(x0, ln.y);
        ctx.lineTo(x1, ln.y);
        ctx.stroke();
        tag(ln.label, x1 - 118, ln.y - 16, ln.col);
        if (tool === 'setup') dotAt((x0 + x1) / 2, ln.y, ln.col);
      });
    };
    const wireSetup = () => {
      const read = (el) => {
        if (!el) return NaN;
        const v = parseFloat(el.value);
        return Number.isFinite(v) && v > 0 ? v : NaN;
      };
      const priceEls = [['entry', SET_ENTRY], ['stop', SET_STOP], ['tp1', SET_TP1], ['tp2', SET_TP2]];
      priceEls.forEach((row) => {
        if (!row[1]) return;
        row[1].addEventListener('input', () => {
          setup[row[0]] = read(row[1]);
          updateSetup();
        });
      });
      if (SET_BAL) SET_BAL.addEventListener('input', () => {
        const v = parseFloat(SET_BAL.value);
        setup.balance = Number.isFinite(v) && v >= 0 ? v : NaN;
        updateSetup();
      });
      if (SET_RISK) SET_RISK.addEventListener('input', () => {
        const v = parseFloat(SET_RISK.value);
        setup.riskPct = Number.isFinite(v) && v >= 0 ? v : NaN;
        updateSetup();
      });
      SET_SIDE.forEach((b) => b.addEventListener('click', () => {
        const side = b.dataset.fxSide === 'short' ? 'short' : 'long';
        if (setup.side === side) return;
        setup.side = side;
        SET_SIDE.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxSide === setup.side)));
        updateSetup();
        track('forex');
      }));
      if (SET_LAST) SET_LAST.addEventListener('click', () => {
        const it = current();
        const p = it ? Number(it.price) : NaN;
        if (!(p > 0)) return;
        setup.entry = p;
        syncSetupInputs();
        updateSetup();
        track('forex');
      });
      if (SET_CLEAR) SET_CLEAR.addEventListener('click', () => {
        resetSetup();
        updateSetup();
        track('forex');
      });
    };

    /* ---- market sessions: open now, overlap, next open or close ---- */
    const SESS_NODES = {};
    let SESS_STATES = {};
    const hmOf = (ms) => {
      const d = new Date(ms);
      const h = d.getHours(), m = d.getMinutes();
      return (h < 10 ? '0' + h : h) + ':' + (m < 10 ? '0' + m : m);
    };
    const durTxt = (ms) => {
      const total = Math.max(0, Math.floor(ms / 1000));
      const d = Math.floor(total / 86400);
      const h = Math.floor((total % 86400) / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      const p = (v) => (v < 10 ? '0' + v : String(v));
      if (d > 0) return d + 'd ' + p(h) + 'h ' + p(m) + 'm';
      if (h > 0) return h + 'h ' + p(m) + 'm ' + p(s) + 's';
      if (m > 0) return m + 'm ' + p(s) + 's';
      return s + 's';
    };
    const setTxt = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    const buildSessions = () => {
      if (!SESS_LIST) return;
      SESS_LIST.textContent = '';
      SESSIONS.forEach((s) => {
        const row = document.createElement('div');
        row.className = 'fx-sess-row';
        const nm = document.createElement('span');
        nm.className = 'fx-sess-nm';
        nm.textContent = s.name;
        const tag = document.createElement('span');
        tag.className = 'fx-sess-tag';
        tag.textContent = 'Closed';
        const sub = document.createElement('span');
        sub.className = 'fx-sess-sub';
        const a = document.createElement('span');
        const b = document.createElement('span');
        const c = document.createElement('span');
        sub.appendChild(a);
        sub.appendChild(b);
        sub.appendChild(c);
        row.appendChild(nm);
        row.appendChild(tag);
        row.appendChild(sub);
        SESS_LIST.appendChild(row);
        SESS_NODES[s.key] = { row: row, tag: tag, hours: a, here: b, left: c };
      });
    };
    const pad2 = (v) => (v < 10 ? '0' + v : String(v));
    const tickSessions = () => {
      const now = Date.now();
      if (SESS_UTC) {
        let u = '— UTC';
        try { u = new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' }) + ' UTC'; } catch (e) { /* ignore */ }
        setTxt(SESS_UTC, u);
      }
      const ny = localParts('America/New_York', now);
      const weekOpen = (ny.wd === 0 && ny.mins >= 17 * 60) || (ny.wd >= 1 && ny.wd <= 4) || (ny.wd === 5 && ny.mins < 17 * 60);
      const wOpen = nyWeekOpen(now);
      const states = {};
      SESSIONS.forEach((s) => {
        const lp = localParts(s.tz, now);
        const weekday = lp.wd >= 1 && lp.wd <= 5;
        const openNow = weekOpen && weekday && lp.mins >= s.open && lp.mins < s.close;
        let nextT = 0, what = '';
        if (openNow) {
          const t = utcAtLocal(s.tz, lp.y, lp.mo, lp.day, Math.floor(s.close / 60), s.close % 60);
          if (t > now) { nextT = t; what = 'close'; }
        }
        if (!nextT) {
          for (let add = 0; add < 8; add += 1) {
            const d = new Date(Date.UTC(lp.y, lp.mo, lp.day + add));
            const wd = d.getUTCDay();
            if (wd < 1 || wd > 5) continue;
            let t = utcAtLocal(s.tz, d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Math.floor(s.open / 60), s.open % 60);
            if (t <= now) continue;
            if (t < wOpen) t = wOpen;
            nextT = t;
            what = 'open';
            break;
          }
          if (!nextT) { nextT = wOpen; what = 'open'; }
        }
        states[s.key] = { s: s, lp: lp, open: openNow, nextT: nextT, what: what };
        const node = SESS_NODES[s.key];
        if (node) {
          node.row.classList.toggle('is-open', openNow);
          setTxt(node.tag, openNow ? 'Open' : 'Closed');
          const startT = utcAtLocal(s.tz, lp.y, lp.mo, lp.day, Math.floor(s.open / 60), s.open % 60);
          const endT = utcAtLocal(s.tz, lp.y, lp.mo, lp.day, Math.floor(s.close / 60), s.close % 60);
          setTxt(node.hours, 'Your ' + hmOf(startT) + '–' + hmOf(endT));
          setTxt(node.here, s.name + ' ' + pad2(lp.hh) + ':' + pad2(lp.mm));
          setTxt(node.left, (openNow ? 'closes in ' : 'opens in ') + durTxt(nextT - now));
        }
      });
      SESS_STATES = states;
      if (SESS_NEXT) {
        let best = null;
        Object.keys(states).forEach((k) => {
          if (!best || states[k].nextT < best.nextT) best = states[k];
        });
        if (best) setTxt(SESS_NEXT, 'Next: ' + best.s.name + ' ' + (best.what === 'open' ? 'opens' : 'closes') + ' in ' + durTxt(best.nextT - now));
      }
      if (SESS_OV) {
        if (!SESS_NODES._ov) {
          SESS_OV.textContent = '';
          const lead = document.createElement('span');
          lead.textContent = 'London–New York overlap: ';
          const strong = document.createElement('strong');
          SESS_OV.appendChild(lead);
          SESS_OV.appendChild(strong);
          SESS_NODES._ov = strong;
        }
        const strong = SESS_NODES._ov;
        const ovOn = !!(states.london && states.newyork && states.london.open && states.newyork.open);
        if (ovOn) {
          const endT = utcAtLocal('Europe/London', states.london.lp.y, states.london.lp.mo, states.london.lp.day, 17, 0);
          setTxt(strong, 'open now, until ' + hmOf(endT) + ' your time');
          SESS_OV.classList.add('is-on');
        } else {
          let y = ny.y, mo = ny.mo, day = ny.day, found = false;
          for (let add = 0; add < 9; add += 1) {
            const d = new Date(Date.UTC(ny.y, ny.mo, ny.day + add));
            const wd = d.getUTCDay();
            if (wd < 1 || wd > 5) continue;
            const yy = d.getUTCFullYear(), mm = d.getUTCMonth(), dd = d.getUTCDate();
            const ovEnd = utcAtLocal('Europe/London', yy, mm, dd, 17, 0);
            if (ovEnd <= now) continue;
            y = yy; mo = mm; day = dd; found = true;
            break;
          }
          if (!found) {
            for (let add = 0; add < 8; add += 1) {
              const d = new Date(Date.UTC(ny.y, ny.mo, ny.day + add));
              const wd = d.getUTCDay();
              if (wd < 1 || wd > 5) continue;
              y = d.getUTCFullYear(); mo = d.getUTCMonth(); day = d.getUTCDate();
              break;
            }
          }
          const ovStart = utcAtLocal('America/New_York', y, mo, day, 8, 0);
          const ovEnd = utcAtLocal('Europe/London', y, mo, day, 17, 0);
          setTxt(strong, hmOf(ovStart) + '–' + hmOf(ovEnd) + ' your time');
          SESS_OV.classList.remove('is-on');
        }
      }
    };

    /* ---- session alerts: chosen per session in the Market sessions card, this device only ---- */
    const SESS_AL_KEY = 'tm_fx_sess_alerts_v1';
    let sessAlerts = {};
    let sessPrev = null;
    let sessNote = '';
    const loadSessAlerts = () => {
      sessAlerts = {};
      try {
        const raw = JSON.parse(window.localStorage.getItem(SESS_AL_KEY) || '{}');
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          SESSIONS.forEach((s) => {
            const v = raw[s.key];
            if (v && typeof v === 'object') {
              const on = !!v.open, cl = !!v.close;
              if (on || cl) sessAlerts[s.key] = { open: on, close: cl };
            }
          });
        }
      } catch (e) { sessAlerts = {}; }
    };
    const saveSessAlerts = () => {
      try { window.localStorage.setItem(SESS_AL_KEY, JSON.stringify(sessAlerts)); } catch (e) { /* storage off */ }
    };
    const sessAlertOn = (key, when) => !!(sessAlerts[key] && sessAlerts[key][when]);
    const setSessMsg = (t, bad) => {
      if (!SESS_AL_MSG) return;
      setTxt(SESS_AL_MSG, t);
      SESS_AL_MSG.classList.toggle('is-bad', !!bad);
    };
    const syncSessAlerts = () => {
      $$('button[data-fx-sess-al]').forEach((b) => {
        const key = b.dataset.fxSessAl, when = b.dataset.fxSessWhen === 'close' ? 'close' : 'open';
        b.setAttribute('aria-pressed', String(sessAlertOn(key, when)));
      });
      const perm = notifPerm();
      if (SESS_AL_NSTATE) {
        setTxt(SESS_AL_NSTATE, perm === 'granted' ? 'Browser notifications on'
          : perm === 'denied' ? 'Browser notifications blocked in browser settings'
            : perm === 'unsupported' ? 'Browser notifications not offered by this browser'
              : 'Browser notifications off');
      }
      if (SESS_AL_NOTIFY) {
        SESS_AL_NOTIFY.disabled = perm === 'unsupported' || perm === 'granted';
        setTxt(SESS_AL_NOTIFY, perm === 'granted' ? 'Notifications on' : 'Enable browser notifications');
      }
      if (SESS_AL_NOTE) setTxt(SESS_AL_NOTE, sessNote);
    };
    const buildSessAlerts = () => {
      if (!SESS_AL_LIST) return;
      SESS_AL_LIST.textContent = '';
      SESSIONS.forEach((s) => {
        const row = document.createElement('div');
        row.className = 'fx-sess-al-row';
        const nm = document.createElement('span');
        nm.className = 'fx-sess-al-nm';
        nm.textContent = s.name;
        const bOpen = document.createElement('button');
        bOpen.type = 'button';
        bOpen.className = 'sky-btn';
        bOpen.dataset.fxSessAl = s.key;
        bOpen.dataset.fxSessWhen = 'open';
        bOpen.textContent = 'On open';
        bOpen.setAttribute('aria-label', 'Alert when ' + s.name + ' opens');
        const bClose = document.createElement('button');
        bClose.type = 'button';
        bClose.className = 'sky-btn sky-btn--ghost';
        bClose.dataset.fxSessAl = s.key;
        bClose.dataset.fxSessWhen = 'close';
        bClose.textContent = 'On close';
        bClose.setAttribute('aria-label', 'Alert when ' + s.name + ' closes');
        row.appendChild(nm);
        row.appendChild(bOpen);
        row.appendChild(bClose);
        SESS_AL_LIST.appendChild(row);
      });
      syncSessAlerts();
    };
    /* the session clock's own open test: weekdays in each centre's local time,
       inside its standard hours, and only while the New York FX week is open */
    const sessOpenNow = (s, now) => {
      const ny = localParts('America/New_York', now);
      const weekOpen = (ny.wd === 0 && ny.mins >= 17 * 60) || (ny.wd >= 1 && ny.wd <= 4) || (ny.wd === 5 && ny.mins < 17 * 60);
      const lp = localParts(s.tz, now);
      const weekday = lp.wd >= 1 && lp.wd <= 5;
      return weekOpen && weekday && lp.mins >= s.open && lp.mins < s.close;
    };
    const checkSessAlerts = () => {
      const now = Date.now();
      const next = {};
      let firedNote = '';
      SESSIONS.forEach((s) => {
        next[s.key] = sessOpenNow(s, now);
        if (!sessPrev || sessPrev[s.key] === next[s.key]) return;
        const kind = next[s.key] ? 'open' : 'close';
        if (!sessAlertOn(s.key, kind)) return;
        const at = hmOf(now);
        firedNote = s.name + ' ' + (kind === 'open' ? 'opened' : 'closed') + ' at ' + at + ' your time.';
        if (notifPerm() === 'granted') {
          try {
            new Notification(s.name + ' session ' + (kind === 'open' ? 'opened' : 'closed'), {
              body: 'Standard ' + s.name + ' hours ' + (kind === 'open' ? 'started' : 'ended') + ' at ' + at + ' your time.',
              tag: 'fx-session-' + s.key + '-' + kind
            });
          } catch (e) { /* notification failed */ }
        }
      });
      sessPrev = next;
      if (firedNote) {
        sessNote = firedNote;
        if (SESS_AL_NOTE) setTxt(SESS_AL_NOTE, sessNote);
      }
    };
    const wireSessAlerts = () => {
      loadSessAlerts();
      buildSessAlerts();
      if (SESS_AL_LIST) {
        SESS_AL_LIST.addEventListener('click', (e) => {
          const b = e.target && e.target.closest ? e.target.closest('button[data-fx-sess-al]') : null;
          if (!b) return;
          const key = b.dataset.fxSessAl;
          const when = b.dataset.fxSessWhen === 'close' ? 'close' : 'open';
          const s = SESSIONS.find((x) => x.key === key);
          if (!s) return;
          const cur = sessAlerts[key] ? { open: !!sessAlerts[key].open, close: !!sessAlerts[key].close } : { open: false, close: false };
          cur[when] = !cur[when];
          if (cur.open || cur.close) sessAlerts[key] = cur;
          else delete sessAlerts[key];
          saveSessAlerts();
          if (cur[when]) {
            setSessMsg('Alert set: ' + s.name + ' ' + (when === 'open' ? 'opens' : 'closes') + ' — it shows on this page and, if browser notifications are on, posts a notification while the page is open.', false);
          } else {
            setSessMsg('Alert removed.', false);
          }
          syncSessAlerts();
          track('forex');
        });
      }
      if (SESS_AL_NOTIFY) {
        SESS_AL_NOTIFY.addEventListener('click', () => {
          if (!('Notification' in window)) {
            setSessMsg('This browser does not offer notifications.', true);
            syncSessAlerts();
            return;
          }
          if (Notification.permission === 'granted') {
            setSessMsg('Browser notifications are already on.', false);
            syncSessAlerts();
            return;
          }
          if (Notification.permission === 'denied') {
            setSessMsg('Notifications are blocked — allow them for this site in your browser’s website settings.', true);
            syncSessAlerts();
            return;
          }
          const done = (res) => {
            setSessMsg(res === 'granted' ? 'Browser notifications are on — a session alert that fires while this page is open will post one.'
              : res === 'denied' ? 'Notifications are blocked — allow them for this site in your browser’s website settings.'
                : 'Browser notifications are still off.', res !== 'granted');
            syncSessAlerts();
            renderAlerts();
          };
          let called = false;
          const once = (res) => { if (called) return; called = true; done(res || 'default'); };
          try {
            const p = Notification.requestPermission(once);
            if (p && typeof p.then === 'function') p.then(once, () => once('default'));
          } catch (e) {
            setSessMsg('Could not ask for notifications in this browser.', true);
          }
          track('forex');
        });
      }
      checkSessAlerts();
    };

    /* ---- trade journal: saved setups, results and totals, this device only ---- */
    const JOURNAL_KEY = 'tm_fx_journal_v1';
    let journal = [];
    const openHits = {};
    const signedNum = (v, d) => (!Number.isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d));
    /* live result for a still-open trade, against the rate on the board */
    const liveMetrics = (e) => {
      if (!e || e.status !== 'open') return null;
      const cur = alertPrice(e.sym);
      if (!Number.isFinite(cur)) return null;
      const step = pipStepOf({ symbol: e.sym });
      const unit = e.sym === 'DX-Y.NYB' ? 'points' : 'pips';
      const sign = e.dir === 'short' ? -1 : 1;
      const pips = sign * (cur - e.entry) / step;
      const den = e.entry - e.stop;
      const rNow = den !== 0 ? (cur - e.entry) / den : NaN;
      const toStop = sign * (cur - e.stop) / step;
      const toTp = e.tp1 != null ? sign * (e.tp1 - cur) / step : NaN;
      const hitStop = sign === 1 ? cur <= e.stop : cur >= e.stop;
      const hitTp = e.tp1 != null ? (sign === 1 ? cur >= e.tp1 : cur <= e.tp1) : false;
      return { cur: cur, unit: unit, pips: pips, rNow: rNow, toStop: toStop, toTp: toTp, hitStop: hitStop, hitTp: hitTp };
    };
    const setJMsg = (t, bad) => {
      if (!J_MSG) return;
      J_MSG.textContent = t || '';
      J_MSG.classList.toggle('is-bad', !!bad);
    };
    const prettyPair = (sym) => {
      const s = String(sym || '').trim().toUpperCase();
      if (s === 'DX-Y.NYB' || s === 'DXY') return 'DXY';
      const c = s.replace(/=X$/, '');
      if (/^[A-Z]{6}$/.test(c)) return c.slice(0, 3) + '/' + c.slice(3);
      return c || s;
    };
    const pairCode = (raw) => {
      const s = String(raw || '').trim().toUpperCase();
      if (!s) return '';
      if (s === 'DXY' || s === 'DX-Y.NYB') return 'DX-Y.NYB';
      if (s === 'GOLD' || s === 'XAUUSD' || s === 'XAU/USD') return 'XAUUSD=X';
      if (/^[A-Z]{6}=X$/.test(s)) return s;
      if (/^[A-Z]{3}\/[A-Z]{3}$/.test(s)) return s.replace('/', '') + '=X';
      if (/^[A-Z]{6}$/.test(s)) return s + '=X';
      return '';
    };
    const jNum = (v) => {
      if (v == null || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const jHash = (s) => {
      let h = 5381;
      for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
      return h.toString(36);
    };
    const jStatus = (raw) => {
      const s = String(raw || '').trim().toLowerCase();
      if (s === 'win' || s === 'won') return 'win';
      if (s === 'loss' || s === 'lose' || s === 'lost') return 'loss';
      if (s === 'be' || s === 'breakeven' || s === 'break-even' || s === 'break even') return 'be';
      return 'open';
    };
    const cleanEntry = (e) => {
      if (!e || typeof e !== 'object') return null;
      const rawSym = e.sym || e.symbol || e.pair || '';
      const sym = pairCode(rawSym) || String(rawSym || '').trim().toUpperCase();
      if (!sym) return null;
      const entry = jNum(e.entry), stop = jNum(e.stop);
      if (entry == null || stop == null) return null;
      const dir = String(e.dir || e.direction || '').toLowerCase() === 'short' ? 'short' : 'long';
      const status = jStatus(e.status);
      const rr = jNum(e.rr);
      let r = jNum(e.r);
      const at = Number(e.at);
      const digits = Number.isFinite(Number(e.digits)) ? Number(e.digits) : (/XAU|DX-Y/.test(sym) ? 2 : (/JPY/.test(sym) ? 3 : 4));
      if (status !== 'open' && r == null) {
        if (status === 'loss') r = -1;
        else if (status === 'be') r = 0;
        else if (status === 'win' && rr != null) r = rr;
      }
      const balRaw = jNum(e.bal != null ? e.bal : e.balance);
      const rpRaw = jNum(e.riskPct != null ? e.riskPct : e.risk_pct);
      return {
        id: String(e.id || '') || ('j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
        sym: sym,
        pair: prettyPair(sym),
        dir: dir,
        entry: entry,
        stop: stop,
        tp1: jNum(e.tp1),
        tp2: jNum(e.tp2),
        rr: rr,
        rr2: jNum(e.rr2),
        digits: digits,
        bal: balRaw != null && balRaw > 0 ? balRaw : null,
        riskPct: rpRaw != null && rpRaw > 0 && rpRaw <= 100 ? rpRaw : null,
        session: String(e.session || '').slice(0, 80),
        note: String(e.note || '').slice(0, 240),
        at: Number.isFinite(at) && at > 0 ? at : Date.now(),
        status: status,
        r: status === 'open' ? null : r
      };
    };
    const loadJournal = () => {
      journal = [];
      try {
        const raw = JSON.parse(window.localStorage.getItem(JOURNAL_KEY) || '[]');
        if (Array.isArray(raw)) {
          raw.forEach((e) => { const c = cleanEntry(e); if (c) journal.push(c); });
        }
      } catch (e) { journal = []; }
    };
    const saveJournal = () => {
      try { window.localStorage.setItem(JOURNAL_KEY, JSON.stringify(journal)); } catch (e) { /* storage off */ }
    };
    const jR = (v) => (v == null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + 'R');
    /* money risked on a trade from the balance and risk % saved with it; NaN when it has none */
    const riskOf = (e) => {
      const bal = Number(e && e.bal), rp = Number(e && e.riskPct);
      if (!(Number.isFinite(bal) && bal > 0) || !(Number.isFinite(rp) && rp > 0 && rp <= 100)) return NaN;
      return bal * rp / 100;
    };
    const mUsd = (v) => {
      if (!Number.isFinite(v)) return '—';
      return (v < 0 ? '−' : v > 0 ? '+' : '') + usd(Math.abs(v));
    };
    const jDate = (ms) => {
      try { return new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
      catch (e) { return new Date(ms).toISOString().slice(0, 16).replace('T', ' '); }
    };
    /* monthly calendar: closed trades shaded by the day's total R, this device only */
    let calBack = 0;
    let calSel = '';
    const calKey = (ms) => {
      const d = new Date(ms);
      const mm = d.getMonth() + 1;
      const dd = d.getDate();
      return d.getFullYear() + '-' + (mm < 10 ? '0' + mm : mm) + '-' + (dd < 10 ? '0' + dd : dd);
    };
    /* day notes on the month calendar: short notes per day, this device only */
    const NOTE_KEY = 'tm_fx_jnotes_v1';
    let jNotes = {};
    const loadNotes = () => {
      jNotes = {};
      try {
        const raw = JSON.parse(window.localStorage.getItem(NOTE_KEY) || '{}');
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          Object.keys(raw).forEach((k) => {
            const t = String(raw[k] == null ? '' : raw[k]).trim().slice(0, 160);
            if (/^\d{4}-\d{2}-\d{2}$/.test(k) && t) jNotes[k] = t;
          });
        }
      } catch (e) { jNotes = {}; }
    };
    const saveNotes = () => {
      try {
        if (Object.keys(jNotes).length) window.localStorage.setItem(NOTE_KEY, JSON.stringify(jNotes));
        else window.localStorage.removeItem(NOTE_KEY);
      } catch (e) { /* storage off */ }
    };
    const renderCalendar = () => {
      if (!J_CAL_GRID) return;
      const now = new Date();
      const view = new Date(now.getFullYear(), now.getMonth() - calBack, 1);
      const y = view.getFullYear(), mo = view.getMonth();
      let mname = '';
      try { mname = view.toLocaleDateString('en-GB', { month: 'long' }); } catch (e) { mname = String(mo + 1); }
      if (J_CAL_TITLE) setTxt(J_CAL_TITLE, mname + ' ' + y);
      if (J_CAL_NEXT) J_CAL_NEXT.disabled = calBack <= 0;
      const closed = journal.filter((e) => e.r != null && Number.isFinite(e.r));
      const byDay = {};
      closed.forEach((e) => {
        const k = calKey(e.at);
        if (!byDay[k]) byDay[k] = { r: 0, list: [] };
        byDay[k].r += e.r;
        byDay[k].list.push(e);
      });
      Object.keys(byDay).forEach((k) => byDay[k].list.sort((a, b) => a.at - b.at));
      J_CAL_GRID.textContent = '';
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((w) => {
        const h = document.createElement('span');
        h.className = 'fx-j-cal-wd';
        h.textContent = w;
        J_CAL_GRID.appendChild(h);
      });
      const pad = (new Date(y, mo, 1).getDay() + 6) % 7;
      for (let i = 0; i < pad; i += 1) {
        const blank = document.createElement('span');
        blank.className = 'fx-j-cal-blank';
        blank.setAttribute('aria-hidden', 'true');
        J_CAL_GRID.appendChild(blank);
      }
      const days = new Date(y, mo + 1, 0).getDate();
      for (let day = 1; day <= days; day += 1) {
        const k = y + '-' + (mo + 1 < 10 ? '0' + (mo + 1) : String(mo + 1)) + '-' + (day < 10 ? '0' + day : String(day));
        const g = byDay[k];
        const nk = jNotes[k];
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'fx-j-cal-d' + (g ? ' has' : '') + (nk ? ' has-note' : '') + (calSel === k ? ' is-on' : '');
        cell.dataset.fxCalDay = k;
        cell.setAttribute('aria-pressed', String(calSel === k));
        cell.setAttribute('aria-label', day + ' ' + mname + (g
          ? ': ' + g.list.length + ' closed trade' + (g.list.length === 1 ? '' : 's') + ', ' + jR(g.r)
          : ': no closed trades') + (nk ? ', has a note' : ''));
        const num = document.createElement('b');
        num.textContent = String(day);
        const rEl = document.createElement('em');
        if (g) {
          if (g.r !== 0) {
            const s = clamp(Math.abs(g.r) / 3, 0, 1);
            const a = (0.12 + 0.55 * s).toFixed(3);
            cell.style.background = g.r > 0 ? 'rgba(38,166,154,' + a + ')' : 'rgba(239,83,80,' + a + ')';
          }
          rEl.textContent = jR(g.r);
        }
        cell.appendChild(num);
        cell.appendChild(rEl);
        if (nk) {
          const mark = document.createElement('i');
          mark.className = 'fx-j-cal-mark';
          mark.setAttribute('aria-hidden', 'true');
          cell.appendChild(mark);
        }
        J_CAL_GRID.appendChild(cell);
      }
      if (J_CAL_LIST) {
        J_CAL_LIST.textContent = '';
        if (!calSel) {
          const p = document.createElement('p');
          p.className = 'fx-j-cal-hint';
          p.textContent = 'Tap a day to list its closed trades and add a note.';
          J_CAL_LIST.appendChild(p);
        } else {
          const g = byDay[calSel];
          const parts = calSel.split('-');
          const sd = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
          let label = calSel;
          try { label = sd.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }); } catch (e) { label = calSel; }
          const p = document.createElement('p');
          p.className = 'fx-j-cal-sel';
          p.textContent = label + (g ? ' · ' + g.list.length + ' closed · ' + jR(g.r) : ' · no closed trades');
          J_CAL_LIST.appendChild(p);
          const noteText = jNotes[calSel] || '';
          if (noteText) {
            const np = document.createElement('p');
            np.className = 'fx-j-cal-note';
            np.textContent = noteText;
            J_CAL_LIST.appendChild(np);
          }
          if (g) {
            g.list.forEach((e) => {
              const row = document.createElement('div');
              row.className = 'fx-j-prow';
              const a = document.createElement('strong');
              a.textContent = e.pair;
              const b = document.createElement('span');
              b.textContent = (e.dir === 'short' ? 'Short' : 'Long') + ' · ' + jR(e.r);
              row.appendChild(a);
              row.appendChild(b);
              J_CAL_LIST.appendChild(row);
            });
          }
          const box = document.createElement('div');
          box.className = 'fx-j-cal-notebox';
          const inp = document.createElement('input');
          inp.type = 'text';
          inp.id = 'fx-j-cal-notein';
          inp.className = 'fx-j-cal-notein';
          inp.maxLength = 160;
          inp.value = noteText;
          inp.placeholder = 'Add a note for this day (up to 160 characters)';
          inp.setAttribute('aria-label', 'Note for ' + label);
          const save = document.createElement('button');
          save.type = 'button';
          save.className = 'fx-j-cal-notebtn';
          save.dataset.fxCalNote = 'save';
          save.textContent = noteText ? 'Save note' : 'Add note';
          const clr = document.createElement('button');
          clr.type = 'button';
          clr.className = 'fx-j-cal-notebtn';
          clr.dataset.fxCalNote = 'clear';
          clr.textContent = 'Clear note';
          if (!noteText) clr.hidden = true;
          box.appendChild(inp);
          box.appendChild(save);
          box.appendChild(clr);
          J_CAL_LIST.appendChild(box);
        }
      }
    };
    /* year at a glance: this year and the previous two, from the saved journal only */
    const renderYears = () => {
      if (!J_YEARS) return;
      J_YEARS.textContent = '';
      const closed = journal.filter((e) => e.r != null && Number.isFinite(e.r));
      const now = new Date();
      if (J_YREP_YEAR && !J_YREP_YEAR.options.length) {
        for (let k = 0; k < 3; k += 1) {
          const o = document.createElement('option');
          o.value = String(now.getFullYear() - k);
          o.textContent = String(now.getFullYear() - k);
          J_YREP_YEAR.appendChild(o);
        }
      }
      for (let k = 0; k < 3; k += 1) {
        const y = now.getFullYear() - k;
        const list = closed.filter((e) => new Date(e.at).getFullYear() === y);
        const n = list.length;
        const wins = list.filter((e) => e.status === 'win').length;
        const sum = list.reduce((s, e) => s + e.r, 0);
        let best = null, worst = null;
        list.forEach((e) => {
          if (!best || e.r > best.r) best = e;
          if (!worst || e.r < worst.r) worst = e;
        });
        const mList = [];
        list.forEach((e) => { const risk = riskOf(e); if (Number.isFinite(risk)) mList.push(e.r * risk); });
        const mSum = mList.length ? mList.reduce((s, v) => s + v, 0) : NaN;
        const row = document.createElement('div');
        row.className = 'fx-j-prow';
        const a = document.createElement('strong');
        a.textContent = (k === 0 ? 'This year · ' : '') + y;
        const b = document.createElement('span');
        const bits = [n + ' closed'];
        bits.push(n ? (wins / n * 100).toFixed(0) + '% win' : '— win');
        bits.push(n ? 'total ' + jR(sum) : '— total R');
        bits.push(Number.isFinite(mSum) ? mUsd(mSum) + ' money' : '— money');
        if (best && worst) {
          bits.push('best ' + jR(best.r) + ' ' + best.pair);
          bits.push('worst ' + jR(worst.r) + ' ' + worst.pair);
        } else {
          bits.push('best —');
          bits.push('worst —');
        }
        b.textContent = bits.join(' · ');
        row.appendChild(a);
        row.appendChild(b);
        J_YEARS.appendChild(row);
      }
    };
    /* weekday breakdown: closed trades by the weekday they were saved on */
    const renderWeekdays = () => {
      if (!J_WEEKDAYS) return;
      J_WEEKDAYS.textContent = '';
      const closed = journal.filter((e) => e.r != null && Number.isFinite(e.r));
      const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
      const groups = names.map(() => []);
      closed.forEach((e) => {
        const wd = (new Date(e.at).getDay() + 6) % 7;
        if (groups[wd]) groups[wd].push(e);
      });
      names.forEach((name, i) => {
        const list = groups[i];
        const n = list.length;
        const wins = list.filter((e) => e.status === 'win').length;
        const sum = list.reduce((s, e) => s + e.r, 0);
        const row = document.createElement('div');
        row.className = 'fx-j-prow';
        const a = document.createElement('strong');
        a.textContent = name;
        const b = document.createElement('span');
        const bits = [n + ' closed'];
        bits.push(n ? (wins / n * 100).toFixed(0) + '% win' : '— win');
        bits.push(n ? jR(sum / n) + ' avg' : '— avg');
        b.textContent = bits.join(' · ');
        row.appendChild(a);
        row.appendChild(b);
        J_WEEKDAYS.appendChild(row);
      });
    };
    /* year report: plain text for one chosen year, from the saved journal only */
    const J_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const jSessOf = (e) => {
      const s = String(e.session || '');
      const names = ['Sydney', 'Tokyo', 'London', 'New York'];
      for (let i = 0; i < names.length; i += 1) {
        if (s.indexOf(names[i]) > -1) return names[i];
      }
      return '';
    };
    const jMoney = (list) => {
      const mList = [];
      list.forEach((e) => { const risk = riskOf(e); if (Number.isFinite(risk)) mList.push(e.r * risk); });
      return mList.length ? mList.reduce((s, v) => s + v, 0) : NaN;
    };
    const yearReport = (y) => {
      const closed = journal.filter((e) => e.r != null && Number.isFinite(e.r) && new Date(e.at).getFullYear() === y);
      const n = closed.length;
      const lines = [];
      lines.push('Tube Media — Trade journal year report');
      lines.push(String(y));
      lines.push('');
      lines.push('Closed trades: ' + n);
      if (!n) {
        lines.push('Win rate: —');
        lines.push('Total R: —');
        lines.push('Money result: —');
        lines.push('Best trade: —');
        lines.push('Worst trade: —');
      } else {
        const wins = closed.filter((e) => e.status === 'win').length;
        const sum = closed.reduce((s, e) => s + e.r, 0);
        let best = null, worst = null;
        closed.forEach((e) => {
          if (!best || e.r > best.r) best = e;
          if (!worst || e.r < worst.r) worst = e;
        });
        const mSum = jMoney(closed);
        lines.push('Win rate: ' + (wins / n * 100).toFixed(0) + '%');
        lines.push('Total R: ' + jR(sum));
        lines.push('Money result: ' + (Number.isFinite(mSum) ? mUsd(mSum) : '—'));
        lines.push('Best trade: ' + jR(best.r) + ' ' + best.pair);
        lines.push('Worst trade: ' + jR(worst.r) + ' ' + worst.pair);
      }
      lines.push('');
      lines.push('Month by month');
      for (let m = 0; m < 12; m += 1) {
        const list = closed.filter((e) => new Date(e.at).getMonth() === m);
        const mn = list.length;
        if (!mn) { lines.push(J_MONTHS[m] + ' · 0 closed · — win · — total R · — money'); continue; }
        const mw = list.filter((e) => e.status === 'win').length;
        const ms = list.reduce((s, e) => s + e.r, 0);
        const mm = jMoney(list);
        lines.push(J_MONTHS[m] + ' · ' + mn + ' closed · ' + (mw / mn * 100).toFixed(0) + '% win · total ' + jR(ms) + ' · ' + (Number.isFinite(mm) ? mUsd(mm) + ' money' : '— money'));
      }
      const addGroup = (lines, label, list) => {
        const gn = list.length;
        const gw = list.filter((e) => e.status === 'win').length;
        const gs = list.reduce((s, e) => s + e.r, 0);
        lines.push(label + ' · ' + gn + ' closed · ' + (gn ? (gw / gn * 100).toFixed(0) + '% win' : '— win') + ' · ' + (gn ? jR(gs / gn) + ' avg' : '— avg'));
      };
      lines.push('');
      lines.push('By session');
      ['Sydney', 'Tokyo', 'London', 'New York', ''].forEach((name) => {
        addGroup(lines, name || 'None recorded', closed.filter((e) => jSessOf(e) === name));
      });
      lines.push('');
      lines.push('By direction');
      [['long', 'Long'], ['short', 'Short']].forEach((d) => {
        addGroup(lines, d[1], closed.filter((e) => e.dir === d[0]));
      });
      lines.push('');
      lines.push('From the trade journal saved in this browser only — estimates for planning, not financial advice.');
      return lines.join('\n');
    };
    const setYrepMsg = (t, bad) => {
      if (!J_YREP_MSG) return;
      J_YREP_MSG.textContent = t || '';
      J_YREP_MSG.classList.toggle('is-bad', !!bad);
    };
    const yrepYear = () => Number(J_YREP_YEAR && J_YREP_YEAR.value) || new Date().getFullYear();
    const copyYearReport = () => {
      const y = yrepYear();
      const text = yearReport(y);
      if (J_YREP_BOX) J_YREP_BOX.hidden = true;
      setYrepMsg('', false);
      const showBox = () => {
        if (J_YREP_BOX) {
          J_YREP_BOX.value = text;
          J_YREP_BOX.hidden = false;
          try { J_YREP_BOX.focus(); J_YREP_BOX.select(); } catch (e) { /* ignore */ }
        }
        setYrepMsg('Clipboard is blocked here — the report text is in the box below; select it and copy.', true);
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => { setYrepMsg(y + ' year report copied to the clipboard.', false); }, () => { showBox(); });
          } else {
            setYrepMsg(y + ' year report copied to the clipboard.', false);
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox();
    };
    const printYearReport = () => {
      const y = yrepYear();
      if (J_PRINT) {
        J_PRINT.textContent = '';
        const pre = document.createElement('pre');
        pre.textContent = yearReport(y);
        J_PRINT.appendChild(pre);
      }
      try { window.print(); } catch (e) { /* ignore */ }
    };
    /* month report: plain text for the month shown in the calendar */
    const setMrepMsg = (t, bad) => {
      if (!J_MREP_MSG) return;
      J_MREP_MSG.textContent = t || '';
      J_MREP_MSG.classList.toggle('is-bad', !!bad);
    };
    const monthReport = () => {
      const now = new Date();
      const view = new Date(now.getFullYear(), now.getMonth() - calBack, 1);
      const y = view.getFullYear(), mo = view.getMonth();
      let mname = '';
      try { mname = view.toLocaleDateString('en-GB', { month: 'long' }); } catch (e) { mname = J_MONTHS[mo]; }
      const closed = journal.filter((e) => {
        if (e.r == null || !Number.isFinite(e.r)) return false;
        const d = new Date(e.at);
        return d.getFullYear() === y && d.getMonth() === mo;
      });
      const n = closed.length;
      const lines = [];
      lines.push('Tube Media — Trade journal month report');
      lines.push(mname + ' ' + y);
      lines.push('');
      lines.push('Closed trades: ' + n);
      if (!n) {
        lines.push('Win rate: —');
        lines.push('Total R: —');
        lines.push('Money result: —');
        lines.push('Best trade: —');
        lines.push('Worst trade: —');
      } else {
        const wins = closed.filter((e) => e.status === 'win').length;
        const sum = closed.reduce((s, e) => s + e.r, 0);
        let best = null, worst = null;
        closed.forEach((e) => {
          if (!best || e.r > best.r) best = e;
          if (!worst || e.r < worst.r) worst = e;
        });
        const mSum = jMoney(closed);
        lines.push('Win rate: ' + (wins / n * 100).toFixed(0) + '%');
        lines.push('Total R: ' + jR(sum));
        lines.push('Money result: ' + (Number.isFinite(mSum) ? mUsd(mSum) : '—'));
        lines.push('Best trade: ' + jR(best.r) + ' ' + best.pair);
        lines.push('Worst trade: ' + jR(worst.r) + ' ' + worst.pair);
      }
      lines.push('');
      lines.push('Day by day');
      const byDay = {};
      closed.forEach((e) => {
        const d = new Date(e.at);
        const dd = d.getDate();
        const k = y + '-' + (mo + 1 < 10 ? '0' + (mo + 1) : String(mo + 1)) + '-' + (dd < 10 ? '0' + dd : String(dd));
        if (!byDay[k]) byDay[k] = [];
        byDay[k].push(e);
      });
      const dayKeys = Object.keys(byDay).sort();
      if (!dayKeys.length) {
        lines.push('No closed trades in this month.');
      } else {
        dayKeys.forEach((k) => {
          const list = byDay[k];
          const parts = k.split('-');
          const sd = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
          let label = k;
          try { label = sd.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }); } catch (e) { label = k; }
          const ds = list.reduce((s, e) => s + e.r, 0);
          const dm = jMoney(list);
          lines.push(label + ' · ' + list.length + ' closed · total ' + jR(ds) + ' · ' + (Number.isFinite(dm) ? mUsd(dm) + ' money' : '— money'));
        });
      }
      const addGroup = (lines, label, list) => {
        const gn = list.length;
        const gw = list.filter((e) => e.status === 'win').length;
        const gs = list.reduce((s, e) => s + e.r, 0);
        lines.push(label + ' · ' + gn + ' closed · ' + (gn ? (gw / gn * 100).toFixed(0) + '% win' : '— win') + ' · ' + (gn ? jR(gs / gn) + ' avg' : '— avg'));
      };
      lines.push('');
      lines.push('By weekday');
      const wdNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
      wdNames.forEach((name, i) => {
        addGroup(lines, name, closed.filter((e) => (new Date(e.at).getDay() + 6) % 7 === i));
      });
      lines.push('');
      lines.push('By session');
      ['Sydney', 'Tokyo', 'London', 'New York', ''].forEach((name) => {
        addGroup(lines, name || 'None recorded', closed.filter((e) => jSessOf(e) === name));
      });
      lines.push('');
      lines.push('By direction');
      [['long', 'Long'], ['short', 'Short']].forEach((d) => {
        addGroup(lines, d[1], closed.filter((e) => e.dir === d[0]));
      });
      lines.push('');
      lines.push('From the trade journal saved in this browser only — estimates for planning, not financial advice.');
      return lines.join('\n');
    };
    const copyMonthReport = () => {
      const text = monthReport();
      if (J_MREP_BOX) J_MREP_BOX.hidden = true;
      setMrepMsg('', false);
      const showBox = () => {
        if (J_MREP_BOX) {
          J_MREP_BOX.value = text;
          J_MREP_BOX.hidden = false;
          try { J_MREP_BOX.focus(); J_MREP_BOX.select(); } catch (e) { /* ignore */ }
        }
        setMrepMsg('Clipboard is blocked here — the report text is in the box below; select it and copy.', true);
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => { setMrepMsg('Month report copied to the clipboard.', false); }, () => { showBox(); });
          } else {
            setMrepMsg('Month report copied to the clipboard.', false);
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox();
    };
    const printMonthReport = () => {
      if (J_PRINT) {
        J_PRINT.textContent = '';
        const pre = document.createElement('pre');
        pre.textContent = monthReport();
        J_PRINT.appendChild(pre);
      }
      try { window.print(); } catch (e) { /* ignore */ }
    };
    /* week report: plain text for the chosen week, starting Monday local time */
    const weekStart = (k) => {
      const now = new Date();
      const back = (now.getDay() + 6) % 7;
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() - back - 7 * k).getTime();
    };
    const weekEnd = (st) => {
      const sd = new Date(st);
      return new Date(sd.getFullYear(), sd.getMonth(), sd.getDate() + 6).getTime();
    };
    const weekLabel = (st) => {
      const ed = weekEnd(st);
      const dayTxt = (ms) => {
        try { return new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }); }
        catch (e) { return new Date(ms).toISOString().slice(5, 10); }
      };
      return dayTxt(st) + ' – ' + dayTxt(ed);
    };
    const renderWeekOptions = () => {
      if (!J_WREP_WEEK) return;
      const cur = J_WREP_WEEK.value;
      const opts = [];
      for (let k = 0; k < 5; k += 1) {
        const st = weekStart(k);
        opts.push([String(st), (k === 0 ? 'This week · ' : '') + weekLabel(st)]);
      }
      const same = J_WREP_WEEK.options.length === opts.length && opts.every((o, i) => J_WREP_WEEK.options[i].value === o[0] && J_WREP_WEEK.options[i].textContent === o[1]);
      if (same) return;
      J_WREP_WEEK.textContent = '';
      opts.forEach((o) => {
        const el = document.createElement('option');
        el.value = o[0];
        el.textContent = o[1];
        J_WREP_WEEK.appendChild(el);
      });
      if (cur && opts.some((o) => o[0] === cur)) J_WREP_WEEK.value = cur;
    };
    const setWrepMsg = (t, bad) => {
      if (!J_WREP_MSG) return;
      J_WREP_MSG.textContent = t || '';
      J_WREP_MSG.classList.toggle('is-bad', !!bad);
    };
    const selectedWeekStart = () => {
      const v = Number(J_WREP_WEEK && J_WREP_WEEK.value);
      if (Number.isFinite(v) && v > 0) return v;
      return weekStart(0);
    };
    const weekReport = () => {
      const st = selectedWeekStart();
      const ed = weekEnd(st);
      const closed = journal.filter((e) => {
        if (e.r == null || !Number.isFinite(e.r)) return false;
        const d = new Date(e.at);
        const dt = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        return dt >= st && dt <= ed;
      });
      const n = closed.length;
      let title = '';
      try {
        title = new Date(st).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' – ' + new Date(ed).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      } catch (e) { title = calKey(st) + ' – ' + calKey(ed); }
      const lines = [];
      lines.push('Tube Media — Trade journal week report');
      lines.push('Week of ' + title);
      lines.push('');
      lines.push('Closed trades: ' + n);
      if (!n) {
        lines.push('Win rate: —');
        lines.push('Total R: —');
        lines.push('Money result: —');
        lines.push('Best trade: —');
        lines.push('Worst trade: —');
      } else {
        const wins = closed.filter((e) => e.status === 'win').length;
        const sum = closed.reduce((s, e) => s + e.r, 0);
        let best = null, worst = null;
        closed.forEach((e) => {
          if (!best || e.r > best.r) best = e;
          if (!worst || e.r < worst.r) worst = e;
        });
        const mSum = jMoney(closed);
        lines.push('Win rate: ' + (wins / n * 100).toFixed(0) + '%');
        lines.push('Total R: ' + jR(sum));
        lines.push('Money result: ' + (Number.isFinite(mSum) ? mUsd(mSum) : '—'));
        lines.push('Best trade: ' + jR(best.r) + ' ' + best.pair);
        lines.push('Worst trade: ' + jR(worst.r) + ' ' + worst.pair);
      }
      lines.push('');
      lines.push('Day by day');
      const byDay = {};
      closed.forEach((e) => {
        const k = calKey(e.at);
        if (!byDay[k]) byDay[k] = [];
        byDay[k].push(e);
      });
      const dayKeys = Object.keys(byDay).sort();
      if (!dayKeys.length) {
        lines.push('No closed trades in this week.');
      } else {
        dayKeys.forEach((k) => {
          const list = byDay[k];
          const parts = k.split('-');
          const sd = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
          let label = k;
          try { label = sd.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }); } catch (e) { label = k; }
          const ds = list.reduce((s, e) => s + e.r, 0);
          const dm = jMoney(list);
          lines.push(label + ' · ' + list.length + ' closed · total ' + jR(ds) + ' · ' + (Number.isFinite(dm) ? mUsd(dm) + ' money' : '— money'));
        });
      }
      const addGroup = (lines, label, list) => {
        const gn = list.length;
        const gw = list.filter((e) => e.status === 'win').length;
        const gs = list.reduce((s, e) => s + e.r, 0);
        lines.push(label + ' · ' + gn + ' closed · ' + (gn ? (gw / gn * 100).toFixed(0) + '% win' : '— win') + ' · ' + (gn ? jR(gs / gn) + ' avg' : '— avg'));
      };
      lines.push('');
      lines.push('By session');
      ['Sydney', 'Tokyo', 'London', 'New York', ''].forEach((name) => {
        addGroup(lines, name || 'None recorded', closed.filter((e) => jSessOf(e) === name));
      });
      lines.push('');
      lines.push('By direction');
      [['long', 'Long'], ['short', 'Short']].forEach((d) => {
        addGroup(lines, d[1], closed.filter((e) => e.dir === d[0]));
      });
      lines.push('');
      lines.push('From the trade journal saved in this browser only — estimates for planning, not financial advice.');
      return lines.join('\n');
    };
    const copyWeekReport = () => {
      const text = weekReport();
      if (J_WREP_BOX) J_WREP_BOX.hidden = true;
      setWrepMsg('', false);
      const showBox = () => {
        if (J_WREP_BOX) {
          J_WREP_BOX.value = text;
          J_WREP_BOX.hidden = false;
          try { J_WREP_BOX.focus(); J_WREP_BOX.select(); } catch (e) { /* ignore */ }
        }
        setWrepMsg('Clipboard is blocked here — the report text is in the box below; select it and copy.', true);
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          const p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(() => { setWrepMsg('Week report copied to the clipboard.', false); }, () => { showBox(); });
          } else {
            setWrepMsg('Week report copied to the clipboard.', false);
          }
          return;
        } catch (e) { /* fall through to the box */ }
      }
      showBox();
    };
    const printWeekReport = () => {
      if (J_PRINT) {
        J_PRINT.textContent = '';
        const pre = document.createElement('pre');
        pre.textContent = weekReport();
        J_PRINT.appendChild(pre);
      }
      try { window.print(); } catch (e) { /* ignore */ }
    };
    const renderJournal = () => {
      const closed = journal.filter((e) => e.r != null && Number.isFinite(e.r));
      const wins = closed.filter((e) => e.status === 'win');
      const open = journal.filter((e) => e.status === 'open');
      const avgR = closed.length ? closed.reduce((s, e) => s + e.r, 0) / closed.length : NaN;
      let best = null, worst = null;
      closed.forEach((e) => {
        if (!best || e.r > best.r) best = e;
        if (!worst || e.r < worst.r) worst = e;
      });
      if (J_TOTALS) {
        J_TOTALS.textContent = '';
        const stat = (label, val, cls) => {
          const d = document.createElement('div');
          d.className = 'fx-j-stat';
          const s = document.createElement('span');
          s.textContent = label;
          const b = document.createElement('strong');
          b.textContent = val;
          if (cls) b.className = cls;
          d.appendChild(s);
          d.appendChild(b);
          J_TOTALS.appendChild(d);
        };
        stat('Trades', String(journal.length) + (open.length ? ' · ' + open.length + ' open' : ''));
        const wr = closed.length ? wins.length / closed.length * 100 : NaN;
        stat('Win rate', Number.isFinite(wr) ? wr.toFixed(1).replace(/\.0$/, '') + '%' : '—', Number.isFinite(wr) && wr >= 50 ? 'up' : '');
        stat('Average R', Number.isFinite(avgR) ? jR(avgR) : '—', Number.isFinite(avgR) ? (avgR > 0 ? 'up' : avgR < 0 ? 'down' : '') : '');
        stat('Best / worst', best && worst ? jR(best.r) + ' / ' + jR(worst.r) : '—', best && worst ? (best.r > 0 ? 'up' : '') : '');
      }
      if (J_PAIRS) {
        J_PAIRS.textContent = '';
        const groups = {};
        journal.forEach((e) => {
          const k = e.sym;
          if (!groups[k]) groups[k] = { pair: e.pair, n: 0, closed: 0, wins: 0, sum: 0 };
          const g = groups[k];
          g.n += 1;
          if (e.r != null && Number.isFinite(e.r)) { g.closed += 1; g.sum += e.r; if (e.status === 'win') g.wins += 1; }
        });
        const keys = Object.keys(groups).sort((a, b) => groups[b].n - groups[a].n || groups[a].pair.localeCompare(groups[b].pair));
        if (!keys.length) {
          const p = document.createElement('p');
          p.className = 'fx-j-empty';
          p.textContent = 'No trades yet — save a setup to start the breakdown.';
          J_PAIRS.appendChild(p);
        }
        keys.forEach((k) => {
          const g = groups[k];
          const row = document.createElement('div');
          row.className = 'fx-j-prow';
          const a = document.createElement('strong');
          a.textContent = g.pair;
          const b = document.createElement('span');
          const bits = [g.n + ' trade' + (g.n === 1 ? '' : 's')];
          bits.push(g.closed ? (g.wins / g.closed * 100).toFixed(0) + '% win' : 'no closed trades');
          if (g.closed) bits.push(jR(g.sum / g.closed) + ' avg');
          bits.push(jR(g.sum) + ' total');
          b.textContent = bits.join(' · ');
          row.appendChild(a);
          row.appendChild(b);
          J_PAIRS.appendChild(row);
        });
      }
      if (J_GROUPS) {
        J_GROUPS.textContent = '';
        const sessNames = ['Sydney', 'Tokyo', 'London', 'New York'];
        const sessOf = (e) => {
          const s = String(e.session || '');
          for (let i = 0; i < sessNames.length; i += 1) {
            if (s.indexOf(sessNames[i]) > -1) return sessNames[i];
          }
          return '';
        };
        const closed = journal.filter((e) => e.r != null && Number.isFinite(e.r));
        const addGroup = (label, list) => {
          const row = document.createElement('div');
          row.className = 'fx-j-prow';
          const a = document.createElement('strong');
          a.textContent = label;
          const b = document.createElement('span');
          const n = list.length;
          const wins = list.filter((e) => e.status === 'win').length;
          const sum = list.reduce((s, e) => s + e.r, 0);
          const bits = [n + ' closed'];
          bits.push(n ? (wins / n * 100).toFixed(0) + '% win' : '— win');
          bits.push(n ? jR(sum / n) + ' avg' : '— avg');
          b.textContent = bits.join(' · ');
          row.appendChild(a);
          row.appendChild(b);
          J_GROUPS.appendChild(row);
        };
        if (!journal.length) {
          const p = document.createElement('p');
          p.className = 'fx-j-empty';
          p.textContent = 'No trades yet — save a setup to start the breakdown.';
          J_GROUPS.appendChild(p);
        } else {
          const head1 = document.createElement('p');
          head1.className = 'fx-j-ghead';
          head1.textContent = 'By session';
          J_GROUPS.appendChild(head1);
          ['Sydney', 'Tokyo', 'London', 'New York', ''].forEach((name) => {
            addGroup(name || 'None recorded', closed.filter((e) => sessOf(e) === name));
          });
          const head2 = document.createElement('p');
          head2.className = 'fx-j-ghead';
          head2.textContent = 'By direction';
          J_GROUPS.appendChild(head2);
          [['long', 'Long'], ['short', 'Short']].forEach((d) => {
            addGroup(d[1], closed.filter((e) => e.dir === d[0]));
          });
        }
      }
      if (J_WEEKS) {
        J_WEEKS.textContent = '';
        const closed = journal.filter((e) => e.r != null && Number.isFinite(e.r));
        const now = new Date();
        const back = (now.getDay() + 6) % 7;
        const mondayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
        const fmtDay = (ms) => {
          try { return new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }); }
          catch (e) { return new Date(ms).toISOString().slice(5, 10); }
        };
        for (let k = 0; k < 5; k += 1) {
          const st = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back - 7 * k).getTime();
          const sd = new Date(st);
          const ed = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate() + 6).getTime();
          const list = closed.filter((e) => mondayOf(new Date(e.at)) === st);
          const row = document.createElement('div');
          row.className = 'fx-j-prow';
          const a = document.createElement('strong');
          a.textContent = (k === 0 ? 'This week · ' : '') + fmtDay(st) + ' – ' + fmtDay(ed);
          const b = document.createElement('span');
          const n = list.length;
          const wins = list.filter((e) => e.status === 'win').length;
          const sum = list.reduce((s, e) => s + e.r, 0);
          let best = null, worst = null;
          list.forEach((e) => {
            if (!best || e.r > best.r) best = e;
            if (!worst || e.r < worst.r) worst = e;
          });
          const mList = [];
          list.forEach((e) => { const risk = riskOf(e); if (Number.isFinite(risk)) mList.push(e.r * risk); });
          const mSum = mList.length ? mList.reduce((s, v) => s + v, 0) : NaN;
          const bits = [n + ' closed'];
          bits.push(n ? (wins / n * 100).toFixed(0) + '% win' : '— win');
          bits.push(n ? 'total ' + jR(sum) : '— total R');
          bits.push(Number.isFinite(mSum) ? mUsd(mSum) + ' money' : '— money');
          if (best && worst) {
            bits.push('best ' + jR(best.r) + ' ' + best.pair);
            bits.push('worst ' + jR(worst.r) + ' ' + worst.pair);
          } else {
            bits.push('best —');
            bits.push('worst —');
          }
          b.textContent = bits.join(' · ');
          row.appendChild(a);
          row.appendChild(b);
          J_WEEKS.appendChild(row);
        }
      }
      if (J_LIST) {
        J_LIST.textContent = '';
        const sorted = journal.slice().sort((a, b) => b.at - a.at);
        if (!sorted.length) {
          const p = document.createElement('p');
          p.className = 'fx-j-empty';
          p.textContent = 'No trades saved yet. Price a setup, then tap Save current setup.';
          J_LIST.appendChild(p);
        }
        sorted.forEach((e) => {
          const item = document.createElement('div');
          item.className = 'fx-j-item';
          const head = document.createElement('div');
          head.className = 'fx-j-head';
          const who = document.createElement('div');
          who.className = 'fx-j-who';
          const pair = document.createElement('span');
          pair.className = 'fx-j-pair';
          pair.textContent = e.pair;
          const dir = document.createElement('span');
          dir.className = 'fx-j-dir ' + (e.dir === 'short' ? 'is-short' : 'is-long');
          dir.textContent = e.dir === 'short' ? 'Short' : 'Long';
          who.appendChild(pair);
          who.appendChild(dir);
          const rrEl = document.createElement('span');
          rrEl.className = 'fx-j-r' + (e.r != null ? (e.r > 0 ? ' up' : e.r < 0 ? ' down' : '') : '');
          rrEl.textContent = e.status === 'open' ? 'Still open' : jR(e.r);
          head.appendChild(who);
          head.appendChild(rrEl);
          item.appendChild(head);
          const dg = e.digits != null ? e.digits : 4;
          const nums = document.createElement('div');
          nums.className = 'fx-j-nums';
          const part = (k, v) => {
            const s = document.createElement('span');
            const b = document.createElement('b');
            b.textContent = k;
            s.appendChild(b);
            s.appendChild(document.createTextNode(' ' + v));
            nums.appendChild(s);
          };
          part('Entry', fmtPx(e.entry, dg));
          part('Stop', fmtPx(e.stop, dg));
          if (e.tp1 != null) part('Target 1', fmtPx(e.tp1, dg));
          if (e.tp2 != null) part('Target 2', fmtPx(e.tp2, dg));
          if (e.rr != null && Number.isFinite(e.rr)) part('R:R', '1 : ' + e.rr.toFixed(2));
          if (e.rr2 != null && Number.isFinite(e.rr2)) part('R:R 2', '1 : ' + e.rr2.toFixed(2));
          if (e.session) part('Session', e.session);
          item.appendChild(nums);
          const meta = document.createElement('p');
          meta.className = 'fx-j-meta';
          meta.textContent = jDate(e.at);
          item.appendChild(meta);
          if (e.status === 'open') {
            const live = document.createElement('div');
            live.className = 'fx-j-live';
            const lm = liveMetrics(e);
            if (!lm) {
              live.classList.add('is-quiet');
              live.textContent = 'Live result: waiting for a live rate on the board — it updates on the next live refresh.';
            } else {
              const row1 = document.createElement('p');
              row1.className = 'fx-j-live-row';
              const a = document.createElement('b');
              a.className = 'fx-j-live-r' + (lm.pips > 0 ? ' up' : lm.pips < 0 ? ' down' : '');
              a.textContent = signedNum(lm.pips, 1) + ' ' + lm.unit + ' · ' + (Number.isFinite(lm.rNow) ? signedNum(lm.rNow, 2) + 'R' : '—');
              const b = document.createElement('span');
              b.textContent = ' · live ' + fmtPx(lm.cur, dg);
              row1.appendChild(a);
              row1.appendChild(b);
              live.appendChild(row1);
              const row2 = document.createElement('p');
              row2.className = 'fx-j-live-row is-quiet';
              const parts = [];
              parts.push(lm.hitStop ? 'stop reached (' + fmtPx(e.stop, dg) + ')' : 'stop ' + lm.toStop.toFixed(1) + ' ' + lm.unit + ' away');
              if (e.tp1 != null) parts.push(lm.hitTp ? 'target 1 reached (' + fmtPx(e.tp1, dg) + ')' : 'target 1 ' + lm.toTp.toFixed(1) + ' ' + lm.unit + ' away');
              row2.textContent = parts.join(' · ');
              live.appendChild(row2);
              if (lm.hitStop || lm.hitTp) {
                const hits = [];
                if (lm.hitStop) hits.push('the stop-loss (' + fmtPx(e.stop, dg) + ')');
                if (lm.hitTp) hits.push('target 1 (' + fmtPx(e.tp1, dg) + ')');
                const hit = document.createElement('p');
                hit.className = 'fx-j-hit';
                hit.textContent = 'Reached ' + hits.join(' and ') + ' — live ' + fmtPx(lm.cur, dg) + '. Mark it Win or Loss yourself — nothing is marked for you.';
                live.appendChild(hit);
              }
            }
            item.appendChild(live);
          }
          if (e.note) {
            const note = document.createElement('p');
            note.className = 'fx-j-note';
            note.textContent = e.note;
            item.appendChild(note);
          }
          const mark = document.createElement('div');
          mark.className = 'fx-j-mark';
          mark.setAttribute('role', 'group');
          mark.setAttribute('aria-label', 'Mark ' + e.pair + ' trade');
          [['win', 'Win'], ['loss', 'Loss'], ['be', 'Breakeven'], ['open', 'Still open']].forEach((m) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.fxJmark = m[0];
            b.dataset.id = e.id;
            b.setAttribute('aria-pressed', String(e.status === m[0]));
            b.textContent = m[1];
            mark.appendChild(b);
          });
          item.appendChild(mark);
          J_LIST.appendChild(item);
        });
      }
      renderResults();
      renderCalendar();
      renderYears();
      renderWeekdays();
      renderWeekOptions();
    };
    /* ---- journal results: expectancy numbers and the equity curve ---- */
    const computeResults = () => {
      const closed = journal.filter((e) => e.r != null && Number.isFinite(e.r)).slice().sort((a, b) => a.at - b.at);
      const wins = closed.filter((e) => e.r > 0);
      const losses = closed.filter((e) => e.r < 0);
      const gp = wins.reduce((s, e) => s + e.r, 0);
      const gl = Math.abs(losses.reduce((s, e) => s + e.r, 0));
      const avgWin = wins.length ? gp / wins.length : NaN;
      const avgLoss = losses.length ? -gl / losses.length : NaN;
      const expectancy = closed.length ? closed.reduce((s, e) => s + e.r, 0) / closed.length : NaN;
      const pf = gl > 0 ? gp / gl : (gp > 0 ? Infinity : NaN);
      const curve = [];
      let sum = 0, peak = 0, maxDd = 0;
      closed.forEach((e) => {
        sum += e.r;
        curve.push(sum);
        if (sum > peak) peak = sum;
        const dd = peak - sum;
        if (dd > maxDd) maxDd = dd;
      });
      /* money figures: each closed trade's R result times the money risked on it,
         over the closed trades saved with a balance and risk % */
      const money = [];
      closed.forEach((e) => {
        const risk = riskOf(e);
        if (Number.isFinite(risk)) money.push({ r: e.r, m: e.r * risk });
      });
      const mWins = money.filter((x) => x.r > 0);
      const mLosses = money.filter((x) => x.r < 0);
      const mGp = mWins.reduce((s, x) => s + x.m, 0);
      const mGl = Math.abs(mLosses.reduce((s, x) => s + x.m, 0));
      const moneyAvgWin = mWins.length ? mGp / mWins.length : NaN;
      const moneyAvgLoss = mLosses.length ? -mGl / mLosses.length : NaN;
      const moneyTotal = money.length ? money.reduce((s, x) => s + x.m, 0) : NaN;
      const moneyExpectancy = money.length ? moneyTotal / money.length : NaN;
      let mSum = 0, mPeak = 0, mMaxDd = 0;
      money.forEach((x) => {
        mSum += x.m;
        if (mSum > mPeak) mPeak = mSum;
        const dd = mPeak - mSum;
        if (dd > mMaxDd) mMaxDd = dd;
      });
      return {
        closed: closed, avgWin: avgWin, avgLoss: avgLoss, expectancy: expectancy, pf: pf, curve: curve, maxDd: maxDd, total: sum,
        moneyN: money.length, moneyAvgWin: moneyAvgWin, moneyAvgLoss: moneyAvgLoss,
        moneyExpectancy: moneyExpectancy, moneyTotal: moneyTotal, moneyMaxDd: mMaxDd
      };
    };
    const drawEquity = (res) => {
      const cv = J_EQ;
      if (!cv || !cv.getContext) return;
      const c2 = cv.getContext('2d');
      if (!c2) return;
      const w = Math.max(120, Math.round(cv.clientWidth || 260));
      const h = 120;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      c2.setTransform(dpr, 0, 0, dpr, 0, 0);
      c2.clearRect(0, 0, w, h);
      c2.fillStyle = '#0f0f14';
      c2.fillRect(0, 0, w, h);
      const pts = [0].concat(res.curve);
      if (pts.length < 3) return;
      const L = 8, R = 8, T = 12, B = 10;
      const pw = w - L - R, ph = h - T - B;
      let lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts);
      if (lo > 0) lo = 0;
      if (hi < 0) hi = 0;
      if (hi <= lo) { hi += 1; lo -= 1; }
      const pad = (hi - lo) * 0.12;
      lo -= pad; hi += pad;
      const yOf = (v) => h - B - (v - lo) / (hi - lo) * ph;
      const xOf = (i) => L + i / (pts.length - 1) * pw;
      c2.setLineDash([2, 3]);
      c2.strokeStyle = 'rgba(240,243,250,.25)';
      c2.lineWidth = 1;
      c2.beginPath();
      c2.moveTo(L, yOf(0));
      c2.lineTo(L + pw, yOf(0));
      c2.stroke();
      c2.setLineDash([]);
      const col = res.total >= 0 ? '#c8ff2e' : '#ff2e88';
      c2.strokeStyle = col;
      c2.lineWidth = 2;
      c2.lineJoin = 'round';
      c2.lineCap = 'round';
      c2.beginPath();
      pts.forEach((v, i) => {
        const x = xOf(i), y = yOf(v);
        if (i) c2.lineTo(x, y); else c2.moveTo(x, y);
      });
      c2.stroke();
      c2.fillStyle = col;
      pts.forEach((v, i) => {
        c2.beginPath();
        c2.arc(xOf(i), yOf(v), 2.2, 0, Math.PI * 2);
        c2.fill();
      });
      c2.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      c2.fillStyle = '#787b86';
      c2.textAlign = 'left';
      c2.fillText('R', 3, T);
      c2.textAlign = 'right';
      c2.fillStyle = col;
      c2.fillText(jR(res.total), w - 8, clamp(yOf(res.total), T + 4, h - 4) - 4);
      try { cv.setAttribute('aria-label', 'Equity curve of running R over ' + res.closed.length + ' closed trades, ending at ' + jR(res.total)); } catch (e) { /* ignore */ }
    };
    const renderResults = () => {
      const res = computeResults();
      if (J_STATS) {
        J_STATS.textContent = '';
        const stat = (label, val, cls, money, mcls) => {
          const d = document.createElement('div');
          d.className = 'fx-j-stat';
          const s = document.createElement('span');
          s.textContent = label;
          const b = document.createElement('strong');
          b.textContent = val;
          if (cls) b.className = cls;
          d.appendChild(s);
          d.appendChild(b);
          if (money != null) {
            const em = document.createElement('em');
            em.textContent = money;
            if (mcls) em.className = mcls;
            d.appendChild(em);
          }
          J_STATS.appendChild(d);
        };
        const n = res.closed.length;
        const mFin = (v) => res.moneyN > 0 && Number.isFinite(v);
        const mCls = (v) => (mFin(v) ? (v > 0 ? 'up' : v < 0 ? 'down' : '') : '');
        stat('Avg win', n && Number.isFinite(res.avgWin) ? jR(res.avgWin) : '—', n && Number.isFinite(res.avgWin) ? 'up' : '',
          mFin(res.moneyAvgWin) ? mUsd(res.moneyAvgWin) : '—', mCls(res.moneyAvgWin));
        stat('Avg loss', n && Number.isFinite(res.avgLoss) ? jR(res.avgLoss) : '—', n && Number.isFinite(res.avgLoss) ? 'down' : '',
          mFin(res.moneyAvgLoss) ? mUsd(res.moneyAvgLoss) : '—', mCls(res.moneyAvgLoss));
        stat('Expectancy / trade', n && Number.isFinite(res.expectancy) ? jR(res.expectancy) : '—',
          Number.isFinite(res.expectancy) && n ? (res.expectancy > 0 ? 'up' : res.expectancy < 0 ? 'down' : '') : '',
          mFin(res.moneyExpectancy) ? mUsd(res.moneyExpectancy) : '—', mCls(res.moneyExpectancy));
        const pfTxt = res.pf === Infinity ? '∞ (no losses)' : Number.isFinite(res.pf) ? res.pf.toFixed(2) : '—';
        stat('Profit factor', pfTxt, Number.isFinite(res.pf) ? (res.pf > 1 ? 'up' : res.pf < 1 ? 'down' : '') : '');
        stat('Total profit / loss', n ? jR(res.total) : '—', n ? (res.total > 0 ? 'up' : res.total < 0 ? 'down' : '') : '',
          mFin(res.moneyTotal) ? mUsd(res.moneyTotal) : '—', mCls(res.moneyTotal));
        stat('Max drawdown', n ? (res.maxDd > 0 ? '−' + res.maxDd.toFixed(2) + 'R' : '0.00R') : '—', res.maxDd > 0 ? 'down' : '',
          mFin(res.moneyMaxDd) ? (res.moneyMaxDd > 0 ? '−' + usd(res.moneyMaxDd) : '$0.00') : '—', res.moneyMaxDd > 0 && mFin(res.moneyMaxDd) ? 'down' : '');
      }
      if (J_RES_NOTE) {
        const n = res.closed.length;
        const bits = [];
        if (n < 5) {
          bits.push('Too few closed trades to be meaningful — ' + n + ' closed so far. Mark ' + (5 - n) + ' more Win, Loss or Breakeven and these figures will be worth reading.');
        }
        if (n && res.moneyN < n) {
          bits.push(res.moneyN
            ? 'Money figures use the ' + res.moneyN + ' closed trade' + (res.moneyN === 1 ? '' : 's') + ' saved with a balance and risk %; ' + (n - res.moneyN) + ' without a saved balance show “—” in money and still count in R.'
            : 'No closed trade has a saved balance and risk %, so money shows “—” — these trades still count in R.');
        }
        setTxt(J_RES_NOTE, bits.join(' '));
      }
      if (J_EQ && J_EQ_EMPTY) {
        if (res.closed.length < 2) {
          J_EQ.hidden = true;
          J_EQ_EMPTY.hidden = false;
          setTxt(J_EQ_EMPTY, 'The equity curve appears once at least two trades are closed (currently ' + res.closed.length + ').');
        } else {
          J_EQ.hidden = false;
          J_EQ_EMPTY.hidden = true;
          drawEquity(res);
        }
      }
    };
    const markTrade = (id, status) => {
      const e = journal.find((x) => x.id === id);
      if (!e) return;
      e.status = status;
      if (status !== 'open') delete openHits[e.id];
      if (status === 'open') e.r = null;
      else if (status === 'loss') e.r = -1;
      else if (status === 'be') e.r = 0;
      else e.r = e.rr != null && Number.isFinite(e.rr) ? e.rr : null;
      saveJournal();
      renderJournal();
      const rtxt = status === 'open' ? '' : (e.r != null ? ' — ' + jR(e.r) + ' recorded.' : ' — no R:R was saved, so no R is recorded.');
      setJMsg('Marked ' + (status === 'win' ? 'a win' : status === 'loss' ? 'a loss' : status === 'be' ? 'breakeven' : 'still open') + rtxt, status === 'win' && e.r == null);
      track('forex');
    };
    const sessionLabel = () => {
      const names = SESSIONS.filter((s) => SESS_STATES[s.key] && SESS_STATES[s.key].open).map((s) => s.name);
      if (!names.length) return 'Closed';
      if (SESS_STATES.london && SESS_STATES.london.open && SESS_STATES.newyork && SESS_STATES.newyork.open) return 'London–New York overlap';
      return names.join(' + ');
    };
    const saveCurrentSetup = () => {
      const c = setupCalc();
      const it = current();
      if (!it || !c.hasE || !c.hasS || !c.riskOk || !c.has1 || !Number.isFinite(c.rr1)) {
        setJMsg('Enter an entry, stop-loss and target 1 on the right side of the trade first, so the setup has an R:R to record.', true);
        return;
      }
      const e = {
        id: 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        sym: it.symbol,
        pair: prettyPair(it.symbol),
        dir: setup.side === 'short' ? 'short' : 'long',
        entry: c.e,
        stop: c.s,
        tp1: c.has1 ? c.t1 : null,
        tp2: c.has2 ? c.t2 : null,
        rr: c.rr1,
        rr2: Number.isFinite(c.rr2) ? c.rr2 : null,
        digits: it.digits != null ? it.digits : 4,
        bal: c.hasBal ? c.bal : null,
        riskPct: c.pctOk ? c.rp : null,
        session: sessionLabel(),
        note: J_NOTE ? String(J_NOTE.value || '').trim().slice(0, 240) : '',
        at: Date.now(),
        status: 'open',
        r: null
      };
      journal.push(e);
      journal.sort((a, b) => b.at - a.at);
      saveJournal();
      if (J_NOTE) J_NOTE.value = '';
      renderJournal();
      setJMsg('Saved to the journal on this device. Mark it win, loss, breakeven or still open when it plays out.', false);
      track('forex');
    };
    const downloadFile = (name, text, type) => {
      try {
        const blob = new Blob([text], { type: type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (e) { setJMsg('Could not make the download.', true); }
    };
    const csvCell = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const exportCsv = () => {
      const head = ['date', 'pair', 'direction', 'entry', 'stop', 'tp1', 'tp2', 'rr', 'rr2', 'session', 'status', 'r', 'note'];
      const lines = [head.join(',')];
      journal.slice().sort((a, b) => a.at - b.at).forEach((e) => {
        lines.push([
          new Date(e.at).toISOString(), e.pair, e.dir,
          e.entry, e.stop, e.tp1 == null ? '' : e.tp1, e.tp2 == null ? '' : e.tp2,
          e.rr == null ? '' : e.rr, e.rr2 == null ? '' : e.rr2,
          e.session, e.status, e.r == null ? '' : e.r, e.note
        ].map(csvCell).join(','));
      });
      downloadFile('tube-media-forex-journal.csv', lines.join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
      setJMsg('Exported ' + journal.length + ' trade' + (journal.length === 1 ? '' : 's') + ' as CSV.', false);
    };
    const parseCsvText = (text) => {
      const rows = [];
      let row = [], cell = '', q = false;
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (q) {
          if (ch === '"') {
            if (text[i + 1] === '"') { cell += '"'; i += 1; } else q = false;
          } else cell += ch;
        } else if (ch === '"') q = true;
        else if (ch === ',') { row.push(cell); cell = ''; }
        else if (ch === '\n') { row.push(cell); cell = ''; rows.push(row); row = []; }
        else if (ch !== '\r') cell += ch;
      }
      if (cell.length || row.length) { row.push(cell); rows.push(row); }
      return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
    };
    const importText = (text) => {
      const t = String(text || '').replace(/^\uFEFF/, '').trim();
      if (!t) { setJMsg('That file is empty.', true); return; }
      let raw = null;
      if (t[0] === '[' || t[0] === '{') {
        try {
          const data = JSON.parse(t);
          raw = Array.isArray(data) ? data : (data && Array.isArray(data.entries) ? data.entries : null);
        } catch (e) { raw = null; }
        if (!raw) { setJMsg('That JSON file is not a journal export.', true); return; }
      } else {
        const rows = parseCsvText(t);
        if (rows.length < 2) { setJMsg('That CSV file has no trades in it.', true); return; }
        const head = rows[0].map((h) => String(h).trim().toLowerCase());
        if (head.indexOf('pair') < 0 || head.indexOf('entry') < 0) { setJMsg('That CSV file does not look like a journal export.', true); return; }
        raw = [];
        for (let i = 1; i < rows.length; i += 1) {
          const o = {};
          head.forEach((h, j) => { o[h] = rows[i][j] == null ? '' : rows[i][j]; });
          const at = Date.parse(o.date);
          raw.push({
            id: 'c' + jHash([o.date, o.pair, o.direction, o.entry, o.stop, o.tp1, o.tp2, o.status, o.note].join('|')),
            sym: o.pair, pair: o.pair,
            dir: /short|sell/i.test(o.direction || '') ? 'short' : 'long',
            entry: o.entry, stop: o.stop, tp1: o.tp1, tp2: o.tp2,
            rr: o.rr, rr2: o.rr2,
            session: o.session, status: jStatus(o.status), r: o.r,
            note: o.note,
            at: Number.isFinite(at) ? at : Date.now()
          });
        }
      }
      const have = {};
      journal.forEach((e) => { have[e.id] = true; });
      let added = 0;
      raw.forEach((r) => {
        const e = cleanEntry(r);
        if (!e || have[e.id]) return;
        have[e.id] = true;
        journal.push(e);
        added += 1;
      });
      journal.sort((a, b) => b.at - a.at);
      saveJournal();
      renderJournal();
      setJMsg(added ? 'Imported ' + added + ' trade' + (added === 1 ? '' : 's') + ' — kept in this browser only.' : 'No new trades to import — they are already in the journal.', !added);
      if (added) track('forex');
    };
    const wireJournal = () => {
      loadJournal();
      loadNotes();
      renderJournal();
      if (J_SAVE) J_SAVE.addEventListener('click', saveCurrentSetup);
      if (J_LIST) {
        J_LIST.addEventListener('click', (e) => {
          const b = e.target && e.target.closest ? e.target.closest('button[data-fx-jmark]') : null;
          if (b && b.dataset.fxJmark && b.dataset.id) markTrade(b.dataset.id, b.dataset.fxJmark);
        });
      }
      if (J_CAL_PREV) J_CAL_PREV.addEventListener('click', () => {
        calBack += 1;
        calSel = '';
        if (J_MREP_BOX) J_MREP_BOX.hidden = true;
        setMrepMsg('', false);
        renderCalendar();
        track('forex');
      });
      if (J_CAL_NEXT) J_CAL_NEXT.addEventListener('click', () => {
        if (calBack <= 0) return;
        calBack -= 1;
        calSel = '';
        if (J_MREP_BOX) J_MREP_BOX.hidden = true;
        setMrepMsg('', false);
        renderCalendar();
        track('forex');
      });
      if (J_CAL_GRID) {
        J_CAL_GRID.addEventListener('click', (e) => {
          const b = e.target && e.target.closest ? e.target.closest('button[data-fx-cal-day]') : null;
          if (!b || !b.dataset.fxCalDay) return;
          calSel = calSel === b.dataset.fxCalDay ? '' : b.dataset.fxCalDay;
          renderCalendar();
          track('forex');
        });
      }
      if (J_CAL_LIST) {
        const saveDayNote = (clear) => {
          if (!calSel) return;
          const inp = $('#fx-j-cal-notein');
          const text = clear ? '' : String(inp && inp.value != null ? inp.value : '').trim().slice(0, 160);
          if (text) jNotes[calSel] = text;
          else delete jNotes[calSel];
          saveNotes();
          renderCalendar();
          track('forex');
        };
        J_CAL_LIST.addEventListener('click', (e) => {
          const b = e.target && e.target.closest ? e.target.closest('button[data-fx-cal-note]') : null;
          if (!b || !b.dataset.fxCalNote) return;
          saveDayNote(b.dataset.fxCalNote === 'clear');
        });
        J_CAL_LIST.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          const t = e.target;
          if (t && t.id === 'fx-j-cal-notein') {
            e.preventDefault();
            saveDayNote(false);
          }
        });
      }
      if (J_JSON) J_JSON.addEventListener('click', () => {
        downloadFile('tube-media-forex-journal.json', JSON.stringify(journal, null, 2), 'application/json');
        setJMsg('Exported ' + journal.length + ' trade' + (journal.length === 1 ? '' : 's') + ' as JSON.', false);
        track('forex');
      });
      if (J_CSV) J_CSV.addEventListener('click', () => { exportCsv(); track('forex'); });
      if (J_YREP_COPY) J_YREP_COPY.addEventListener('click', () => { copyYearReport(); track('forex'); });
      if (J_YREP_PRINT) J_YREP_PRINT.addEventListener('click', () => { printYearReport(); track('forex'); });
      if (J_MREP_COPY) J_MREP_COPY.addEventListener('click', () => { copyMonthReport(); track('forex'); });
      if (J_MREP_PRINT) J_MREP_PRINT.addEventListener('click', () => { printMonthReport(); track('forex'); });
      if (J_WREP_COPY) J_WREP_COPY.addEventListener('click', () => { copyWeekReport(); track('forex'); });
      if (J_WREP_PRINT) J_WREP_PRINT.addEventListener('click', () => { printWeekReport(); track('forex'); });
      if (J_WREP_WEEK) J_WREP_WEEK.addEventListener('change', () => {
        if (J_WREP_BOX) J_WREP_BOX.hidden = true;
        setWrepMsg('', false);
        track('forex');
      });
      if (J_YREP_YEAR) J_YREP_YEAR.addEventListener('change', () => {
        if (J_YREP_BOX) J_YREP_BOX.hidden = true;
        setYrepMsg('', false);
        track('forex');
      });
      if (J_IMPORT && J_FILE) {
        J_IMPORT.addEventListener('click', () => { try { J_FILE.click(); } catch (e) { /* ignore */ } track('forex'); });
        J_FILE.addEventListener('change', () => {
          const f = J_FILE.files && J_FILE.files[0];
          if (!f) return;
          const done = (txt) => { importText(txt); try { J_FILE.value = ''; } catch (e) { /* ignore */ } };
          if (f.text) f.text().then(done).catch(() => { setJMsg('Could not read that file.', true); });
          else {
            try {
              const r = new FileReader();
              r.onload = () => done(String(r.result || ''));
              r.onerror = () => setJMsg('Could not read that file.', true);
              r.readAsText(f);
            } catch (e) { setJMsg('Could not read that file.', true); }
          }
        });
      }
    };

    /* ---- price alerts: above or below a price, one fire each, this device only ---- */
    const ALERT_KEY = 'tm_fx_alerts_v1';
    const setAMsg = (t, bad) => {
      if (!AL_MSG) return;
      AL_MSG.textContent = t || '';
      AL_MSG.classList.toggle('is-bad', !!bad);
    };
    const notifPerm = () => {
      if (!('Notification' in window)) return 'unsupported';
      const p = Notification.permission;
      return p === 'granted' || p === 'denied' ? p : 'default';
    };
    const cleanAlert = (a) => {
      if (!a || typeof a !== 'object') return null;
      const sym = pairCode(a.sym || a.symbol || '') || String(a.sym || '').trim().toUpperCase();
      if (!sym) return null;
      const price = Number(a.price);
      if (!Number.isFinite(price) || price <= 0) return null;
      const dir = a.dir === 'below' ? 'below' : 'above';
      const status = a.status === 'fired' ? 'fired' : 'active';
      const digits = Number.isFinite(Number(a.digits)) ? Number(a.digits) : (/XAU|DX-Y/.test(sym) ? 2 : (/JPY/.test(sym) ? 3 : 4));
      const firedAt = Number(a.firedAt);
      const firedPrice = Number(a.firedPrice);
      return {
        id: String(a.id || '') || ('a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
        sym: sym,
        dir: dir,
        price: price,
        digits: digits,
        at: Number(a.at) || Date.now(),
        status: status,
        firedAt: status === 'fired' && Number.isFinite(firedAt) && firedAt > 0 ? firedAt : null,
        firedPrice: status === 'fired' && Number.isFinite(firedPrice) ? firedPrice : null
      };
    };
    const loadAlerts = () => {
      alerts = [];
      try {
        const raw = JSON.parse(window.localStorage.getItem(ALERT_KEY) || '[]');
        if (Array.isArray(raw)) raw.forEach((a) => { const c = cleanAlert(a); if (c) alerts.push(c); });
      } catch (e) { alerts = []; }
    };
    const saveAlerts = () => {
      try { window.localStorage.setItem(ALERT_KEY, JSON.stringify(alerts)); } catch (e) { /* storage off */ }
    };
    const alertPrice = (sym) => {
      const it = items.find((x) => x.symbol === sym);
      if (it && Number(it.price) > 0) return Number(it.price);
      if (detail && detail.symbol === sym && Number(detail.price) > 0) return Number(detail.price);
      return NaN;
    };
    const renderAlerts = () => {
      if (AL_PAIR) {
        const it = current();
        setTxt(AL_PAIR, prettyPair(it ? it.symbol : sel));
      }
      if (AL_LIST) {
        AL_LIST.textContent = '';
        const sorted = alerts.slice().sort((a, b) => (a.status === b.status ? b.at - a.at : (a.status === 'active' ? -1 : 1)));
        if (!sorted.length) {
          const p = document.createElement('p');
          p.className = 'fx-al-empty';
          p.textContent = 'No alerts set. Choose Above or Below, enter a price and tap Set alert.';
          AL_LIST.appendChild(p);
        }
        sorted.forEach((a) => {
          const fired = a.status === 'fired';
          const row = document.createElement('div');
          row.className = 'fx-al-row' + (fired ? ' is-fired' : '');
          const head = document.createElement('div');
          head.className = 'fx-al-head';
          const nm = document.createElement('span');
          nm.className = 'fx-al-nm';
          nm.textContent = prettyPair(a.sym);
          const tag = document.createElement('span');
          tag.className = 'fx-al-tag';
          tag.textContent = (a.dir === 'above' ? 'Above ' : 'Below ') + fmtPx(a.price, a.digits) + (fired ? ' · Hit' : '');
          head.appendChild(nm);
          head.appendChild(tag);
          const x = document.createElement('button');
          x.type = 'button';
          x.className = 'fx-al-x';
          x.dataset.fxAlX = a.id;
          x.setAttribute('aria-label', 'Remove the ' + (a.dir === 'above' ? 'above ' : 'below ') + prettyPair(a.sym) + ' alert at ' + fmtPx(a.price, a.digits));
          x.textContent = 'Remove';
          const sub = document.createElement('span');
          sub.className = 'fx-al-sub';
          const part = (k, v) => {
            const s = document.createElement('span');
            const b = document.createElement('b');
            b.textContent = k;
            s.appendChild(b);
            s.appendChild(document.createTextNode(' ' + v));
            sub.appendChild(s);
          };
          const cur = alertPrice(a.sym);
          part('Live', Number.isFinite(cur) ? fmtPx(cur, a.digits) : '—');
          if (fired) {
            part('Hit at', fmtPx(a.firedPrice != null ? a.firedPrice : a.price, a.digits));
            part('Fired', jDate(a.firedAt || a.at));
          } else {
            const step = pipStepOf({ symbol: a.sym });
            const unit = a.sym === 'DX-Y.NYB' ? 'points' : 'pips';
            let dist = '—';
            if (Number.isFinite(cur)) {
              const away = (a.dir === 'above' ? a.price - cur : cur - a.price) / step;
              if (away > 0) dist = away.toFixed(1) + ' ' + unit + ' to go';
              else if (away === 0) dist = 'at the level';
              else dist = Math.abs(away).toFixed(1) + ' ' + unit + ' past';
            }
            part('Distance', dist);
            part('Set', jDate(a.at));
          }
          row.appendChild(head);
          row.appendChild(x);
          row.appendChild(sub);
          AL_LIST.appendChild(row);
        });
      }
      if (AL_NOTE) {
        let last = null;
        alerts.forEach((a) => {
          if (a.status !== 'fired') return;
          if (!last || (a.firedAt || a.at) > (last.firedAt || last.at)) last = a;
        });
        setTxt(AL_NOTE, last
          ? prettyPair(last.sym) + ' hit ' + (last.dir === 'above' ? 'above ' : 'below ') + fmtPx(last.price, last.digits) +
            ' — live ' + fmtPx(last.firedPrice != null ? last.firedPrice : last.price, last.digits) + ' at ' + jDate(last.firedAt || last.at)
          : '');
      }
      const perm = notifPerm();
      if (AL_NSTATE) {
        setTxt(AL_NSTATE, perm === 'granted' ? 'Browser notifications on'
          : perm === 'denied' ? 'Browser notifications blocked in browser settings'
            : perm === 'unsupported' ? 'Browser notifications not offered by this browser'
              : 'Browser notifications off');
      }
      if (AL_NOTIFY) {
        AL_NOTIFY.disabled = perm === 'unsupported' || perm === 'granted';
        setTxt(AL_NOTIFY, perm === 'granted' ? 'Notifications on' : 'Enable browser notifications');
      }
    };
    const checkAlerts = () => {
      if (stale) return;
      let firedAny = false;
      alerts.forEach((a) => {
        if (a.status !== 'active') return;
        const cur = alertPrice(a.sym);
        if (!Number.isFinite(cur)) return;
        const hit = a.dir === 'above' ? cur >= a.price : cur <= a.price;
        if (!hit) return;
        a.status = 'fired';
        a.firedAt = Date.now();
        a.firedPrice = cur;
        firedAny = true;
        if (notifPerm() === 'granted') {
          try {
            new Notification(prettyPair(a.sym) + ' hit ' + fmtPx(a.price, a.digits), {
              body: (a.dir === 'above' ? 'Live rate rose above ' : 'Live rate fell below ') + fmtPx(a.price, a.digits) + ' — now ' + fmtPx(cur, a.digits) + '.',
              tag: 'fx-alert-' + a.id
            });
          } catch (e) { /* notification failed */ }
        }
      });
      if (firedAny) {
        saveAlerts();
        renderAlerts();
        const last = alerts.filter((a) => a.status === 'fired').sort((a, b) => (b.firedAt || 0) - (a.firedAt || 0))[0];
        if (last) {
          setAMsg('Alert fired: ' + prettyPair(last.sym) + ' reached ' + (last.dir === 'above' ? 'above ' : 'below ') + fmtPx(last.price, last.digits) + ' — live ' + fmtPx(last.firedPrice, last.digits) + '.', false);
        }
      }
    };
    /* when the live rate reaches the stop or target 1 of an open journal trade */
    const checkOpenTrades = () => {
      if (stale) return;
      let changed = false;
      journal.forEach((e) => {
        if (e.status !== 'open') {
          if (openHits[e.id]) delete openHits[e.id];
          return;
        }
        const lm = liveMetrics(e);
        if (!lm) return;
        const hitKey = lm.hitStop && lm.hitTp ? 'both' : lm.hitStop ? 'stop' : lm.hitTp ? 'tp1' : '';
        if (!hitKey) {
          if (openHits[e.id]) delete openHits[e.id];
          return;
        }
        if (openHits[e.id] === hitKey) return;
        openHits[e.id] = hitKey;
        changed = true;
        if (notifPerm() === 'granted') {
          const dg = e.digits != null ? e.digits : 4;
          try {
            new Notification(prettyPair(e.sym) + ' ' + (e.dir === 'short' ? 'short' : 'long') + ' reached ' +
              (hitKey === 'stop' ? 'its stop-loss' : hitKey === 'tp1' ? 'target 1' : 'its stop-loss and target 1'), {
              body: 'Live ' + fmtPx(lm.cur, dg) + ' — mark the trade Win or Loss yourself in the journal.',
              tag: 'fx-open-' + e.id + '-' + hitKey
            });
          } catch (err) { /* notification failed */ }
        }
      });
      if (changed) renderJournal();
    };
    const addAlert = () => {
      const it = current();
      const sym = it ? it.symbol : sel;
      if (!sym) return;
      const price = AL_PRICE ? parseFloat(AL_PRICE.value) : NaN;
      if (!Number.isFinite(price) || price <= 0) {
        setAMsg('Enter a price above zero for the ' + prettyPair(sym) + ' alert.', true);
        return;
      }
      if (alerts.some((a) => a.sym === sym && a.dir === alertDir && Math.abs(a.price - price) < 1e-9)) {
        setAMsg('That ' + alertDir + ' alert is already listed for ' + prettyPair(sym) + '.', true);
        return;
      }
      const a = cleanAlert({
        sym: sym, dir: alertDir, price: price,
        digits: it && it.digits != null ? it.digits : null,
        at: Date.now(), status: 'active'
      });
      if (!a) { setAMsg('That alert could not be saved.', true); return; }
      alerts.push(a);
      saveAlerts();
      if (AL_PRICE) AL_PRICE.value = '';
      setAMsg('Alert set: ' + prettyPair(sym) + ' ' + alertDir + ' ' + fmtPx(price, a.digits) + '. Checked on each 60-second refresh while this page is open.', false);
      const before = a.status;
      checkAlerts();
      if (a.status === before) renderAlerts();
      track('forex');
    };
    const removeAlert = (id) => {
      const before = alerts.length;
      alerts = alerts.filter((a) => a.id !== id);
      if (alerts.length === before) return;
      saveAlerts();
      renderAlerts();
      setAMsg('Alert removed from this device.', false);
      track('forex');
    };
    const wireAlerts = () => {
      loadAlerts();
      AL_DIR_BTNS.forEach((b) => b.addEventListener('click', () => {
        alertDir = b.dataset.fxAl === 'below' ? 'below' : 'above';
        AL_DIR_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxAl === alertDir)));
      }));
      if (AL_ADD) AL_ADD.addEventListener('click', addAlert);
      if (AL_LIST) {
        AL_LIST.addEventListener('click', (e) => {
          const b = e.target && e.target.closest ? e.target.closest('button[data-fx-al-x]') : null;
          if (b && b.dataset.fxAlX) removeAlert(b.dataset.fxAlX);
        });
      }
      if (AL_NOTIFY) {
        AL_NOTIFY.addEventListener('click', () => {
          if (!('Notification' in window)) {
            setAMsg('This browser does not offer notifications.', true);
            renderAlerts();
            return;
          }
          if (Notification.permission === 'granted') {
            setAMsg('Browser notifications are already on.', false);
            renderAlerts();
            return;
          }
          if (Notification.permission === 'denied') {
            setAMsg('Notifications are blocked — allow them for this site in your browser’s website settings.', true);
            renderAlerts();
            return;
          }
          const done = (res) => {
            setAMsg(res === 'granted' ? 'Browser notifications are on — an alert that fires while this page is open will post one.'
              : res === 'denied' ? 'Notifications are blocked — allow them for this site in your browser’s website settings.'
                : 'Browser notifications are still off.', res !== 'granted');
            renderAlerts();
            syncSessAlerts();
          };
          let called = false;
          const once = (res) => { if (called) return; called = true; done(res || 'default'); };
          try {
            const p = Notification.requestPermission(once);
            if (p && typeof p.then === 'function') p.then(once, () => once('default'));
          } catch (e) {
            setAMsg('Could not ask for notifications in this browser.', true);
          }
          track('forex');
        });
      }
    };

    /* ---- pre-trade checklist: score, verdict, plan text and share link ---- */
    const CK_W = { trend: 20, level: 15, entry: 15, stop: 15, rr: 15, session: 10, risk: 10 };
    const CK_PASS = 70;
    const rangeTag = () => ({
      '1m': '1m', '5m': '5m', '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1D', '5d': '5D',
      '1mo': '1M', '3mo': '3M', '6mo': '6M', '1y': '1Y'
    }[range] || '1D');
    const setCMsg = (t, bad) => {
      if (!CK_MSG) return;
      CK_MSG.textContent = t || '';
      CK_MSG.classList.toggle('is-bad', !!bad);
    };
    const capValue = () => {
      const v = CK_CAP ? parseFloat(CK_CAP.value) : NaN;
      return Number.isFinite(v) && v > 0 && v <= 100 ? v : NaN;
    };
    const checkScore = () => {
      const c = setupCalc();
      const cap = capValue();
      const rrOn = Number.isFinite(c.rr1) && c.rr1 >= 2;
      const riskOn = Number.isFinite(c.rp) && c.rp > 0 && c.rp <= 100 && Number.isFinite(cap) && c.rp <= cap;
      const on = {
        trend: !!check.trend, level: !!check.level, entry: !!check.entry, stop: !!check.stop,
        rr: rrOn, session: !!check.session, risk: riskOn
      };
      let score = 0;
      Object.keys(CK_W).forEach((k) => { if (on[k]) score += CK_W[k]; });
      return { c: c, cap: cap, rrOn: rrOn, riskOn: riskOn, on: on, score: score };
    };
    const planLink = () => {
      const q = new URLSearchParams();
      q.set('symbol', shareCode(sel));
      if (range !== '1d') q.set('range', range);
      const c = setupCalc();
      if (c.hasE) q.set('entry', String(Math.round(c.e * 1e6) / 1e6));
      if (c.hasS) q.set('stop', String(Math.round(c.s * 1e6) / 1e6));
      if (c.has1) q.set('tp1', String(Math.round(c.t1 * 1e6) / 1e6));
      if (c.has2) q.set('tp2', String(Math.round(c.t2 * 1e6) / 1e6));
      if (cmp) q.set('compare', shareCode(cmp));
      q.set('dir', setup.side === 'short' ? 'short' : 'long');
      return location.origin + location.pathname + '?' + q.toString();
    };
    const planText = () => {
      const st = checkScore();
      const c = st.c;
      const it = current();
      const dg = it && it.digits != null ? it.digits : 4;
      const lines = [prettyPair(it ? it.symbol : sel) + ' · ' + (setup.side === 'short' ? 'Short' : 'Long') + ' · ' + rangeTag()];
      if (c.hasE) lines.push('Entry ' + fmtPx(c.e, dg) + (c.hasS ? ' · Stop ' + fmtPx(c.s, dg) : ''));
      else if (c.hasS) lines.push('Stop ' + fmtPx(c.s, dg));
      const tg = [];
      if (c.has1) tg.push('Target 1 ' + fmtPx(c.t1, dg));
      if (c.has2) tg.push('Target 2 ' + fmtPx(c.t2, dg));
      if (tg.length) lines.push(tg.join(' · '));
      const bits = [];
      if (Number.isFinite(c.riskPips) && c.riskOk) bits.push('Risk ' + c.riskPips.toFixed(1) + ' pips');
      if (c.has1 && Number.isFinite(c.tp1Pips) && c.tp1Pips > 0) bits.push('Reward ' + c.tp1Pips.toFixed(1) + ' pips');
      if (Number.isFinite(c.rr1)) bits.push('R:R 1 : ' + c.rr1.toFixed(2));
      if (bits.length) lines.push(bits.join(' · '));
      const sz = [];
      if (Number.isFinite(c.lots)) {
        const base = baseOf(it);
        sz.push(c.lots.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' lots' +
          (base ? ' (' + Math.round(c.lots * c.lot).toLocaleString('en-US') + ' ' + base + ')' : ''));
      }
      if (Number.isFinite(c.riskMoney) && Number.isFinite(c.lots)) sz.push('Risk ' + usd(c.riskMoney));
      if (sz.length) lines.push(sz.join(' · '));
      const warn = [];
      if (c.stopWrong) warn.push('stop-loss is on the wrong side of entry');
      if (c.tp1Wrong) warn.push('target 1 is not on the profit side of entry');
      if (c.tp2Wrong) warn.push('target 2 is not on the profit side of entry');
      if (Number.isFinite(c.rr1) && c.rr1 < 1) warn.push('R:R is under 1');
      if (warn.length) lines.push('Warning: ' + warn.join('; ') + '.');
      lines.push('Checklist ' + st.score + '/100 — ' + (st.score >= CK_PASS ? 'Pass' : 'Fail') + ' (pass line ' + CK_PASS + ')');
      lines.push(planLink());
      return lines.join('\n');
    };
    const renderCheck = () => {
      const st = checkScore();
      const c = st.c;
      CK_BTNS.forEach((b) => { b.setAttribute('aria-pressed', String(!!st.on[b.dataset.fxCk])); });
      CK_AUTO.forEach((d) => { d.setAttribute('data-on', String(!!st.on[d.dataset.fxCk])); });
      if (CK_RR) setTxt(CK_RR, Number.isFinite(c.rr1) ? 'R:R 1 : ' + c.rr1.toFixed(2) : '—');
      if (CK_RISK) {
        const rpOk = Number.isFinite(c.rp) && c.rp > 0 && c.rp <= 100;
        setTxt(CK_RISK, rpOk ? c.rp + '% risk' + (Number.isFinite(st.cap) ? ' against a ' + st.cap + '% cap' : ' — enter a cap') : '—');
      }
      if (CK_FILL) CK_FILL.style.width = st.score + '%';
      if (CK_BAR) {
        CK_BAR.classList.toggle('is-pass', st.score >= CK_PASS);
        CK_BAR.classList.toggle('is-fail', st.score < CK_PASS);
        CK_BAR.setAttribute('aria-label', 'Checklist score ' + st.score + ' out of 100, pass line at 70');
      }
      if (CK_NUM) setTxt(CK_NUM, String(st.score));
      if (CK_VERDICT) {
        setTxt(CK_VERDICT, st.score >= CK_PASS
          ? 'Pass — ' + st.score + '/100, at or above the pass line of 70.'
          : 'Fail — ' + st.score + '/100, under the pass line of 70.');
      }
      if (CK_PLAN) setTxt(CK_PLAN, planText());
    };
    const resetCheck = () => {
      check.trend = false;
      check.level = false;
      check.entry = false;
      check.stop = false;
      check.session = false;
      renderCheck();
    };
    const legacyCopy = (text) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        return !!ok;
      } catch (e) { return false; }
    };
    const copyTxt = (text) => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text));
      }
      return Promise.resolve(legacyCopy(text));
    };
    const setBarUrl = (url) => {
      try {
        const u = new URL(url);
        history.replaceState(null, '', u.pathname + u.search + (location.hash || ''));
      } catch (e) { /* ignore */ }
    };
    const saveChartPng = () => {
      const name = (shareCode(sel) || 'pair').toLowerCase() + '-' + range + '-chart.png';
      const done = (blob) => {
        if (!blob) { setCMsg('Could not make the chart image.', true); return; }
        try {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          setCMsg('Saved ' + name + ' to your downloads.', false);
        } catch (e) { setCMsg('Could not make the chart image.', true); }
      };
      try {
        if (canvas.toBlob) canvas.toBlob(done, 'image/png');
        else {
          const b64 = canvas.toDataURL('image/png').split(',')[1];
          const bin = atob(b64);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
          done(new Blob([arr], { type: 'image/png' }));
        }
      } catch (e) { setCMsg('Could not make the chart image.', true); }
    };
    const sharePlan = () => {
      const url = planLink();
      const text = planText();
      setBarUrl(url);
      if (navigator.share) {
        const shareText = text.split('\n').filter((l) => l !== url).join('\n');
        const withPng = (blob) => {
          const finish = (file) => {
            const payload = file
              ? { title: prettyPair(sel) + ' trade plan', text: shareText + '\n' + url, files: [file] }
              : { title: prettyPair(sel) + ' trade plan', text: shareText, url: url };
            try {
              const p = navigator.share(payload);
              if (p && p.catch) p.catch(() => { /* cancelled */ });
              setCMsg(file ? 'Shared the plan with the chart image.' : 'Shared the plan with its link.', false);
            } catch (e) { setCMsg('Could not open the share sheet — copy the plan text instead.', true); }
          };
          if (blob && navigator.canShare) {
            try {
              const file = new File([blob], (shareCode(sel) || 'pair').toLowerCase() + '-' + range + '-chart.png', { type: 'image/png' });
              if (navigator.canShare({ files: [file] })) { finish(file); return; }
            } catch (e) { /* share the link instead */ }
          }
          finish(null);
        };
        try {
          if (canvas.toBlob) canvas.toBlob(withPng, 'image/png');
          else withPng(null);
        } catch (e) { withPng(null); }
        track('forex');
        return;
      }
      copyTxt(text).then((ok) => {
        setCMsg(ok ? 'Copied the plan text and its link.' : 'Could not copy — select the plan text and copy it.', !ok);
        track('forex');
      });
    };
    const wireCheck = () => {
      CK_BTNS.forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.fxCk;
        if (!(k in check)) return;
        check[k] = !check[k];
        renderCheck();
        track('forex');
      }));
      if (CK_CAP) CK_CAP.addEventListener('input', () => { renderCheck(); });
      if (CK_COPY) CK_COPY.addEventListener('click', () => {
        const text = planText();
        setBarUrl(planLink());
        copyTxt(text).then((ok) => {
          setCMsg(ok ? 'Copied the plan text and its link.' : 'Could not copy — select the plan text and copy it.', !ok);
          track('forex');
        });
      });
      if (CK_SHARE) CK_SHARE.addEventListener('click', sharePlan);
      if (CK_PNG) CK_PNG.addEventListener('click', () => { saveChartPng(); track('forex'); });
    };

    /* ---- compare view: a second pair stacked under the chart over the same time axis ---- */
    const cmpPoints = (d) => (d && Array.isArray(d.points) ? d.points : []).filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0);
    const cmpDigits = (it) => (it && it.digits != null ? it.digits : 4);
    const fillCmpPick = () => {
      if (!CMP_PICK) return;
      CMP_PICK.textContent = '';
      const off = document.createElement('option');
      off.value = '';
      off.textContent = 'Compare: off';
      CMP_PICK.appendChild(off);
      items.forEach((it) => {
        const o = document.createElement('option');
        o.value = it.symbol;
        o.textContent = it.name;
        if (it.symbol === cmp) o.selected = true;
        CMP_PICK.appendChild(o);
      });
      CMP_PICK.value = cmp || '';
    };
    const tfPctOf = (d) => {
      const pts = cmpPoints(d);
      if (pts.length < 2) return NaN;
      const a = pts[0].o > 0 ? pts[0].o : pts[0].c;
      const b = pts[pts.length - 1].c;
      return a > 0 ? (b - a) / a * 100 : NaN;
    };
    const updateCmpHead = () => {
      if (!CMP || !cmp) return;
      const q = items.find((x) => x.symbol === cmp);
      const d = cmpDetail;
      const it = d || q || { digits: /XAU|DX-Y/.test(cmp) ? 2 : 4 };
      const dg = cmpDigits(it);
      const pts = cmpPoints(d);
      const lastC = pts.length ? pts[pts.length - 1].c : NaN;
      const liveP = q && Number(q.price) > 0 ? Number(q.price) : lastC;
      if (CMP_NAME) setTxt(CMP_NAME, prettyPair(cmp));
      if (CMP_PRICE) setTxt(CMP_PRICE, Number.isFinite(liveP) ? fmtPx(liveP, dg) : '—');
      if (CMP_CHG) {
        const pct = tfPctOf(d);
        if (!Number.isFinite(pct)) {
          setTxt(CMP_CHG, '—');
          CMP_CHG.className = 'fx-cmp-chg';
        } else {
          setTxt(CMP_CHG, (pct > 0 ? '▲ ' : pct < 0 ? '▼ ' : '') + (pct > 0 ? '+' : '') + pct.toFixed(2) + '% · ' + rangeTag());
          CMP_CHG.className = 'fx-cmp-chg ' + (pct > 0 ? 'mk-up' : pct < 0 ? 'mk-down' : '');
        }
      }
      if (CHG) {
        const pct = tfPctOf(detail);
        if (Number.isFinite(pct)) {
          setTxt(CHG, (pct > 0 ? '▲ ' : pct < 0 ? '▼ ' : '') + (pct > 0 ? '+' : '') + pct.toFixed(2) + '% · ' + rangeTag());
          CHG.className = 'mk-chg ' + tone(pct);
        }
      }
    };
    const updateCmpMode = () => {
      const on = !!cmp;
      if (stage) stage.classList.toggle('has-cmp', on);
      if (CMP) CMP.hidden = !on;
      if (!on) {
        cmpDetail = null;
        cmpState = '';
        if (CMP_PICK) CMP_PICK.value = '';
        setHead(current());
      }
      resize();
      draw();
    };
    const swapMain = () => {
      if (!cmp) return;
      const old = sel;
      const next = cmp;
      cmp = old;
      sel = next;
      hover = null;
      zoom = null;
      zoomDrag = null;
      yScaleDrag = null;
      yScale = 1;
      syncZoom();
      resetSetup();
      resetCheck();
      renderAlerts();
      renderList();
      setHead(detail && detail.symbol === sel ? detail : items.find((x) => x.symbol === sel));
      detail = null;
      chartState = 'loading';
      selectedId = null;
      clearDrawState();
      shareUrl();
      updateCmpMode();
      loadChart(false).then(chartStatus);
      loadCmp(false);
      draw();
      track('forex');
    };
    const loadCmp = async (force) => {
      if (!cmp) return;
      const key = range + '|' + cmp;
      const hit = cmpCache.get(key);
      if (!force && hit && Date.now() - hit.at < 25000) {
        cmpDetail = hit.item;
        cmpState = 'ok';
        draw();
        return;
      }
      cmpState = 'loading';
      cmpDetail = null;
      draw();
      try {
        const data = await getMarket('symbol=' + encodeURIComponent(cmp) + '&range=' + encodeURIComponent(range));
        if (!data || !data.item) throw new Error('no chart');
        cmpDetail = data.item;
        cmpState = 'ok';
        cmpCache.set(key, { at: Date.now(), item: data.item });
        draw();
        return;
      } catch (e) { /* the saved snapshot is tried below */ }
      const s = await loadSnap();
      const it = s && Array.isArray(s.items) ? s.items.find((x) => x.symbol === cmp) : null;
      const by = s && s.charts ? s.charts : null;
      let pts = null;
      if (by) {
        if (by[range] && !Array.isArray(by[range])) pts = by[range][cmp] || null;
        else if (range === '1d' && Array.isArray(by[cmp])) pts = by[cmp];
      }
      const clean = Array.isArray(pts) ? pts.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0) : [];
      if (!it || !clean.length) {
        cmpState = 'error';
        draw();
        return;
      }
      cmpDetail = Object.assign({}, it, { points: clean });
      cmpState = 'snap';
      draw();
    };
    const drawCmp = () => {
      if (!CMP || CMP.hidden) return;
      updateCmpHead();
      if (!CMP_CANVAS || !cctx) return;
      const g = cctx;
      const w = CW, h = CH;
      if (!w || !h) return;
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#131722';
      g.fillRect(0, 0, w, h);
      const font = '500 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      const fontB = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      const it = cmpDetail || items.find((x) => x.symbol === cmp) || null;
      const dg = cmpDigits(it);
      const inc = cmpDetail ? cmpPoints(cmpDetail) : [];
      const pL = padL, pR = 68, pT = 8, pB = 20;
      const plotW2 = Math.max(10, w - pL - pR);
      const chartB2 = h - pB;
      if (!inc.length) {
        g.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        g.fillStyle = '#b2b5be';
        g.textAlign = 'center';
        const msg = cmpState === 'loading' ? ['Loading the second chart…']
          : cmpState === 'snap' ? ['The second chart is the last saved one — the live feed is not answering right now.']
            : ['The second chart did not answer', 'Tap Refresh to try again.'];
        const y0 = h / 2 - (msg.length - 1) * 8 + 3;
        msg.forEach((line, i) => g.fillText(line, w / 2, y0 + i * 16, w - 24));
        return;
      }
      if (!geo.ok) {
        g.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        g.fillStyle = '#b2b5be';
        g.textAlign = 'center';
        g.fillText('Waiting for the main chart…', w / 2, h / 2 + 4, w - 24);
        return;
      }
      /* the main chart's time axis: a bar's timestamp maps to its x on the main chart */
      const mt = geo.pts;
      const mn = mt.length;
      const t0 = mt[0].t, t1 = mt[mn - 1].t;
      const mainX = (t) => {
        if (t < t0 || t > t1) return null;
        if (t <= t0) return geo.xOf(0);
        if (t >= t1) return geo.xOf(mn - 1);
        let a = 0, b = mn - 1;
        while (b - a > 1) {
          const m = (a + b) >> 1;
          if (mt[m].t <= t) a = m; else b = m;
        }
        const span = Math.max(1, mt[b].t - mt[a].t);
        return geo.xOf(a) + (geo.xOf(b) - geo.xOf(a)) * ((t - mt[a].t) / span);
      };
      const pts = inc.map((p) => ({ p: p, x: mainX(p.t) })).filter((o) => o.x != null);
      if (!pts.length) {
        g.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        g.fillStyle = '#b2b5be';
        g.textAlign = 'center';
        g.fillText('No ' + prettyPair(cmp) + ' candles over this time span.', w / 2, h / 2 + 4, w - 24);
        return;
      }
      let lo = Infinity, hi = -Infinity;
      pts.forEach((o) => {
        lo = Math.min(lo, o.p.l, o.p.c);
        hi = Math.max(hi, o.p.h, o.p.c);
      });
      if (cmpDetail && cmpDetail.prev != null) { lo = Math.min(lo, cmpDetail.prev); hi = Math.max(hi, cmpDetail.prev); }
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1; }
      if (hi <= lo) { hi = lo + Math.max(0.5, lo * 0.01); lo -= Math.max(0.5, lo * 0.01); }
      const pad = (hi - lo) * 0.08;
      lo -= pad; hi += pad;
      const yOf = (v) => chartB2 - (v - lo) / (hi - lo) * (chartB2 - pT);
      const px = (v) => fmtPx(v, dg);
      const dash = (on) => { g.setLineDash(on ? [2, 3] : []); };
      g.font = font;
      g.textAlign = 'left';
      g.lineWidth = 1;
      dash(true);
      for (let k = 0; k <= 4; k += 1) {
        const v = lo + (hi - lo) * k / 4;
        const y = yOf(v);
        g.strokeStyle = 'rgba(240,243,250,.07)';
        g.beginPath();
        g.moveTo(pL, y);
        g.lineTo(pL + plotW2, y);
        g.stroke();
        g.fillStyle = '#787b86';
        g.fillText(px(v), pL + plotW2 + 7, y + 3.5);
      }
      /* time labels under the compare plot: on real bars, snapped and without overlaps */
      const labOf2 = (t) => tLab(t, range);
      const stepMs2 = RANGE_STEP[range] || 86400000;
      const snapMs2 = Math.max(stepMs2, Math.ceil(1800000 / stepMs2) * stepMs2);
      const want2 = Math.max(2, Math.min(6, Math.floor(plotW2 / 86) + 1, mn));
      let lastIdx2 = -1;
      let placedRight = -1e9;
      for (let k = 0; k < want2; k += 1) {
        const targetT = mt[0].t + (mt[mn - 1].t - mt[0].t) * k / Math.max(1, want2 - 1);
        let i = Math.round((Math.round(targetT / snapMs2) * snapMs2 - mt[0].t) / stepMs2);
        i = clamp(i, 0, mn - 1);
        if (i === lastIdx2) continue;
        lastIdx2 = i;
        const label = labOf2(mt[i].t);
        const tx = geo.xOf(i);
        g.strokeStyle = 'rgba(240,243,250,.06)';
        g.beginPath();
        g.moveTo(tx, pT);
        g.lineTo(tx, chartB2);
        g.stroke();
        g.font = font;
        g.textAlign = 'left';
        const lw = g.measureText(label).width;
        const lx = clamp(tx - lw / 2, pL + 2, Math.max(pL + 2, pL + plotW2 - lw - 2));
        if (lx < placedRight + 10) continue;
        placedRight = lx + lw;
        g.fillStyle = '#787b86';
        g.fillText(label, lx, h - 5);
      }
      dash(false);
      if (cmpDetail && cmpDetail.prev != null) {
        const y = yOf(cmpDetail.prev);
        dash(true);
        g.strokeStyle = 'rgba(41,98,255,.75)';
        g.beginPath();
        g.moveTo(pL, y);
        g.lineTo(pL + plotW2, y);
        g.stroke();
        dash(false);
      }
      const cw2 = Math.max(1.4, Math.min(9, geo.cw || 4));
      pts.forEach((o) => {
        const p = o.p;
        const col = p.c >= p.o ? '#26a69a' : '#ef5350';
        g.strokeStyle = col;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(o.x, yOf(p.h));
        g.lineTo(o.x, yOf(p.l));
        g.stroke();
        const yO = yOf(p.o), yC = yOf(p.c);
        g.fillStyle = col;
        g.fillRect(o.x - cw2 / 2, Math.min(yO, yC), cw2, Math.max(1, Math.abs(yC - yO)));
      });
      const last = pts[pts.length - 1].p;
      const lastCol = last.c >= last.o ? '#26a69a' : '#ef5350';
      const ly = clamp(yOf(last.c), pT + 2, chartB2 - 2);
      const tagW = Math.max(44, pR - 6);
      dash(true);
      g.strokeStyle = hexA(lastCol, 0.8);
      g.beginPath();
      g.moveTo(pL, yOf(last.c));
      g.lineTo(pL + plotW2, yOf(last.c));
      g.stroke();
      dash(false);
      const ty = clamp(ly - 8, pT, Math.max(pT, h - pB - 16));
      g.fillStyle = lastCol;
      g.fillRect(pL + plotW2 + 2, ty, tagW, 16);
      g.fillStyle = '#fff';
      g.textAlign = 'left';
      g.font = fontB;
      g.fillText(px(last.c), pL + plotW2 + 7, ty + 11.5, tagW - 10);
      g.font = '900 13px "Arial Black", Impact, Arial, sans-serif';
      g.textAlign = 'left';
      g.fillStyle = 'rgba(240,243,250,.32)';
      g.fillText('TM', pL + 6, chartB2 - 6);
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
      setupGrab = null;
      zoomDrag = null;
      measure = null;
      if (t !== 'cursor') { selectedId = null; hover = null; }
      TOOL_BTNS.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.fxTool === tool)));
      try { canvas.style.touchAction = tool === 'cursor' ? '' : 'none'; } catch (e) { /* ignore */ }
      try { canvas.style.cursor = tool === 'zoom' ? 'zoom-in' : ''; } catch (e) { /* ignore */ }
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
      setupGrab = null;
      zoomDrag = null;
      measure = null;
      panDrag = null;
      syncButtons();
    };

    /* zoom tool: the slice of candles under the drag becomes the visible range */
    const minZoomCount = () => {
      const total = geo.ok && Array.isArray(geo.all) ? geo.all.length : 0;
      return Math.min(total, Math.max(12, Math.round(total * 0.04)));
    };
    const syncZoom = () => {
      const total = geo.ok && Array.isArray(geo.all) ? geo.all.length : 0;
      const span = zoom ? zoom.b - zoom.a + 1 : total;
      const canIn = total > minZoomCount() && span > minZoomCount();
      if (ZRESET && ZRESET.disabled !== !zoom) ZRESET.disabled = !zoom;
      if (ZOUT && ZOUT.disabled !== !zoom) ZOUT.disabled = !zoom;
      if (ZIN && ZIN.disabled !== !canIn) ZIN.disabled = !canIn;
    };
    const applyZoom = (px0, px1) => {
      if (!geo.ok) { draw(); return; }
      const xa = clamp(Math.min(px0, px1), padL, padL + geo.plotW);
      const xb = clamp(Math.max(px0, px1), padL, padL + geo.plotW);
      const step = Math.max(1, geo.step);
      const ia = clamp(Math.round((xa - padL) / step - 0.5), 0, geo.pts.length - 1);
      const ib = clamp(Math.round((xb - padL) / step - 0.5), 0, geo.pts.length - 1);
      const a = geo.from + Math.min(ia, ib);
      const b = geo.from + Math.max(ia, ib);
      if (b - a >= 1) {
        zoom = { a: a, b: b };
        hover = null;
        measure = null;
        syncZoom();
      }
      draw();
    };
    /* the visible slice in the full series' indexes */
    const zoomSlice = () => {
      const total = geo.ok ? geo.all.length : 0;
      const a = zoom ? zoom.a : 0;
      const b = zoom ? zoom.b : Math.max(0, total - 1);
      return { a: a, b: b, total: total, n: Math.max(1, b - a + 1) };
    };
    /* set the visible slice (absolute indexes), kept within the series and never
       narrower than a dozen candles; a slice as wide as the series is no zoom */
    const setZoomAbs = (a0, b0) => {
      const total = geo.ok ? geo.all.length : 0;
      if (total < 12) return;
      const minN = minZoomCount();
      let lo = Math.round(Math.min(a0, b0));
      let hi = Math.round(Math.max(a0, b0));
      const span = clamp(hi - lo + 1, minN, total);
      if (span >= total) {
        zoom = null;
      } else {
        if (hi - lo + 1 !== span) {
          const mid = (lo + hi) / 2;
          lo = Math.round(mid - (span - 1) / 2);
          hi = lo + span - 1;
        }
        if (lo < 0) { lo = 0; hi = span - 1; }
        if (hi > total - 1) { hi = total - 1; lo = hi - span + 1; }
        zoom = { a: lo, b: hi };
      }
      hover = null;
      measure = null;
      syncZoom();
    };
    /* zoom in (factor below 1) or out (above 1) around a point of the full series */
    const zoomBy = (factor, centerAbs) => {
      if (!geo.ok) return;
      const cur = zoomSlice();
      if (cur.total < 12) return;
      const c = centerAbs == null ? (cur.a + cur.b) / 2 : clamp(centerAbs, cur.a, cur.b);
      const span = clamp(Math.round(cur.n * factor), 1, cur.total);
      const rel = (c - cur.a) / Math.max(1, cur.n - 1);
      const a = Math.round(c - rel * (span - 1));
      setZoomAbs(a, a + span - 1);
      draw();
    };
    const resetZoom = () => {
      if (!zoom && !zoomDrag) return;
      zoom = null;
      zoomDrag = null;
      hover = null;
      measure = null;
      syncZoom();
      draw();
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
       snapshot keeps every range for every pair. When a range is missing (an older
       snapshot, or a run where that one request failed), the daily ranges fall back
       to a longer saved daily series cut to the same window. */
    const SNAP_DAYS = { '1mo': 31, '3mo': 93, '6mo': 186, '1y': 370 };
    const SNAP_LONGER = { '1mo': ['3mo', '6mo', '1y'], '3mo': ['6mo', '1y'], '6mo': ['1y'], '1y': [] };
    const snapPoints = (s) => {
      const by = s && s.charts ? s.charts : null;
      if (!by) return null;
      if (by[range] && !Array.isArray(by[range])) {
        const hit = by[range][sel];
        if (Array.isArray(hit) && hit.length) return hit;
      }
      /* older snapshots held the 1-day candles only, keyed by symbol */
      if (range === '1d' && Array.isArray(by[sel])) return by[sel];
      const longer = SNAP_LONGER[range] || [];
      for (let k = 0; k < longer.length; k += 1) {
        const b = by[longer[k]];
        const pts = b && !Array.isArray(b) ? b[sel] : null;
        if (!Array.isArray(pts) || pts.length < 2) continue;
        const cut = pts[pts.length - 1].t - (SNAP_DAYS[range] || 31) * 86400000;
        const trimmed = pts.filter((p) => p && p.t >= cut);
        if (trimmed.length >= 2) return trimmed;
      }
      return null;
    };
    /* the minute charts hold a whole session (or five days) of bars: open on the
       latest stretch of them instead of a solid block of candle wicks, once per
       pair and range, so Reset zoom still keeps the full view */
    let autoZoomKey = null;
    const defaultZoom = (list) => {
      const key = range + '|' + sel;
      if (autoZoomKey === key) return;
      autoZoomKey = key;
      if (zoom) return;
      const total = Array.isArray(list) ? list.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0).length : 0;
      if (range === '1m' && total > 330) zoom = { a: total - 241, b: total - 1 };
      else if (range === '5m' && total > 360) zoom = { a: total - 289, b: total - 1 };
    };
    /* the feed's window rolls forward with each refresh: keep the slice being read
       where it is, and follow the newest candle while the view sits at the edge */
    const keepView = (list) => {
      if (!zoom || !geo.ok || !Array.isArray(list) || !list.length) return;
      const old = geo.all || [];
      if (!old.length) return;
      const n = zoom.b - zoom.a + 1;
      if (n >= list.length || n >= old.length) { zoom = null; return; }
      if (zoom.b >= old.length - 1) {
        const b = list.length - 1;
        zoom = { a: Math.max(0, b - n + 1), b: b };
        return;
      }
      const anchorT = old[zoom.a].t;
      let i = -1;
      for (let k = 0; k < list.length; k += 1) { if (list[k].t >= anchorT) { i = k; break; } }
      if (i < 0) return;
      let b = i + n - 1;
      if (b > list.length - 1) { b = list.length - 1; i = Math.max(0, b - n + 1); }
      zoom = { a: i, b: b };
    };
    const takeSnapChart = async () => {
      const s = await loadSnap();
      const it = s && Array.isArray(s.items) ? s.items.find((x) => x.symbol === sel) : null;
      const pts = snapPoints(s);
      const clean = Array.isArray(pts) ? pts.filter((p) => p && p.c > 0 && p.h > 0 && p.l > 0) : [];
      if (!it || !clean.length) return false;
      keepView(clean);
      detail = Object.assign({}, it, { points: clean });
      chartState = 'snap';
      defaultZoom(clean);
      setHead(detail);
      draw();
      return true;
    };

    const takeChart = (data) => {
      if (!data || !data.item) return false;
      keepView(data.item.points);
      detail = data.item;
      chartState = 'ok';
      cache.set(range + '|' + sel, { at: Date.now(), item: detail });
      defaultZoom(detail.points);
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
        setStatus((stale ? 'Saved snapshot from ' + stamp(t) + ' · no saved chart for this range' : 'Live rates · the chart did not answer just now') + ' · retrying every 8 seconds');
        retrySoon();
      }
    };

    const shareUrl = () => {
      const q = new URLSearchParams();
      q.set('symbol', shareCode(sel));
      if (range !== '1d') q.set('range', range);
      if (cmp) q.set('compare', shareCode(cmp));
      try { history.replaceState(null, '', location.pathname + '?' + q.toString() + location.hash); } catch (e) { /* ignore */ }
    };

    const pick = (symbol, pre) => {
      if (!symbol) return;
      if (cmp && symbol === cmp) cmp = cmp === symbol ? (sel !== symbol ? sel : '') : cmp;
      sel = symbol;
      hover = null;
      zoom = null;
      zoomDrag = null;
      yScaleDrag = null;
      yScale = 1;
      syncZoom();
      resetSetup();
      resetCheck();
      renderAlerts();
      renderList();
      setHead(pre || (detail && detail.symbol === sel ? detail : items.find((x) => x.symbol === sel)));
      detail = null;
      chartState = 'loading';
      selectedId = null;
      clearDrawState();
      shareUrl();
      loadChart(false).then(chartStatus);
      if (cmp) loadCmp(false);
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
        } catch (e) { if (!chartNote && e && e.message) chartNote = e.message; }
      }
      if (!gotList) gotList = await takeSnapList();
      renderConv();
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
        /* say which way it failed: a blocked request and an answer the feed could
           not give need different things done about them */
        const why = chartNote.indexOf('could not be reached') > -1
          ? 'the live feed could not be reached — the request was blocked or the phone is offline'
          : 'the live feed is not answering right now';
        setStatus('Saved snapshot from ' + stamp(t) + ' — ' + why + (!detail ? ', and there is no saved chart for this range' : '') + '; retrying every 8 seconds');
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
        setStatus('Live · Yahoo Finance · updated ' + stamp(t) + ' · refreshes every ' + Math.round(refreshMs() / 1000) + ' seconds' + (sel && !items.some((x) => x.symbol === sel) ? ' · chart: ' + shareCode(sel) : ''));
        window.clearTimeout(retryTimer);
        retryTimer = 0;
      }
      renderAlerts();
      if (!stale) { checkAlerts(); checkOpenTrades(); }
      renderJournal();
      if (cmp) loadCmp(false);
      busy = false;
    };

    const start = () => {
      window.clearInterval(timer);
      if (document.hidden) return;
      timer = window.setInterval(refreshAll, refreshMs());
    };

    const ptIndex = (e) => {
      if (!geo.ok) return null;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      return geo.from + indexAt(x);
    };

    const capture = (e) => {
      try { if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!geo.ok) return;
      const at = localPt(e);
      const x = at.x, y = at.y;
      pointers.set(e.pointerId, { x: x, y: y });
      /* two fingers on the chart: pinch to zoom into the candles between them */
      if (pointers.size === 2 && !pinch) {
        const ps = Array.from(pointers.values());
        const cur = zoomSlice();
        if (cur.total >= 12) {
          grab = null;
          pending = null;
          setupGrab = null;
          creating = false;
          live = null;
          measure = null;
          zoomDrag = null;
          yScaleDrag = null;
          panDrag = null;
          canvas.style.cursor = '';
          syncButtons();
          pinch = {
            d0: Math.max(10, Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y)),
            a0: cur.a,
            n0: cur.n,
            total: cur.total
          };
          capture(e);
          e.preventDefault();
          return;
        }
      }
      if (pinch) { capture(e); e.preventDefault(); return; }
      /* drag the price axis straight up or down to stretch or squeeze the prices */
      if (x >= padL + geo.plotW - 2 && x <= W + 2 && y >= geo.priceTop - 2 && y <= geo.chartBottom + 2) {
        const now = Date.now();
        if (now - lastAxisTap < 320 && Math.abs(yScale - 1) > 0.001) {
          lastAxisTap = 0;
          yScale = 1;
          draw();
          return;
        }
        lastAxisTap = 0;
        yScaleDrag = { y0: e.clientY, base: yScale, moved: false };
        canvas.style.cursor = 'ns-resize';
        capture(e);
        e.preventDefault();
        return;
      }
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
        /* zoomed in: drag the chart sideways to move back and forth along the candles */
        if (zoom) {
          const cur = zoomSlice();
          if (cur.n < cur.total) {
            panDrag = { x: x, a: cur.a, n: cur.n };
            capture(e);
            e.preventDefault();
            draw();
            return;
          }
        }
        draw();
        return;
      }
      e.preventDefault();
      capture(e);
      if (tool === 'zoom') {
        if (y < geo.priceTop || y > geo.chartBottom) return;
        const xa = clamp(x, padL, padL + geo.plotW);
        zoomDrag = { x0: xa, x1: xa };
        draw();
        return;
      }
      if (tool === 'measure') {
        if (y < geo.priceTop || y > geo.priceBottom) return;
        const p0 = measureAt(x, y);
        measure = { a: p0, b: { t: p0.t, p: p0.p }, done: false };
        draw();
        return;
      }
      if (tool === 'setup') {
        const sp = setupLineAt(x, y);
        if (sp) { setupGrab = { field: sp }; draw(); return; }
        /* a tap on the chart places the next missing level: entry, then stop, then target 1 */
        let field = null;
        const order = ['entry', 'stop', 'tp1'];
        for (let i = 0; i < order.length; i += 1) {
          if (!(Number(setup[order[i]]) > 0)) { field = order[i]; break; }
        }
        if (field) {
          setup[field] = clamp(snapAt(x, y).p, geo.lo, geo.hi);
          syncSetupInputs();
          renderSetup();
          setupGrab = { field: field };
          draw();
        }
        return;
      }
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
      /* trend, zone and fib: tap-tap on the second point, or press-drag-release;
         channel: drag the trendline through two points, then tap to set the rail;
         fibext: three taps (or a drag then a tap) for A, B and C */
      if (pending && pending.kind === tool) {
        if (tool === 'fibext' && pending.pts.length < 3) {
          const sp = snapAt(x, y);
          pending.pts[1] = { t: sp.t, p: sp.p };
          pending.pts[2] = { t: sp.t, p: sp.p };
          draw();
          return;
        }
        const idx = (pending.kind === 'channel' || pending.kind === 'fibext') ? 2 : 1;
        pending.pts[idx] = snapAt(x, y);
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
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: x, y: y });
      if (pinch) {
        const ps = Array.from(pointers.values());
        if (ps.length < 2) return;
        const d1 = Math.max(10, Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y));
        const midX = (ps[0].x + ps[1].x) / 2;
        const rel = clamp((midX - padL) / Math.max(1, geo.span), 0, 1);
        /* the candle between the fingers stays under them as they spread or pinch */
        const i0 = pinch.a0 + rel * (pinch.n0 - 1);
        const minN = Math.min(pinch.total, Math.max(12, Math.round(pinch.total * 0.04)));
        const n1 = clamp(Math.round(pinch.n0 * pinch.d0 / d1), minN, pinch.total);
        const a1 = i0 - rel * (n1 - 1);
        setZoomAbs(a1, a1 + n1 - 1);
        drawSoon();
        return;
      }
      if (panDrag) {
        /* one finger or the mouse on the chart: drag it back into history or forward again */
        const k = panDrag.n / Math.max(1, geo.span);
        const shift = Math.round((x - panDrag.x) * k);
        const a = panDrag.a - shift;
        setZoomAbs(a, a + panDrag.n - 1);
        drawSoon();
        return;
      }
      if (yScaleDrag) {
        if (Math.abs(e.clientY - yScaleDrag.y0) > 3) yScaleDrag.moved = true;
        yScale = clamp(yScaleDrag.base * Math.exp((e.clientY - yScaleDrag.y0) * 0.006), 0.35, 4);
        drawSoon();
        return;
      }
      if (zoomDrag) {
        zoomDrag.x1 = clamp(x, padL, padL + geo.plotW);
        drawSoon();
        return;
      }
      if (measure && !measure.done) {
        measure.b = measureAt(x, y);
        drawSoon();
        return;
      }
      if (setupGrab) {
        if (!geo.ok) return;
        setup[setupGrab.field] = clamp(snapAt(x, y).p, geo.lo, geo.hi);
        syncSetupInputs();
        renderSetup();
        drawSoon();
        return;
      }
      if (grab) {
        const d = listAll().find((v) => v.id === grab.id);
        if (!d) { grab = null; return; }
        if (!grab.moved && Math.hypot(x - grab.x0, y - grab.y0) < 3) return;
        if (!grab.moved) { pushUndo(); grab.moved = true; }
        const orig = grab.orig;
        if (grab.handle && (d.kind === 'level' || d.kind === 'trend' || d.kind === 'zone' || d.kind === 'fib' || d.kind === 'channel' || d.kind === 'fibext')) {
          const idx = grab.handle === 'p0' ? 0 : grab.handle === 'p1' ? 1 : 2;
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
        if (pending.kind === 'channel') pending.pts[2] = snapAt(x, y);
        else if (pending.kind === 'fibext' && pending.pts.length >= 3) pending.pts[2] = snapAt(x, y);
        else pending.pts[1] = snapAt(x, y);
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
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size < 2) { pinch = null; draw(); }
        return;
      }
      if (panDrag) {
        panDrag = null;
        draw();
        return;
      }
      if (yScaleDrag) {
        if (!yScaleDrag.moved) lastAxisTap = Date.now();
        yScaleDrag = null;
        canvas.style.cursor = '';
        draw();
        return;
      }
      if (zoomDrag) {
        const zd = zoomDrag;
        zoomDrag = null;
        applyZoom(zd.x0, zd.x1);
        return;
      }
      if (measure && !measure.done) {
        const a = measure.a, b = measure.b;
        const moved = Math.hypot(xOfT(b.t) - xOfT(a.t), yOfP(b.p) - yOfP(a.p)) >= 6;
        if (moved) measure.done = true;
        else measure = null;
        draw();
        return;
      }
      if (setupGrab) {
        setupGrab = null;
        draw();
        return;
      }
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
        } else if (d.kind === 'channel') {
          const a = d.pts[0], b = d.pts[1];
          const moved = Math.hypot(xOfT(b.t) - xOfT(a.t), yOfP(b.p) - yOfP(a.p)) >= 6;
          if (moved) {
            d.pts[2] = { t: b.t, p: b.p };
            pending = d;
            syncButtons();
            draw();
          } else {
            draw();
          }
        } else if (d.kind === 'fibext') {
          const a = d.pts[0], b = d.pts[1];
          const moved = Math.hypot(xOfT(b.t) - xOfT(a.t), yOfP(b.p) - yOfP(a.p)) >= 6;
          if (moved) {
            d.pts[2] = { t: b.t, p: b.p };
          } else {
            d.pts[1] = { t: a.t, p: a.p };
          }
          pending = d;
          syncButtons();
          draw();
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

    canvas.addEventListener('pointercancel', (e) => {
      if (e && e.pointerId != null) pointers.delete(e.pointerId);
      if (pinch) { if (pointers.size < 2) { pinch = null; draw(); } }
      else if (panDrag) { panDrag = null; draw(); }
      else if (yScaleDrag) { yScaleDrag = null; canvas.style.cursor = ''; draw(); }
      else if (zoomDrag) { zoomDrag = null; draw(); }
      else if (measure && !measure.done) { measure = null; draw(); }
      else if (setupGrab) { setupGrab = null; draw(); }
      else if (grab) { if (grab.moved) saveMark(); grab = null; syncButtons(); draw(); }
      else if (creating || live) { creating = false; live = null; draw(); }
    });
    canvas.addEventListener('pointerleave', (e) => {
      if (!pinch && e && e.pointerId != null) pointers.delete(e.pointerId);
      if (!grab && !setupGrab && !creating && !pending && hover != null) { hover = null; drawSoon(); }
      if (!yScaleDrag && canvas.style.cursor) canvas.style.cursor = '';
    });
    /* mouse wheel or trackpad pinch: zoom around the candle under the pointer;
       a sideways swipe on the trackpad moves back and forth along the candles */
    let wheelTrack = 0;
    canvas.addEventListener('wheel', (e) => {
      if (!geo.ok) return;
      e.preventDefault();
      const at = localPt(e);
      if (zoom && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const cur = zoomSlice();
        const k = cur.n / Math.max(1, geo.span);
        const a = cur.a + clamp(e.deltaX, -160, 160) * k;
        setZoomAbs(a, a + cur.n - 1);
        draw();
      } else {
        const idx = geo.from + clamp((at.x - padL) / Math.max(1, geo.step) - 0.5, 0, geo.pts.length - 1);
        const factor = Math.exp(clamp(e.deltaY, -140, 140) * 0.0025);
        zoomBy(factor, idx);
      }
      const now = Date.now();
      if (now - wheelTrack > 1200) { wheelTrack = now; track('forex'); }
    }, { passive: false });

    TOOL_BTNS.forEach((b) => b.addEventListener('click', () => { setTool(b.dataset.fxTool); track('forex'); }));
    COLOR_BTNS.forEach((b) => b.addEventListener('click', () => { setColor(b.dataset.fxColor); track('forex'); }));
    UNDO_BTNS.forEach((b) => b.addEventListener('click', () => { undo(); track('forex'); }));
    DEL_BTNS.forEach((b) => b.addEventListener('click', () => { deleteSelected(); track('forex'); }));

    if (LIST) {
      LIST.addEventListener('click', (e) => {
        const pin = e.target && e.target.closest ? e.target.closest('button[data-fx-pin]') : null;
        if (pin && pin.dataset.fxPin) { togglePin(pin.dataset.fxPin); track('forex'); return; }
        const row = e.target && e.target.closest ? e.target.closest('button[data-sym]') : null;
        if (row && row.dataset.sym && row.dataset.sym !== sel) pick(row.dataset.sym);
        else if (row && row.dataset.sym) track('forex');
      });
    }
    if (HEAT) {
      HEAT.addEventListener('click', (e) => {
        const tile = e.target && e.target.closest ? e.target.closest('button[data-sym]') : null;
        if (tile && tile.dataset.sym && tile.dataset.sym !== sel) pick(tile.dataset.sym);
        else if (tile && tile.dataset.sym) track('forex');
      });
    }

    RANGE_BTNS.forEach((b) => {
      b.addEventListener('click', () => {
        const r = b.dataset.fxRange;
        if (!r || r === range) return;
        range = r;
        RANGE_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxRange === range)));
        hover = null;
        zoom = null;
        zoomDrag = null;
        yScaleDrag = null;
        yScale = 1;
        syncZoom();
        detail = null;
        chartState = 'loading';
        selectedId = null;
        clearDrawState();
        renderCheck();
        cmpDetail = null;
        if (cmp) cmpState = 'loading';
        draw();
        shareUrl();
        start();
        /* the refresh note follows the range: 1m every 20 seconds, 5m every 30 */
        if (STATUS) {
          const note = STATUS.textContent || '';
          if (note.indexOf('refreshes every') > -1) {
            const next = note.replace(/refreshes every \d+ seconds/, 'refreshes every ' + Math.round(refreshMs() / 1000) + ' seconds');
            if (next !== note) STATUS.textContent = next;
          }
        }
        loadChart(false).then(chartStatus);
        if (cmp) loadCmp(false);
        track('forex');
      });
    });

    if (REFRESH) REFRESH.addEventListener('click', () => { refreshAll(); track('forex'); });
    if (CONV_AMT) CONV_AMT.addEventListener('input', () => { renderConv(); });
    if (CONV_AMT) CONV_AMT.addEventListener('change', () => { renderConv(); track('forex'); });
    if (CONV_FROM) CONV_FROM.addEventListener('change', () => { renderConv(); track('forex'); });
    if (CONV_TO) CONV_TO.addEventListener('change', () => { renderConv(); track('forex'); });
    if (CONV_SWAP) {
      CONV_SWAP.addEventListener('click', () => {
        if (!CONV_FROM || !CONV_TO) return;
        const a = CONV_FROM.value;
        CONV_FROM.value = CONV_TO.value;
        CONV_TO.value = a;
        renderConv();
        track('forex');
      });
    }
    if (SIG_BTN) {
      SIG_BTN.addEventListener('click', () => {
        sigOn = !sigOn;
        SIG_BTN.setAttribute('aria-pressed', String(sigOn));
        draw();
        track('forex');
      });
    }
    if (FULL) FULL.addEventListener('click', () => {
      if (CARD && CARD.classList.contains('is-full')) exitFull(); else openFull();
      track('forex');
    });
    if (CLOSE) CLOSE.addEventListener('click', () => { exitFull(); track('forex'); });
    const syncInd = () => {
      IND_BTNS.forEach((b) => { b.setAttribute('aria-pressed', String(!!ind[b.dataset.fxInd])); });
      if (IND_BTN) {
        IND_BTN.setAttribute('aria-expanded', String(!!(IND_PANEL && !IND_PANEL.hidden)));
        IND_BTN.classList.toggle('is-on', !!(ind.sma || ind.ema || ind.bb || ind.rsi || ind.macd));
      }
    };
    if (IND_BTN && IND_PANEL) {
      IND_BTN.addEventListener('click', () => {
        IND_PANEL.hidden = !IND_PANEL.hidden;
        syncInd();
        track('forex');
      });
    }
    IND_BTNS.forEach((b) => {
      b.addEventListener('click', () => {
        const k = b.dataset.fxInd;
        if (!k || !(k in ind)) return;
        ind[k] = !ind[k];
        syncInd();
        draw();
        track('forex');
      });
    });
    if (SHADE_BTN) {
      SHADE_BTN.addEventListener('click', () => {
        shadeSessions = !shadeSessions;
        SHADE_BTN.setAttribute('aria-pressed', String(shadeSessions));
        draw();
        track('forex');
      });
    }
    if (PICK) {
      PICK.addEventListener('change', () => {
        const v = PICK.value;
        if (v && v !== sel) pick(v);
        track('forex');
      });
    }
    if (CMP_PICK) {
      CMP_PICK.addEventListener('change', () => {
        const raw = CMP_PICK.value;
        const code = raw ? codeOf(raw) : '';
        cmp = code && code !== sel ? code : '';
        cmpDetail = null;
        cmpState = '';
        updateCmpMode();
        shareUrl();
        if (cmp) loadCmp(false);
        track('forex');
      });
    }
    if (CMP_CANVAS) {
      CMP_CANVAS.addEventListener('click', () => {
        if (!cmp) return;
        swapMain();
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
        if (IND_PANEL && !IND_PANEL.hidden) {
          IND_PANEL.hidden = true;
          syncInd();
          e.preventDefault();
          return;
        }
        if (pending || live || creating || grab || setupGrab || zoomDrag || measure) {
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
        return;
      }
      if (e.key === '+' || e.key === '=') { zoomBy(0.62); e.preventDefault(); return; }
      if (e.key === '-' || e.key === '_') { zoomBy(1.6); e.preventDefault(); return; }
      if (e.key === '0' && zoom) { resetZoom(); e.preventDefault(); return; }
      if (zoom && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const cur = zoomSlice();
        const step = Math.max(1, Math.round(cur.n * 0.2));
        const a = cur.a + (e.key === 'ArrowLeft' ? -step : step);
        setZoomAbs(a, a + cur.n - 1);
        draw();
        e.preventDefault();
      }
    });
    window.addEventListener('resize', () => { resize(); draw(); renderResults(); });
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
      if (!document.hidden) { tickSessions(); draw(); }
      checkSessAlerts();
    };

    RANGE_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxRange === range)));
    loadMark();
    loadPins();
    wireSetup();
    syncInd();
    buildSessions();
    tickSessions();
    wireSessAlerts();
    wireJournal();
    wireCheck();
    wireAlerts();
    SET_SIDE.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxSide === setup.side)));
    AL_DIR_BTNS.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fxAl === alertDir)));
    if (SHADE_BTN) SHADE_BTN.setAttribute('aria-pressed', String(shadeSessions));
    if (ZRESET) ZRESET.addEventListener('click', () => { resetZoom(); track('forex'); });
    if (ZIN) ZIN.addEventListener('click', () => { zoomBy(0.62); track('forex'); });
    if (ZOUT) ZOUT.addEventListener('click', () => { zoomBy(1.6); track('forex'); });
    syncSetupInputs();
    resize();
    setTool(tool);
    setColor(color);
    syncButtons();
    syncZoom();
    if (CLOCK) CLOCK.textContent = utcNow();
    window.setInterval(tickClock, 1000);
    renderSetup();
    renderCheck();
    renderAlerts();
    fillCmpPick();
    updateCmpMode();
    if (cmp) loadCmp(false);
    draw();
    setStatus('Loading the rates…');
    (async () => {
      await refreshAll();
      start();
    })();
  };

  if (document.body && document.body.dataset.page === 'forex') initForex();
})();
