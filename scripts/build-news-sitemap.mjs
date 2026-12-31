/* Google News sitemap: every Tube Media story page published in the last two
   days, from the creator news wire and the dancehall timeline. Both hourly and
   4-hourly refreshers run this after their own pass, so the file always lists
   whatever the newest stories are. No dependencies.

   Runs from GitHub Actions (news.yml and dancehall.yml) or by hand with
   `node scripts/build-news-sitemap.mjs`. */
import { readFile, writeFile } from 'node:fs/promises';

const SITE = 'https://youtubemedia.com';
const TWO_DAYS = 48 * 3600 * 1000;
const esc = (s) => String(s || '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const cutoff = Date.now() - TWO_DAYS;
const rows = new Map();

const collect = async (file, base) => {
  let data;
  try { data = JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8')); } catch (err) { return; }
  for (const it of data.items || []) {
    if (!it || !it.post || !it.title) continue;
    const when = Date.parse(it.date);
    if (!Number.isFinite(when) || when < cutoff) continue;
    const post = String(it.post).replace(/^posts\//, '').replace(/^\/+/, '');
    if (!/^[a-z0-9-]+\.html$/i.test(post)) continue;
    /* the clean address Cloudflare Pages serves the story page at */
    const url = SITE + base + post.replace(/\.html$/i, '');
    if (!rows.has(url)) rows.set(url, { url, when, title: String(it.title).replace(/\s+/g, ' ').trim() });
  }
};

await collect('news.json', '/news/posts/');
await collect('dancehall.json', '/dancehall/posts/');

const list = Array.from(rows.values()).sort((a, b) => b.when - a.when).slice(0, 1000);
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${list.map((r) => `  <url>
    <loc>${esc(r.url)}</loc>
    <news:news>
      <news:publication>
        <news:name>Tube Media</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${new Date(r.when).toISOString()}</news:publication_date>
      <news:title>${esc(r.title)}</news:title>
    </news:news>
  </url>`).join('\n')}
</urlset>
`;

const dest = new URL('../news-sitemap.xml', import.meta.url);
let old = '';
try { old = await readFile(dest, 'utf8'); } catch (err) { old = ''; }
if (old !== xml) {
  await writeFile(dest, xml, 'utf8');
  console.log('[news-sitemap] wrote ' + list.length + ' story address(es)');
} else {
  console.log('[news-sitemap] unchanged (' + list.length + ' stories in the last 48 hours)');
}
