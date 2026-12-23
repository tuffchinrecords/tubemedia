#!/usr/bin/env node
/* ============================================================
   Tube Media — dancehall timeline social poster.
   Posts the newest timeline entry to whichever social accounts have their
   credentials set as GitHub Actions secrets, and every third post features
   a TuffChin Records video from the promo rotation. Platforms without
   credentials are skipped, so the job can run before the accounts are wired.
   No dependencies. Runs in GitHub Actions (.github/workflows/dancehall.yml).

   Secrets it reads (any subset):
     X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET
     FACEBOOK_PAGE_ID, FACEBOOK_PAGE_TOKEN
     TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
     DISCORD_WEBHOOK_URL
     SOCIAL_WEBHOOK_URL           (Zapier / Make / IFTTT / Buffer style catch-all)
   ============================================================ */

import { readFile, writeFile } from 'node:fs/promises';
import { createHmac, randomBytes } from 'node:crypto';

const SITE = 'https://youtubemedia.com/dancehall/index.html';
const PROMO = { name: 'TuffChin Records', channelUrl: 'https://www.youtube.com/@TuffChinofficial' };
const PROMO_EVERY = 3; /* every third post is one of our label's videos */
const MAX_POSTED = 400;

const statePath = new URL('../social-state.json', import.meta.url);
const dataPath = new URL('../dancehall.json', import.meta.url);

const env = (name) => String(process.env[name] || '').trim();

const loadState = async () => {
  try {
    const raw = JSON.parse(await readFile(statePath, 'utf8'));
    return {
      posted: Array.isArray(raw.posted) ? raw.posted : [],
      promoIndex: Number(raw.promoIndex) || 0,
      postCount: Number(raw.postCount) || 0,
      lastPostAt: raw.lastPostAt || ''
    };
  } catch (err) {
    return { posted: [], promoIndex: 0, postCount: 0, lastPostAt: '' };
  }
};

/* ---------- X (Twitter) OAuth 1.0a ---------- */

const pct = (s) =>
  encodeURIComponent(String(s)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

const postX = async (text) => {
  const key = env('X_API_KEY');
  const secret = env('X_API_SECRET');
  const token = env('X_ACCESS_TOKEN');
  const tokenSecret = env('X_ACCESS_SECRET');
  if (!key || !secret || !token || !tokenSecret) return null;

  const url = 'https://api.twitter.com/2/tweets';
  const oauth = {
    oauth_consumer_key: key,
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: token,
    oauth_version: '1.0'
  };
  const paramString = Object.keys(oauth)
    .sort()
    .map((k) => pct(k) + '=' + pct(oauth[k]))
    .join('&');
  const base = 'POST&' + pct(url) + '&' + pct(paramString);
  const signingKey = pct(secret) + '&' + pct(tokenSecret);
  const signature = createHmac('sha1', signingKey).update(base).digest('base64');
  const header =
    'OAuth ' +
    Object.keys(oauth)
      .sort()
      .map((k) => pct(k) + '="' + pct(oauth[k]) + '"')
      .concat('oauth_signature="' + pct(signature) + '"')
      .join(', ');

  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: header, 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
  return 'tweet posted';
};

/* ---------- other platforms ---------- */

const postFacebook = async (text, link) => {
  const pageId = env('FACEBOOK_PAGE_ID');
  const token = env('FACEBOOK_PAGE_TOKEN');
  if (!pageId || !token) return null;
  const body = new URLSearchParams({ message: text, link, access_token: token });
  const res = await fetch('https://graph.facebook.com/v21.0/' + encodeURIComponent(pageId) + '/feed', {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
  return 'page post published';
};

const postTelegram = async (text, link) => {
  const token = env('TELEGRAM_BOT_TOKEN');
  const chat = env('TELEGRAM_CHAT_ID');
  if (!token || !chat) return null;
  const res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text, url: link }),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
  return 'message sent';
};

const postDiscord = async (text) => {
  const hook = env('DISCORD_WEBHOOK_URL');
  if (!hook) return null;
  const res = await fetch(hook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content: text }),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
  return 'message sent';
};

