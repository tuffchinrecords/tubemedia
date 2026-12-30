/* The AI answer behind /api/ask: search the web, read the top pages, and ask
   a language model to answer from those pages only, citing them by number.
   The model is called over the OpenAI-compatible chat endpoint (Groq by
   default); with no key the page still gets the web results and says so. */
import { webSearch } from './websearch.js';

const UA = 'Mozilla/5.0 (compatible; TubeMediaAsk/1.0; +https://youtubemedia.com/ask.html)';
const MAX_PAGES = 3;
const MAX_CHARS = 1800;
const DEFAULT_BASE = 'https://api.groq.com/openai/v1';
const DEFAULT_MODEL = 'llama-3.3-70b-versatile';

const decode = (s) => String(s || '')
  .replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const plainText = (html) => decode(String(html || '')
  .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>|<br\s*\/?>/gi, ' ')
  .replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ')
  .trim();

/* the readable text of one page, cut short so the model's prompt stays small */
export async function pageText(url) {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 3500);
    const res = await fetch(url, {
      headers: { 'user-agent': UA, accept: 'text/html,text/plain;q=0.8' },
      redirect: 'follow',
      signal: ctl.signal
    });
    clearTimeout(timer);
    if (!res.ok) return '';
    const type = res.headers.get('content-type') || '';
    if (type && !/html|text\/plain/i.test(type)) return '';
    const raw = (await res.text()).slice(0, 260000);
    return plainText(raw).slice(0, MAX_CHARS);
  } catch (err) {
    return '';
  }
}

const briefSources = (list) => list.map((d) => ({ n: d.n, title: d.title, url: d.url, host: d.host }));

export async function askQuestion(opts) {
  const question = String((opts && opts.q) || '').trim().slice(0, 300);
  if (!question) return { ok: false, error: 'Ask a question first.' };

  const diag = [];
  const results = await webSearch(question, 8, diag);
  if (!results.length) {
    return {
      ok: true,
      q: question,
      ai: false,
      answer: '',
      sources: [],
      results: [],
      diag: diag.join(' '),
      note: 'The web search came back empty — try different words.'
    };
  }

  const picked = results.slice(0, MAX_PAGES);
  const texts = await Promise.all(picked.map((r) => pageText(r.url)));
  const docs = picked.map((r, i) => ({ n: i + 1, title: r.title, url: r.url, host: r.host, text: texts[i] || r.snippet || '' }))
    .filter((d) => d.text && d.text.length > 60);
  const sources = docs.length
    ? docs
    : results.slice(0, MAX_PAGES).map((r, i) => ({ n: i + 1, title: r.title, url: r.url, host: r.host, text: r.snippet || '' }));

  const key = String((opts && opts.key) || '');
  if (!key) {
    return {
      ok: true,
      q: question,
      ai: false,
      answer: '',
      sources: briefSources(sources),
      results: results,
      diag: diag.join(' '),
      note: 'The AI answer needs the site\'s AI key — the web results are below.'
    };
  }

  const base = String((opts && opts.base) || DEFAULT_BASE).replace(/\/+$/, '');
  const model = String((opts && opts.model) || DEFAULT_MODEL);
  const context = sources
    .map((d) => '[' + d.n + '] ' + d.title + ' — ' + d.url + '\n' + d.text)
    .join('\n\n');

  const system = [
    'You are Tube Media Ask, an answer engine on the website youtubemedia.com.',
    'Answer the question directly in plain English, using ONLY the numbered sources given.',
    'Cite the source of each claim with its number in square brackets, for example [1].',
    'Keep it to at most four short paragraphs or a short bullet list.',
    'If the sources do not answer the question, say what is missing in one sentence.',
    'Never invent facts, figures, quotes, names or links that are not in the sources.'
  ].join(' ');

  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    const res = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: model,
        temperature: 0.2,
        max_tokens: 700,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: 'Sources:\n' + context + '\n\nQuestion: ' + question }
        ]
      }),
      signal: ctl.signal
    });
    clearTimeout(timer);
    let data = null;
    try { data = await res.json(); } catch (err) { data = null; }
    if (!res.ok) {
      const why = (data && data.error && data.error.message) || ('HTTP ' + res.status);
      console.warn('[ask] model call failed: ' + why);
      return {
        ok: true,
        q: question,
        ai: false,
        answer: '',
        sources: briefSources(sources),
        results: results,
        diag: diag.join(' '),
        note: 'The AI answer could not be written this time — the web results are below.'
      };
    }
    const answer = String((((data && data.choices) || [])[0] || {}).message?.content || '').trim();
    return {
      ok: true,
      q: question,
      ai: !!answer,
      answer: answer,
      sources: briefSources(sources),
      results: results,
      diag: diag.join(' '),
      note: answer ? '' : 'The AI answer came back empty — the web results are below.'
    };
  } catch (err) {
    console.warn('[ask] model call failed: ' + (err && err.message ? err.message : 'error'));
    return {
      ok: true,
      q: question,
      ai: false,
      answer: '',
      sources: briefSources(sources),
      results: results,
      diag: diag.join(' '),
      note: 'The AI answer could not be written this time — the web results are below.'
    };
  }
}
