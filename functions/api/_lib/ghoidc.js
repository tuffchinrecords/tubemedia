/* GitHub Actions OIDC tokens: a workflow in this repository can prove who it
   is with a short-lived token signed by GitHub, so alert sending works without
   keeping a shared secret in both GitHub and Cloudflare. The token is checked
   against GitHub's own published keys and the repository it was issued for.
   WebCrypto only, so it runs in a Worker and in Node 22. */

const ISSUER = 'https://token.actions.githubusercontent.com';
const AUDIENCE = 'tubemedia-push';
const REPO = 'tuffchinrecords/tubemedia';
const JWKS_URL = 'https://token.actions.githubusercontent.com/.well-known/jwks';

const enc = new TextEncoder();

const b64uToBytes = (s) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
};

const part = (text) => JSON.parse(new TextDecoder().decode(b64uToBytes(text)));

let cached = { at: 0, keys: [] };

const keys = async () => {
  if (cached.keys.length && Date.now() - cached.at < 3600 * 1000) return cached.keys;
  const res = await fetch(JWKS_URL, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error('JWKS HTTP ' + res.status);
  const data = await res.json();
  cached = { at: Date.now(), keys: Array.isArray(data.keys) ? data.keys : [] };
  return cached.keys;
};

/* true when the token is a live RS256 GitHub Actions token for this repo */
export async function verifyActionToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return false;
  let head = null;
  let claims = null;
  try {
    head = part(parts[0]);
    claims = part(parts[1]);
  } catch (err) {
    return false;
  }
  if (!head || head.alg !== 'RS256' || !head.kid) return false;
  if (!claims || claims.iss !== ISSUER) return false;
  const aud = claims.aud;
  const audOk = Array.isArray(aud) ? aud.indexOf(AUDIENCE) > -1 : aud === AUDIENCE;
  if (!audOk) return false;
  if (claims.repository !== REPO) return false;
  const now = Math.floor(Date.now() / 1000);
  if (!claims.exp || Number(claims.exp) < now - 30) return false;
  if (claims.nbf && Number(claims.nbf) > now + 30) return false;
  try {
    const list = await keys();
    const jwk = list.find((k) => k && k.kid === head.kid && k.kty === 'RSA');
    if (!jwk) return false;
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uToBytes(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
    return !!ok;
  } catch (err) {
    return false;
  }
}