const postWebhook = async (payload) => {
  const hook = env('SOCIAL_WEBHOOK_URL');
  if (!hook) return null;
  const res = await fetch(hook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200));
  return 'webhook received';
};

/* ---------- what to post ---------- */

const textFor = (item) => {
  if (item.promo) {
    return item.title + '\n\nOut now on ' + PROMO.name + ' — our label.\n' + SITE;
  }
  const lines = [item.title];
  if (item.excerpt) lines.push('', item.excerpt);
  lines.push('', 'Source: ' + item.source, SITE);
  return lines.join('\n').slice(0, 260);
};

const main = async () => {
  const data = JSON.parse(await readFile(dataPath, 'utf8'));
  const items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) {
    console.log('[social] no timeline items — nothing to post');
    return;
  }

  const platforms = [];
  if (env('X_API_KEY') && env('X_ACCESS_TOKEN')) platforms.push('x');
  if (env('FACEBOOK_PAGE_ID') && env('FACEBOOK_PAGE_TOKEN')) platforms.push('facebook');
  if (env('TELEGRAM_BOT_TOKEN') && env('TELEGRAM_CHAT_ID')) platforms.push('telegram');
  if (env('DISCORD_WEBHOOK_URL')) platforms.push('discord');
  if (env('SOCIAL_WEBHOOK_URL')) platforms.push('webhook');
  if (!platforms.length) {
    console.log('[social] no social credentials set — add X_API_KEY/FACEBOOK_PAGE_TOKEN/TELEGRAM_BOT_TOKEN/DISCORD_WEBHOOK_URL/SOCIAL_WEBHOOK_URL to the repository secrets');
    return;
  }

  const state = await loadState();
  const promos = items.filter((it) => it.promo);
  const fresh = items.filter((it) => !it.promo && !state.posted.includes(it.link));

  let item = null;
  let promoSlot = false;
  if (promos.length && state.postCount % PROMO_EVERY === PROMO_EVERY - 1) {
    item = promos[state.promoIndex % promos.length];
    promoSlot = true;
  } else if (fresh.length) {
    item = fresh[0];
  } else if (promos.length && !fresh.length && state.postCount === 0) {
    item = promos[0];
    promoSlot = true;
  }
  if (!item) {
    console.log('[social] nothing new since the last post');
    return;
  }

  const text = textFor(item);
  const payload = {
    text,
    title: item.title,
    url: item.link,
    source: item.source,
    site: SITE,
    promo: Boolean(item.promo),
    postedAt: new Date().toISOString()
  };

  const results = [];
  let ok = 0;
  const tryOne = async (name, fn) => {
    try {
      const detail = await fn();
      if (detail) {
        ok += 1;
        results.push(name + ': ' + detail);
      }
    } catch (err) {
      results.push(name + ': failed — ' + err.message);
      console.warn(`[social] ${name} failed: ${err.message}`);
    }
  };

  await tryOne('x', () => postX(text));
  await tryOne('facebook', () => postFacebook(text, SITE));
  await tryOne('telegram', () => postTelegram(text, SITE));
  await tryOne('discord', () => postDiscord(text));
  await tryOne('webhook', () => postWebhook(payload));

  console.log('[social] ' + (item.promo ? 'promo' : 'news') + ': ' + item.title);
  for (const line of results) console.log('  ' + line);

  if (!ok) {
    console.warn('[social] no platform accepted the post — state left as it was');
    return;
  }

  if (promoSlot) state.promoIndex += 1;
  else if (!state.posted.includes(item.link)) state.posted.unshift(item.link);
  state.posted = state.posted.slice(0, MAX_POSTED);
  state.postCount += 1;
  state.lastPostAt = new Date().toISOString();
  await writeFile(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  console.log(`[social] posted (${state.postCount} total) — state saved`);
};

main().catch((err) => {
  console.error('[social] failed:', err);
  process.exitCode = 1;
});
