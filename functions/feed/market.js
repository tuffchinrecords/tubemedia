/* /feed/market — the same live feed as /api/market, on a path a content blocker
   that keeps the browser away from /api/ paths leaves alone */
export { onRequestGet } from '../api/market.js';
