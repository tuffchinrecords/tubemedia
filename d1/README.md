# Email accounts on youtubemedia.com (Cloudflare D1)

The Love sign-up/sign-in and the media downloader's server routes run as Cloudflare Pages Functions.
Accounts need a D1 database bound to the Pages project. Until it is bound, the account routes answer 503.

Do these two steps once in the Cloudflare dashboard (done for youtubemedia.com: `tubemedia-accounts`
is created and bound as `DB` on Production):

1. **Create the database** — Storage & Databases → D1 → Create database, name it `tubemedia-accounts`.
2. **Bind it to the site** — Workers & Pages → the `tubemedia` project → Settings → Bindings → Add →
   D1 database → variable name `DB` → pick `tubemedia-accounts` → Save (set it for Production and Preview).

Then redeploy (any push, or Deployments → Retry deployment). The next open of
https://youtubemedia.com/love/app.html will show Create an account / Sign in, and the account and its
Love data stay saved across visits. The database starts empty: the site makes its tables itself on first
use (`d1/schema.sql` is the same set of tables, if you would rather run them by hand).

How it works: `functions/api/auth/*`, `functions/api/love/state.js` and the other `functions/api/love/*` routes
use the bound `DB`. Passwords are stored as PBKDF2-SHA256 hashes (100,000 iterations, random salt), never plain
text; sessions are random tokens stored as SHA-256 hashes in `sessions` with a 30-day HttpOnly cookie `tm_session`.
Love's likes, passes, blocks and chat messages live in `love_likes`, `love_passes`, `love_blocks` and
`love_messages` — the pages create those four tables on first use, so a database made before them keeps
working without running the schema again. The same routes also exist on the small Node preview server
(`server.mjs`), which keeps accounts in `data/accounts.json` instead — that file is temporary on the preview container.
