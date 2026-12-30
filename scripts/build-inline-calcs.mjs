/* Every money guide gets a small working calculator where it does its maths:
   one input and a range, computed in the browser by js/app.js from the same
   rate tables as the full tools. The block is plain markup with data
   attributes, so the app script builds the fields and the guide page stays
   readable without it.

   Idempotent: a block already on the page is replaced. Runs in the SEO
   workflow (seo.yml) after the pages are rebuilt, or by hand:
   `node scripts/build-inline-calcs.mjs` */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EARN = '../tools/earnings-calculator.html';
const DEALC = '../tools/sponsorship-calculator.html';
const ENG = '../tools/engagement-calculator.html';

/* only the guides whose subject is a number: a guide about invoices or taxes
   is left alone rather than given a calculator that does not answer it */
const GUIDES = {
  'guides/how-much-youtube-shorts-pay.html': { mode: 'earnings', platform: 'youtube', format: 'shorts', niche: 'entertainment', region: 'tier1', full: EARN },
  'guides/youtube-1-million-views-pay.html': { mode: 'earnings', platform: 'youtube', format: 'long', niche: 'entertainment', region: 'tier1', full: EARN },
  'guides/views-to-make-1000-a-month.html': { mode: 'earnings', platform: 'youtube', format: 'long', niche: 'entertainment', region: 'tier1', full: EARN },
  'guides/youtube-earnings-by-subscribers.html': { mode: 'earnings', platform: 'youtube', format: 'long', niche: 'entertainment', region: 'tier1', full: EARN },
  'guides/youtube-rpm-by-niche.html': { mode: 'earnings', platform: 'youtube', format: 'long', niche: 'entertainment', region: 'tier1', full: EARN },
  'guides/youtube-earnings-by-country.html': { mode: 'earnings', platform: 'youtube', format: 'long', niche: 'entertainment', region: 'tier1', full: EARN },
  'guides/creator-money-guide.html': { mode: 'earnings', platform: 'youtube', format: 'long', niche: 'entertainment', region: 'tier1', full: EARN },
  'guides/tiktok-creator-rewards-payout.html': { mode: 'earnings', platform: 'tiktok', full: EARN },
  'guides/tiktok-creator-rewards-eligibility.html': { mode: 'earnings', platform: 'tiktok', full: EARN },
  'guides/is-tiktok-creator-rewards-worth-it.html': { mode: 'earnings', platform: 'tiktok', full: EARN },
  'guides/instagram-brand-deal-rates.html': { mode: 'deal', platform: 'instagram', format: 'post', niche: 'entertainment', region: 'tier1', full: DEALC },
  'guides/instagram-story-pricing.html': { mode: 'deal', platform: 'instagram', format: 'story', niche: 'entertainment', region: 'tier1', full: DEALC },
  'guides/youtube-integration-pricing.html': { mode: 'deal', platform: 'youtube', format: 'integration', niche: 'entertainment', region: 'tier1', full: DEALC },
  'guides/tiktok-brand-deal-rates.html': { mode: 'deal', platform: 'tiktok', format: 'video', niche: 'entertainment', region: 'tier1', full: DEALC },
  'guides/brand-deal-rates-by-niche.html': { mode: 'deal', platform: 'youtube', format: 'dedicated', niche: 'entertainment', region: 'tier1', full: DEALC },
  'guides/good-engagement-rate.html': { mode: 'engagement', full: ENG }
};

const OLD = /[ \t]*<!-- inline-calc -->[\s\S]*?<!-- \/inline-calc -->\n?/;
let changed = 0;
for (const [rel, cfg] of Object.entries(GUIDES)) {
  const file = path.join(ROOT, rel);
  let html = '';
  try { html = await readFile(file, 'utf8'); } catch (err) { console.warn('[inline-calc] missing ' + rel); continue; }
  const before = html;
  html = html.replace(OLD, '');
  const m = html.match(/^([ \t]*)<div class="article">\r?\n/m);
  if (!m) { console.warn('[inline-calc] no article block in ' + rel); continue; }
  const indent = m[1] + '  ';
  const block = indent + '<!-- inline-calc -->\n' +
    indent + '<aside class="card inline-calc" data-inline-calc="' + cfg.mode + '"' +
    (cfg.platform ? ' data-platform="' + cfg.platform + '"' : '') +
    (cfg.format ? ' data-format="' + cfg.format + '"' : '') +
    (cfg.niche ? ' data-niche="' + cfg.niche + '"' : '') +
    (cfg.region ? ' data-region="' + cfg.region + '"' : '') +
    ' data-full="' + cfg.full + '">\n' +
    indent + '  <noscript><p class="form-note">Turn JavaScript on to use this calculator.</p></noscript>\n' +
    indent + '</aside>\n' +
    indent + '<!-- /inline-calc -->\n';
  html = html.replace(m[0], m[0] + block);
  if (html !== before) {
    await writeFile(file, html, 'utf8');
    changed += 1;
    console.log('[inline-calc] ' + rel + ' — ' + cfg.mode + (cfg.platform ? ' (' + cfg.platform + ')' : ''));
  }
}
console.log('[inline-calc] ' + changed + ' guide page(s) updated');
