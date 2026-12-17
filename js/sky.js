/* Tube Media — Sky: live flight radar. No dependencies.
   Aircraft positions come from public ADS-B feeds through this site's own
   /api/flights route. Between fixes each plane is dead reckoned along its
   heading at its ground speed, its altitude follows its vertical rate, and
   the drawn position eases smoothly toward every new fix. The map itself
   (tiles, grid, night shade and rings) is drawn once into a cached layer
   so the animation stays light and never freezes. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const D2R = Math.PI / 180;
  const rad = (d) => d * D2R;
  const track = (tool) => {
    if (typeof window.gtag === 'function') {
      try { window.gtag('event', 'tool_use', { tool: tool, page_path: location.pathname }); } catch (e) { /* ignore */ }
    }
  };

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
      lat: 17.98, lon: -76.80, z: 5.4, zoom: 5.4,
      placeName: 'Kingston, Jamaica', placeLat: 17.98, placeLon: -76.80,
      aircraft: [], source: '', updated: 0, sel: '', hover: '',
      countdown: 0, busy: false, error: '', route: null, stale: false
    };
    const trails = {};
    const views = new Map();
    const routeCache = new Map();
    let routeTried = '';
    let W = 0, H = 0, running = false, raf = 0, lastT = 0, lastDraw = 0, dirty = true, fetchTimer = 0;
    let frame = 0;
    const markers = [];
    const tiles = new Map();
    const labels = new Map();
    const TILE = 256;
    const vel = { wx: 0, wy: 0 };
    /* the map layer is cached offscreen: it is only redrawn when the view changes */
    const base = document.createElement('canvas');
    const bctx = base.getContext ? base.getContext('2d') : null;
    let dpr = 1, baseDirty = true, lastCam = '', lastNight = -1;

    const resize = () => {
      W = stage.clientWidth || 320;
      H = stage.clientHeight || Math.round(W * 0.72);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bctx) {
        base.width = canvas.width;
        base.height = canvas.height;
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      dirty = true;
      baseDirty = true;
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

    const altColor = (alt, ground) => {
      if (ground) return '#9c9cb0';
      const v = Number(alt) || 0;
      if (v >= 35000) return '#ff2e88';
      if (v >= 25000) return '#ffe64d';
      if (v >= 10000) return '#c8ff2e';
      return '#19e7ff';
    };

    const wind = (trackDeg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((trackDeg % 360) + 360) % 360) / 45) % 8];

    const nmPerPx = () => 60 * Math.max(0.15, Math.cos(rad(state.lat))) * 360 / worldSize();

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

    /* dead reckoning along a great circle at ground speed, for at most 25 seconds */
    const advance = (a, sec) => {
      const lat0 = clamp(Number(a.lat), -85, 85);
      const lon0 = Number(a.lon);
      const kt = Number(a.gs) || 0;
      if (!kt || a.ground || !Number.isFinite(lat0) || !Number.isFinite(lon0)) return { lat: lat0, lon: lon0 };
      const nm = kt * Math.max(0, sec) / 3600;
      return destPoint(lat0, lon0, Number(a.track) || 0, nm);
    };

    /* where the aircraft should be now: its last fix, dead reckoned along its
       heading, with its altitude following its vertical rate */
    const targetOf = (a, now) => {
      const sec = Math.min(25, Math.max(0, (now - (Number(a.t) || now)) / 1000));
      const p = advance(a, sec);
      const alt0 = Number(a.alt);
      const alt = a.ground ? 0 : clamp((Number.isFinite(alt0) ? alt0 : 0) + (Number(a.vrate) || 0) * sec / 60, 0, 62000);
      return { lat: p.lat, lon: p.lon, alt: alt, track: (((Number(a.track) || 0) % 360) + 360) % 360 };
    };

    /* ease each drawn aircraft toward its target so new fixes never make planes jump */
    const easeViews = (now, dt) => {
      const k = Math.min(1, dt * 2.2);
      for (let i = 0; i < state.aircraft.length; i += 1) {
        const a = state.aircraft[i];
        const tgt = targetOf(a, now);
        const v = views.get(a.id);
        if (!v) { views.set(a.id, tgt); continue; }
        if (k <= 0) continue;
        const dLon = ((tgt.lon - v.lon + 540) % 360) - 180;
        const dTr = ((tgt.track - v.track + 540) % 360) - 180;
        v.lat += (tgt.lat - v.lat) * k;
        v.lon = ((v.lon + dLon * k + 540) % 360) - 180;
        v.alt += (tgt.alt - v.alt) * k;
        v.track = ((v.track + dTr * k) % 360 + 360) % 360;
      }
    };

    const viewAt = (a) => {
      const v = views.get(a.id);
      if (v) return v;
      const t = targetOf(a, Date.now());
      views.set(a.id, t);
      return t;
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
      if (COUNT) COUNT.textContent = n ? n + ' aircraft' : 'No aircraft in range';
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
      const stamp = p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
      const names = { 'adsb.lol': 'adsb.lol', 'airplanes.live': 'airplanes.live', 'adsb.fi': 'adsb.fi', opensky: 'OpenSky Network' };
      const src = names[state.source] || 'adsb.lol';
      const tail = ' · within ' + Math.round(Math.min(250, radiusOf())) + ' nm · routes from adsbdb.com';
      STATUS.textContent = state.stale
        ? 'Saved snapshot from ' + stamp + ' — the live feeds are not answering right now' + tail
        : 'Live · ' + src + ' · updated ' + stamp + tail;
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
      const pos = viewAt(a);
      const now = Date.now();
      const dnm = nmBetween(state.lat, state.lon, pos.lat, pos.lon);
      const brg = bearing(state.lat, state.lon, pos.lat, pos.lon);
      const age = Math.max(0, Math.round((now - (Number(a.t) || now)) / 1000));
      const vr = Number(a.vrate) || 0;
      const gs = Number(a.gs) || 0;
      const rt = state.route;
      const cs = String(a.callsign || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      let routeText = '—';
      if (rt && rt.o && rt.d) routeText = rt.o.iata + ' → ' + rt.d.iata + ' · ' + rt.o.city + ', ' + rt.o.country + ' → ' + rt.d.city + ', ' + rt.d.country;
      else if (cs && routeTried !== cs) routeText = 'Looking up…';
      else if (cs) routeText = 'Not in the public callsign database';
      const ahead = gs > 30 ? destPoint(pos.lat, pos.lon, pos.track || 0, gs * 8 / 60) : null;
      const rows = [
        ['Altitude', a.ground ? 'On the ground' : Math.round(pos.alt).toLocaleString('en-US') + ' ft · FL' + String(Math.round(pos.alt / 100)).padStart(3, '0')],
        ['Trend', Math.abs(vr) < 50 ? 'Level' : (vr > 0 ? 'Climbing ' : 'Descending ') + Math.abs(Math.round(vr)).toLocaleString('en-US') + ' ft/min'],
        ['Ground speed', Math.round(gs) + ' kt · ' + Math.round(gs * 1.852) + ' km/h'],
        ['Heading', Math.round(pos.track || 0) + '° ' + wind(pos.track || 0)],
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
          if ((res.ok || (data && data.stale)) && data && Array.isArray(data.aircraft)) {
            const now = Date.now();
            const fixTime = Number(data.updated) || now;
            const seen = new Set();
            data.aircraft.forEach((a) => {
              seen.add(a.id);
              const prev = old.get(a.id);
              if (prev && Number.isFinite(Number(prev.lat))) {
                const tr = trails[a.id] || (trails[a.id] = []);
                tr.push({ lat: Number(prev.lat), lon: Number(prev.lon) });
                if (tr.length > 14) tr.shift();
              }
              /* for a stale snapshot the fix time is older, so the age shows it */
              a.t = fixTime;
            });
            Object.keys(trails).forEach((id) => { if (!seen.has(id)) delete trails[id]; });
            views.forEach((v, id) => { if (!seen.has(id)) views.delete(id); });
            state.aircraft = data.aircraft;
            state.source = data.source || 'feed';
            state.updated = fixTime;
            state.stale = !!data.stale;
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
        const now = Date.now();
        if (state.aircraft.length && state.updated && now - state.updated < 300000) {
          /* keep the last fixes on the map for a few minutes, and say plainly they are not live */
          const d = new Date(state.updated);
          const p2 = (x) => String(x).padStart(2, '0');
          const stamp = p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
          state.stale = true;
          state.error = 'The live flight feeds are not answering right now — showing the last fixes from ' + stamp + ' and trying again shortly.';
        } else {
          state.aircraft = [];
          state.updated = 0;
          state.stale = false;
          Object.keys(trails).forEach((id) => { delete trails[id]; });
          views.clear();
          state.error = message || 'The live flight feeds are not answering right now — trying again shortly.';
        }
      }
      state.busy = false;
      state.countdown = state.error ? 10 : 6;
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
      img.decoding = 'async';
      img.onload = () => { t.ok = true; dirty = true; baseDirty = true; };
      img.src = url;
      tiles.set(url, t);
      return t;
    };

    const drawTiles = (g) => {
      const z = state.z;
      const zInt = clamp(Math.round(z), 1, 8);
      const tilePx = TILE * Math.pow(2, z - zInt);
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
          g.drawImage(t.img, dx, dy, tilePx + 0.5, tilePx + 0.5);
        }
      }
      if (tiles.size > 260) {
        tiles.forEach((v, k) => {
          if (frame - v.used > 90) tiles.delete(k);
        });
      }
    };

    /* a faint lat/lon grid, with degrees along the top and left edges */
    const drawGraticule = (g) => {
      const step = state.z >= 6.5 ? 1 : state.z >= 5 ? 2 : state.z >= 3.6 ? 5 : 10;
      const nw = unp(lonX(state.lon) - W / 2, latY(state.lat) - H / 2);
      const se = unp(lonX(state.lon) + W / 2, latY(state.lat) + H / 2);
      g.strokeStyle = 'rgba(200,215,240,.075)';
      g.lineWidth = 1;
      g.beginPath();
      const lonStart = Math.floor(nw.lon / step) * step;
      for (let lon = lonStart; lon <= se.lon + step; lon += step) {
        const x = W / 2 + lonX(lon) - lonX(state.lon);
        g.moveTo(x, 0);
        g.lineTo(x, H);
      }
      const latStart = Math.floor(se.lat / step) * step;
      for (let lat = latStart; lat <= nw.lat + step; lat += step) {
        const y = H / 2 + latY(lat) - latY(state.lat);
        g.moveTo(0, y);
        g.lineTo(W, y);
      }
      g.stroke();

      g.font = '600 9px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      g.fillStyle = 'rgba(200,215,240,.45)';
      g.textAlign = 'left';
      const lbl = (v, pos, neg) => (v === 0 ? '0°' : Math.abs(v) + '°' + (v > 0 ? pos : neg));
      for (let lon = lonStart; lon <= se.lon + step; lon += step) {
        const x = W / 2 + lonX(lon) - lonX(state.lon);
        if (x > 8 && x < W - 40) g.fillText(lbl(Math.round(lon), 'E', 'W'), x + 3, 13);
      }
      for (let lat = latStart; lat <= nw.lat + step; lat += step) {
        const y = H / 2 + latY(lat) - latY(state.lat);
        if (y > 26 && y < H - 18) g.fillText(lbl(Math.round(lat), 'N', 'S'), 6, y - 4);
      }
    };

    /* the night side of the Earth right now, worked from the sun's declination
       and the subsolar longitude — a subtle shade, not a forecast */
    const drawNight = (g, now) => {
      try {
        const jd = now / 86400000 + 2440587.5;
        const d = jd - 2451545.0;
        const L = 280.46 + 0.9856474 * d;
        const ma = rad(357.528 + 0.9856003 * d);
        const lam = rad(L + 1.915 * Math.sin(ma) + 0.02 * Math.sin(2 * ma));
        const eps = rad(23.439 - 0.0000004 * d);
        const dec = Math.asin(Math.sin(eps) * Math.sin(lam)) / D2R;
        const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) / D2R;
        const gmst = ((280.46061837 + 360.98564736629 * d) % 360 + 360) % 360;
        const sunLon = ((ra - gmst + 540) % 360) - 180;
        const td = Math.tan(rad(dec));
        if (!Number.isFinite(td) || Math.abs(td) < 0.02) return;
        const ws = worldSize();
        const pts = [];
        for (let lon = -180; lon <= 180; lon += 3) {
          const Hh = rad(lon - sunLon);
          const lat = clamp(Math.atan(-Math.cos(Hh) / td) / D2R, -85, 85);
          pts.push({ lat: lat, lon: lon });
        }
        const yEdge = H / 2 + latY(dec >= 0 ? -85 : 85) - latY(state.lat);
        g.fillStyle = 'rgba(6,12,34,.3)';
        for (let k = -1; k <= 1; k += 1) {
          const off = k * ws;
          g.beginPath();
          for (let i = 0; i < pts.length; i += 1) {
            const x = W / 2 + lonX(pts[i].lon) - lonX(state.lon) + off;
            const y = H / 2 + latY(pts[i].lat) - latY(state.lat);
            if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
          }
          g.lineTo(W / 2 + lonX(180) - lonX(state.lon) + off, yEdge);
          g.lineTo(W / 2 + lonX(-180) - lonX(state.lon) + off, yEdge);
          g.closePath();
          g.fill();
        }
      } catch (e) { /* the night shade is optional */ }
    };

    const drawVignette = (g) => {
      const r = Math.max(W, H) * 0.72;
      const v = g.createRadialGradient(W / 2, H / 2, r * 0.55, W / 2, H / 2, r * 1.25);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,.34)');
      g.fillStyle = v;
      g.fillRect(0, 0, W, H);
    };

    /* the place you picked: a small marker and its name, at its true position */
    const drawPlace = (g) => {
      if (!Number.isFinite(state.placeLat) || !Number.isFinite(state.placeLon)) return;
      const p = screenOf(state.placeLat, state.placeLon);
      if (p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > H + 40) return;
      g.strokeStyle = 'rgba(200,255,46,.62)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      g.moveTo(p.x, p.y - 10);
      g.lineTo(p.x, p.y - 5.5);
      g.moveTo(p.x, p.y + 5.5);
      g.lineTo(p.x, p.y + 10);
      g.moveTo(p.x - 10, p.y);
      g.lineTo(p.x - 5.5, p.y);
      g.moveTo(p.x + 5.5, p.y);
      g.lineTo(p.x + 10, p.y);
      g.stroke();
      if (state.placeName) {
        g.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        g.textAlign = 'center';
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(5,6,10,.85)';
        g.strokeText(state.placeName, p.x, p.y + 24);
        g.fillStyle = 'rgba(200,255,46,.9)';
        g.fillText(state.placeName, p.x, p.y + 24);
        g.textAlign = 'left';
      }
    };

    /* range rings: the outer ring is the feed's radius, with a half-way ring,
       a compass rose and its distance written on the ring */
    const drawRings = (g) => {
      const rng = Math.min(250, radiusOf());
      const npix = Math.max(0.01, nmPerPx());
      const R = rng / npix;
      const cx = W / 2, cy = H / 2;
      const font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

      /* the half-way ring */
      g.strokeStyle = 'rgba(200,255,46,.16)';
      g.lineWidth = 1;
      g.setLineDash([3, 7]);
      g.beginPath();
      g.arc(cx, cy, R * 0.5, 0, Math.PI * 2);
      g.stroke();

      /* the outer ring and its ticks */
      g.strokeStyle = 'rgba(200,255,46,.34)';
      g.lineWidth = 1.4;
      g.setLineDash([6, 6]);
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = 'rgba(200,255,46,.4)';
      g.lineWidth = 1.2;
      g.beginPath();
      for (let deg = 0; deg < 360; deg += 15) {
        const a = rad(deg);
        const len = deg % 45 === 0 ? 8 : 4;
        g.moveTo(cx + Math.cos(a) * (R - len), cy + Math.sin(a) * (R - len));
        g.lineTo(cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len));
      }
      g.stroke();

      g.font = font;
      g.textAlign = 'center';
      g.fillStyle = 'rgba(200,255,46,.78)';
      g.fillText('N', cx, Math.max(14, cy - R + 20));
      g.fillText('S', cx, Math.min(H - 10, cy + R - 30));
      g.fillText('E', Math.min(W - 14, cx + R - 18), cy + 4);
      g.fillText('W', Math.max(14, cx - R + 18), cy + 4);

      /* the ring's distance on the ring itself, up-left where it does not cover a plane */
      g.font = '600 9px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      g.fillStyle = 'rgba(200,255,46,.62)';
      g.textAlign = 'right';
      const la = rad(-140);
      g.fillText(Math.round(rng) + ' nm', cx + Math.cos(la) * R - 6, cy + Math.sin(la) * R - 4);
      g.fillStyle = 'rgba(200,255,46,.4)';
      g.fillText(Math.round(rng / 2) + ' nm', cx + Math.cos(la) * R * 0.5 - 6, cy + Math.sin(la) * R * 0.5 - 4);
      g.textAlign = 'left';
    };

    /* everything that only changes with the view goes into the cached layer */
    const renderBase = (now) => {
      if (!bctx) return;
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.fillStyle = '#05060a';
      bctx.fillRect(0, 0, W, H);
      drawTiles(bctx);
      drawGraticule(bctx);
      drawNight(bctx, now);
      drawVignette(bctx);
      drawRings(bctx);
      drawPlace(bctx);
    };

    const drawPlane = (x, y, trackDeg, color, size, sel) => {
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
      /* a soft shadow so the plane sits above the map */
      ctx.save();
      ctx.translate(size * 0.16, size * 0.18);
      shape();
      ctx.fillStyle = 'rgba(0,0,0,.4)';
      ctx.fill();
      ctx.restore();
      if (sel) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 16;
      }
      shape();
      ctx.strokeStyle = 'rgba(0,0,0,.8)';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fill();
      if (sel) {
        ctx.shadowBlur = 0;
        /* a lighter nose so the heading reads at a glance */
        ctx.beginPath();
        ctx.moveTo(0, -size * 0.92);
        ctx.lineTo(size * 0.14, -size * 0.24);
        ctx.lineTo(-size * 0.14, -size * 0.24);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        ctx.fill();
      }
      ctx.restore();
    };

    const draw = (t) => {
      raf = 0;
      if (!running || document.hidden) return;
      raf = window.requestAnimationFrame(draw);
      /* at most 30 frames a second: phones stay cool and the map stays smooth */
      if (t - lastDraw < 31) return;
      const dt = lastT ? Math.min(0.12, (t - lastT) / 1000) : 0.016;
      lastT = t;
      lastDraw = t;
      frame += 1;
      const now = Date.now();
      const rng = Math.min(250, radiusOf());

      /* ease the zoom toward the target and coast to a stop after a drag */
      const dz = state.zoom - state.z;
      if (Math.abs(dz) > 0.002) { state.z += dz * Math.min(1, dt * 10); dirty = true; }
      else if (dz) { state.z = state.zoom; dirty = true; }
      if (!drag && (Math.abs(vel.wx) > 0.06 || Math.abs(vel.wy) > 0.06)) {
        const c = unp(lonX(state.lon) - vel.wx, latY(state.lat) - vel.wy);
        state.lat = clamp(c.lat, -80, 80);
        state.lon = c.lon;
        const k = Math.pow(0.93, dt * 60);
        vel.wx *= k;
        vel.wy *= k;
        dirty = true;
        if (Math.abs(vel.wx) < 0.06 && Math.abs(vel.wy) < 0.06) {
          vel.wx = 0;
          vel.wy = 0;
          scheduleFetch(350);
        }
      }

      const npix = nmPerPx();

      /* the cached map layer: rebuild only when the view, a tile or the night shade changes */
      const cam = state.lat.toFixed(6) + ',' + state.lon.toFixed(6) + ',' + state.z.toFixed(4);
      const nightSlot = Math.floor(now / 120000);
      if (cam !== lastCam) { lastCam = cam; baseDirty = true; }
      if (nightSlot !== lastNight) { lastNight = nightSlot; baseDirty = true; }
      if (bctx) {
        if (baseDirty) { renderBase(now); baseDirty = false; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(base, 0, 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      } else {
        ctx.fillStyle = '#05060a';
        ctx.fillRect(0, 0, W, H);
        drawTiles(ctx);
        drawGraticule(ctx);
        drawNight(ctx, now);
        drawVignette(ctx);
        drawRings(ctx);
        drawPlace(ctx);
      }

      /* move every aircraft smoothly toward where its fix says it is now */
      easeViews(now, dt);

      /* trails: the path each aircraft has flown between fixes, fading toward the tail */
      Object.keys(trails).forEach((id) => {
        const tr = trails[id];
        if (!tr || tr.length < 2) return;
        const isSel = id === state.sel;
        const n = tr.length;
        for (let i = 1; i < n; i += 1) {
          const a0 = screenOf(tr[i - 1].lat, tr[i - 1].lon);
          const a1 = screenOf(tr[i].lat, tr[i].lon);
          const f = i / n;
          ctx.strokeStyle = isSel ? 'rgba(200,255,46,' + (0.16 + 0.6 * f).toFixed(3) + ')' : 'rgba(220,232,255,' + (0.04 + 0.16 * f).toFixed(3) + ')';
          ctx.lineWidth = isSel ? 2 : 1.1;
          ctx.beginPath();
          ctx.moveTo(a0.x, a0.y);
          ctx.lineTo(a1.x, a1.y);
          ctx.stroke();
        }
      });

      /* the selected flight's route: origin, destination and the great-circle path */
      const rt = state.route;
      if (rt && rt.o && rt.d && Number.isFinite(rt.o.lat) && Number.isFinite(rt.d.lat)) {
        const path = () => {
          ctx.beginPath();
          for (let k = 0; k <= 80; k += 1) {
            const g = gcPoint(rt.o.lat, rt.o.lon, rt.d.lat, rt.d.lon, k / 80);
            const q = screenOf(g.lat, g.lon);
            if (k === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
          }
        };
        ctx.strokeStyle = 'rgba(25,231,255,.16)';
        ctx.lineWidth = 4;
        path();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(25,231,255,.55)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 6]);
        path();
        ctx.stroke();
        ctx.setLineDash([]);
        [rt.o, rt.d].forEach((ap) => {
          const q = screenOf(ap.lat, ap.lon);
          ctx.fillStyle = 'rgba(25,231,255,.2)';
          ctx.beginPath();
          ctx.arc(q.x, q.y, 9, 0, Math.PI * 2);
          ctx.fill();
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
          ctx.fillText(ap.iata || ap.icao || '', q.x, q.y - 11);
        });
      }

      markers.length = 0;
      const labelReqs = [];
      const z = state.z;
      let selA = null;
      let selPos = null;
      for (let i = 0; i < state.aircraft.length; i += 1) {
        const a = state.aircraft[i];
        if (now - (Number(a.t) || now) > 90000) continue;
        const v = views.get(a.id);
        if (!v) continue;
        if (!Number.isFinite(v.lat) || !Number.isFinite(v.lon)) continue;
        const p = screenOf(v.lat, v.lon);
        if (p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) continue;
        const sel = a.id === state.sel;
        if (sel) { selA = a; selPos = p; }
        const col = altColor(v.alt, a.ground);
        const size = sel ? 8.6 : clamp(4.4 + (z - 4) * 0.9, 4.4, 8.6);
        /* a short heading line: two minutes of flight at this ground speed */
        const hd = rad(v.track || 0);
        const len = Math.min(34, ((Number(a.gs) || 0) * 2 / 60) / Math.max(0.05, npix));
        ctx.strokeStyle = sel ? 'rgba(200,255,46,.85)' : 'rgba(220,232,255,.35)';
        ctx.lineWidth = sel ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.sin(hd) * len, p.y - Math.cos(hd) * len);
        ctx.stroke();
        if (sel) {
          const pulse = 13 + 2.5 * Math.sin(now / 320);
          ctx.strokeStyle = 'rgba(200,255,46,.28)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, pulse + 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(200,255,46,.95)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
          ctx.stroke();
        }
        drawPlane(p.x, p.y, v.track || 0, col, size, sel);
        if (a.callsign && !sel && z >= 6.4) {
          labelReqs.push({ text: a.callsign, x: p.x + 11, y: p.y - 10, c: 'rgba(230,238,252,.85)', d: v.alt || 0 });
        }
        markers.push({ id: a.id, x: p.x, y: p.y, lat: v.lat, lon: v.lon });
      }

      /* the selected aircraft's path ahead: 8 minutes along its heading */
      if (selA && selPos) {
        const selV = views.get(selA.id);
        const gs = Number(selA.gs) || 0;
        if (selV && !selA.ground && gs > 30) {
          const ahead = destPoint(selV.lat, selV.lon, selV.track || 0, gs * 8 / 60);
          ctx.strokeStyle = 'rgba(200,255,46,.6)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 6]);
          ctx.beginPath();
          for (let k = 0; k <= 32; k += 1) {
            const g = gcPoint(selV.lat, selV.lon, ahead.lat, ahead.lon, k / 32);
            const q = screenOf(g.lat, g.lon);
            if (k === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          const ep = screenOf(ahead.lat, ahead.lon);
          ctx.fillStyle = 'rgba(200,255,46,.9)';
          ctx.beginPath();
          ctx.arc(ep.x, ep.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      /* callsign labels, far to near, without overlaps */
      const placed = [];
      ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textAlign = 'left';
      const textW = (text) => {
        const w = labels.get(text);
        if (w != null) return w;
        const m = ctx.measureText(text).width;
        if (labels.size > 1200) labels.clear();
        labels.set(text, m);
        return m;
      };
      const put = (L) => {
        const w = textW(L.text);
        const box = { x0: L.x - 3, x1: L.x + w + 3, y0: L.y - 10, y1: L.y + 3 };
        for (let i = 0; i < placed.length; i += 1) {
          const q = placed[i];
          if (box.x0 < q.x1 && box.x1 > q.x0 && box.y0 < q.y1 && box.y1 > q.y0) return;
        }
        placed.push(box);
        ctx.fillStyle = L.c;
        ctx.fillText(L.text, L.x, L.y);
      };
      labelReqs.sort((a, c) => c.d - a.d).forEach(put);

      /* the selected plane's tag: callsign, flight level and ground speed */
      if (selA && selPos) {
        const a = selA;
        const selV = views.get(a.id);
        const gs = Number(a.gs) || 0;
        const alt = selV ? selV.alt : Number(a.alt) || 0;
        const l1 = String(a.callsign || a.id || 'Aircraft');
        const l2 = a.ground ? 'On the ground' : 'FL' + String(Math.round(alt / 100)).padStart(3, '0') + ' · ' + Math.round(gs) + ' kt';
        ctx.font = '700 11px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        const w1 = ctx.measureText(l1).width;
        ctx.font = '600 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        const w2 = ctx.measureText(l2).width;
        const tw = Math.max(w1, w2) + 16;
        const th = 36;
        let bx = selPos.x + 18;
        let by = selPos.y - th - 12;
        if (bx + tw > W - 6) bx = selPos.x - tw - 18;
        if (by < 6) by = selPos.y + 18;
        bx = clamp(bx, 6, Math.max(6, W - tw - 6));
        by = clamp(by, 6, Math.max(6, H - th - 6));
        ctx.fillStyle = 'rgba(8,10,16,.9)';
        ctx.strokeStyle = 'rgba(200,255,46,.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, tw, th, 8); else ctx.rect(bx, by, tw, th);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.font = '700 11px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillStyle = '#c8ff2e';
        ctx.fillText(l1, bx + 8, by + 15);
        ctx.font = '600 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillStyle = 'rgba(240,244,255,.9)';
        ctx.fillText(l2, bx + 8, by + 28);
      }

      /* scale bar in nautical miles, worked from the map centre's latitude */
      const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500];
      let pickNm = steps[0];
      steps.forEach((s) => { if (Math.abs(s / npix - 84) < Math.abs(pickNm / npix - 84)) pickNm = s; });
      const barW = pickNm / npix;
      const bx = 14, by = H - 22;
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

      /* range and the map credit */
      ctx.font = '600 10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(200,255,46,.7)';
      ctx.fillText('Radius ' + Math.round(rng) + ' nm', W - 6, 14);
      ctx.font = '10px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
      ctx.fillStyle = 'rgba(246,243,236,.5)';
      ctx.fillText('© Esri, HERE, Garmin, OSM', W - 6, H - 8);
    };

    const start = () => {
      if (running || document.hidden) return;
      running = true;
      lastT = 0;
      lastDraw = 0;
      if (!raf) raf = window.requestAnimationFrame(draw);
    };
    const stop = () => {
      running = false;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };

    /* drag to pan (with a little coast), pinch or scroll to zoom */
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
      vel.wx = 0;
      vel.wy = 0;
      if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0 };
      if (pointers.size === 2) {
        const a = Array.from(pointers.values());
        pinchDist = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        pinch0 = state.zoom;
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
        if (pinchDist > 0) state.zoom = clamp(pinch0 + Math.log2(Math.max(d, 24) / pinchDist), 1.2, 9);
        dirty = true;
        return;
      }
      if (!drag) return;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      const c = unp(lonX(state.lon) - dx, latY(state.lat) - dy);
      state.lat = clamp(c.lat, -80, 80);
      state.lon = c.lon;
      vel.wx = dx;
      vel.wy = dy;
      dirty = true;
    });
    const endPointer = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      if (pointers.size === 0 && drag) {
        const tap = drag.moved < 10;
        drag = null;
        if (tap) {
          vel.wx = 0;
          vel.wy = 0;
          const rect = canvas.getBoundingClientRect();
          tapAt(e.clientX - rect.left, e.clientY - rect.top);
        } else if (Math.abs(vel.wx) < 0.4 && Math.abs(vel.wy) < 0.4) {
          vel.wx = 0;
          vel.wy = 0;
          scheduleFetch(400);
        }
      } else if (pointers.size < 2) {
        scheduleFetch(600);
      }
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      state.zoom = clamp(state.zoom + (e.deltaY > 0 ? -0.3 : 0.3), 1.2, 9);
      dirty = true;
      scheduleFetch(700);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { state.lon -= 1.5; e.preventDefault(); }
      else if (e.key === 'ArrowRight') { state.lon += 1.5; e.preventDefault(); }
      else if (e.key === 'ArrowUp') { state.lat = clamp(state.lat + 1, -80, 80); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { state.lat = clamp(state.lat - 1, -80, 80); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') { state.zoom = clamp(state.zoom + 0.4, 1.2, 9); e.preventDefault(); }
      else if (e.key === '-') { state.zoom = clamp(state.zoom - 0.4, 1.2, 9); e.preventDefault(); }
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
        state.placeLat = p[2];
        state.placeLon = p[3];
        state.placeName = p[1];
        state.zoom = zFor(p[4]);
        state.sel = '';
        state.error = '';
        vel.wx = 0;
        vel.wy = 0;
        showDetail();
        setStatus();
        dirty = true;
        baseDirty = true;
        track('flight-radar');
        scheduleFetch(0);
      });
    }
    if (ZIN) ZIN.addEventListener('click', () => { state.zoom = clamp(state.zoom + 0.5, 1.2, 9); dirty = true; scheduleFetch(700); });
    if (ZOUT) ZOUT.addEventListener('click', () => { state.zoom = clamp(state.zoom - 0.5, 1.2, 9); dirty = true; scheduleFetch(700); });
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
          state.placeLat = state.lat;
          state.placeLon = state.lon;
          state.placeName = 'Your location';
          state.zoom = zFor(120);
          state.sel = '';
          showDetail();
          dirty = true;
          baseDirty = true;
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
      /* keep counting even after an error, so the radar always tries again */
      state.countdown -= 1;
      if (state.countdown <= 0) {
        NEXT.textContent = 'Refreshing…';
        load();
      } else {
        NEXT.textContent = (state.error ? 'Trying again in ' : 'Refresh in ') + state.countdown + 's';
      }
    };

    resize();
    state.z = zFor(150);
    state.zoom = state.z;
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
      else { start(); scheduleFetch(0); }
    });
    window.setInterval(tick, 1000);
    scheduleFetch(0);
    start();
  };

  const page = document.body ? (document.body.dataset.page || '') : '';
  if (page === 'sky-radar') initRadar();
})();
