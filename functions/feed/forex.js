/* /feed/forex — the same live feed as /api/forex, on a path a content blocker
   that keeps the browser away from /api/ paths leaves alone */
export { onRequestGet } from '../api/forex.js';
