/* Tube Media — uptime check. Fetches the live site, its calculators, its search
   index and its API the way a visitor would, and opens an issue on GitHub when
   one of them stops answering (closing it again once everything is back). No
   dependencies. Runs in the Uptime workflow (.github/workflows/uptime.yml) every
   15 minutes, or by hand:
   `GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo node scripts/uptime-check.mjs`

   The public domain sits behind Cloudflare's bot check, which answers runner
   IPs with a challenge page rather than the site: a 403/503 that is the
   challenge counts as reachable, and the pages.dev address carries the checks
   that read the page itself. */
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SITE = 'https://tubemedia.pages.dev';
const LIVE = 'https://youtubemedia.com';
const CHALLENGE = /just a moment|cf-chl|__cf_chl|challenge-platform/i;

const okPage = (res, body) => res.status === 200 && /<title[^>]*>[^<]+<\/title>/i.test(body) && !/Page not found/i.test(body);
const okJson = (res, body, data) => res.status === 200 && !!data && data.ok === true;

const CHECKS = [
  { name: 'Home page (youtubemedia.com)', url: LIVE + '/', challenge: true, ok: (res, body) => okPage(res, body) && /Tube Media/i.test(body) },
  { name: 'Home page (tubemedia.pages.dev)', url: SITE + '/', ok: (res, body) => okPage(res, body) && /Tube Media/i.test(body) },
  { name: 'Earnings calculator', url: SITE + '/tools/earnings-calculator', ok: (res, body) => okPage(res, body) && /calculator/i.test(body) },
  { name: 'Search page', url: SITE + '/search.html', ok: (res, body) => okPage(res, body) && /search/i.test(body) },
  { name: 'Search index', url: SITE + '/search-index.json', json: true, ok: (res, body, data) => res.status === 200 && !!data && Array.isArray(data.pages) && data.pages.length > 50 },
  { name: 'Presence API', url: SITE + '/api/presence', method: 'POST', body: { v: 'uptime-check' }, json: true, ok: okJson },
  { name: 'Artist poll API', url: SITE + '/api/vote', json: true, ok: okJson }
];

const results = [];
for (const c of CHECKS) {
  const started = Date.now();
  let pass = false;
  let note = '';
  try {
    const res = await fetch(c.url, {
      method: c.method || 'GET',
      headers: {
        'user-agent': UA,
        accept: c.json ? 'application/json' : 'text/html,application/xhtml+xml,*/*;q=0.8',
        ...(c.body ? { 'content-type': 'application/json' } : {})
      },
      body: c.body ? JSON.stringify(c.body) : undefined,
      redirect: 'follow',
      signal: AbortSignal.timeout(20000)
    });
    const body = await res.text();
    if (c.challenge && (res.status === 403 || res.status === 429 || res.status === 503) && CHALLENGE.test(body)) {
      pass = true;
      note = 'Cloudflare bot check — reachable, page not read';
    } else if (c.json) {
      let data = null;
      try { data = JSON.parse(body); } catch (err) { data = null; }
      pass = !!(c.ok(res, body, data));
      if (!pass) note = 'HTTP ' + res.status + (data ? ' — ' + JSON.stringify(data).slice(0, 120) : ' — not JSON');
    } else {
      pass = !!(c.ok(res, body));
      if (!pass) note = 'HTTP ' + res.status + ' — ' + body.replace(/\s+/g, ' ').slice(0, 100);
    }
  } catch (err) {
    note = err && (err.name === 'TimeoutError' || err.name === 'AbortError') ? 'no answer in 20 seconds' : String((err && err.message) || err);
  }
  const ms = Date.now() - started;
  results.push({ name: c.name, pass, note, ms });
  console.log((pass ? '[uptime] ok   ' : '[uptime] FAIL ') + c.name + ' (' + ms + ' ms)' + (note ? ' — ' + note : ''));
}

const failed = results.filter((r) => !r.pass);
const stamp = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const line = (r) => '- **' + r.name + '** — ' + (r.note || (r.pass ? 'ok (' + r.ms + ' ms)' : 'no answer'));
const summary = (arr) => arr.map(line).join('\n');
console.log('[uptime] ' + (results.length - failed.length) + ' of ' + results.length + ' checks passed');

const TOKEN = process.env.GITHUB_TOKEN || '';
const REPO = process.env.GITHUB_REPOSITORY || '';
if (!TOKEN || !REPO) {
  console.log('[uptime] no GITHUB_TOKEN / GITHUB_REPOSITORY — checking only');
  if (failed.length) process.exitCode = 1;
} else {
  const API = 'https://api.github.com';
  const gh = async (p, opts = {}) => {
    const res = await fetch(API + p, {
      ...opts,
      headers: {
        authorization: 'Bearer ' + TOKEN,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': UA,
        ...(opts.body ? { 'content-type': 'application/json' } : {})
      }
    });
    const text = await res.text();
    if (!res.ok) throw new Error('GitHub ' + res.status + ' on ' + p + ': ' + text.replace(/\s+/g, ' ').slice(0, 200));
    try { return text ? JSON.parse(text) : null; } catch (err) { return null; }
  };

  try {
    const listed = await gh('/repos/' + REPO + '/issues?state=open&labels=uptime&per_page=10');
    const open = (Array.isArray(listed) ? listed : []).find((i) => !i.pull_request) || null;

    if (failed.length) {
      const key = failed.map((r) => r.name).sort().join(' | ');
      const marker = '<!-- uptime:' + key + ' -->';
      const title = 'Site check failing: ' + failed[0].name + (failed.length > 1 ? ' (+' + (failed.length - 1) + ' more)' : '');
      if (!open) {
        await gh('/repos/' + REPO + '/issues', {
          method: 'POST',
          body: JSON.stringify({
            title,
            labels: ['uptime'],
            body: 'The uptime check failed at ' + stamp + '.\n\n' + summary(failed) + '\n\n' + marker
          })
        });
        console.log('[uptime] opened an issue: ' + title);
      } else if (String(open.body || '').indexOf(marker) < 0) {
        await gh('/repos/' + REPO + '/issues/' + open.number + '/comments', {
          method: 'POST',
          body: JSON.stringify({ body: 'Still failing at ' + stamp + '.\n\n' + summary(failed) + '\n\n' + marker })
        });
        console.log('[uptime] commented on issue #' + open.number);
      } else {
        console.log('[uptime] issue #' + open.number + ' already reports this');
      }
    } else if (open) {
      await gh('/repos/' + REPO + '/issues/' + open.number + '/comments', {
        method: 'POST',
        body: JSON.stringify({ body: 'All ' + results.length + ' checks passing again at ' + stamp + '.\n\n' + summary(results) })
      });
      await gh('/repos/' + REPO + '/issues/' + open.number, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
      console.log('[uptime] closed issue #' + open.number);
    }
  } catch (err) {
    console.warn('[uptime] could not report to GitHub: ' + String((err && err.message) || err));
  }
}
