/* Web Push without payloads: VAPID signing and delivery to the browser push
   service (RFC 8030). The notification content is fetched by the service
   worker from /api/push?latest=1, so no payload encryption is needed and the
   whole thing runs on WebCrypto with no dependencies. Works in a Worker and in
   Node 22 (both expose the same global crypto). */

const enc = new TextEncoder();

export const b64u = (input) => {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : (input.buffer ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input));
  let s = '';
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const b64uFromText = (text) => b64u(enc.encode(text));
const b64uToBytes = (s) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
};

export const publicKeyOf = (jwk) => {
  const x = b64uToBytes(jwk.x);
  const y = b64uToBytes(jwk.y);
  const point = new Uint8Array(65);
  point[0] = 4;
  point.set(x, 1);
  point.set(y, 33);
  return b64u(point);
};

/* the server's own VAPID key pair, made once and kept in the store it is given */
export async function ensureKeys(store) {
  let jwk = null;
  try { jwk = await store.get('vapid'); } catch (err) { jwk = null; }
  if (jwk && jwk.d && jwk.x && jwk.y) return jwk;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  await store.set('vapid', jwk);
  return jwk;
}

/* the Authorization header for one push service endpoint */
export async function vapidAuth(jwk, endpoint) {
  let aud = '';
  try { aud = new URL(endpoint).origin; } catch (err) { aud = 'https://fcm.googleapis.com'; }
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const header = b64uFromText(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64uFromText(JSON.stringify({
    aud: aud,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: 'mailto:hello@youtubemedia.com'
  }));
  const data = enc.encode(header + '.' + claims);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, data);
  return 'vapid t=' + header + '.' + claims + '.' + b64u(sig) + ', k=' + publicKeyOf(jwk);
}

/* a push with no body: the service worker reads the newest story from the site */
export async function sendPush(subscription, jwk) {
  if (!subscription || !subscription.endpoint) return 0;
  const auth = await vapidAuth(jwk, subscription.endpoint);
  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      TTL: '3600',
      Urgency: 'normal',
      Authorization: auth
    }
  });
  return res.status;
}
