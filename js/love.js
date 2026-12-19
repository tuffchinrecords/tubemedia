/* Tube Media Love — a dating social network with real accounts, real likes and a
   real chat, plus an AI wingman that runs in the browser. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const track = (tool) => {
    if (typeof window.gtag === 'function') {
      try { window.gtag('event', 'tool_use', { tool: tool, page_path: location.pathname }); } catch (e) { /* ignore */ }
    }
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const initLove = () => {
    const form = $('#lv-form');
    if (!form) return;
    const CITY = ['Kingston, Jamaica', 'London, UK', 'New York, USA', 'Lagos, Nigeria', 'Accra, Ghana', 'Nairobi, Kenya', 'Johannesburg, South Africa', 'Paris, France', 'Dubai, UAE', 'Toronto, Canada', 'São Paulo, Brazil', 'Mumbai, India'];
    const INTERESTS = ['Music', 'Dancehall', 'Cooking', 'Football', 'Reading', 'Travel', 'Film', 'Art', 'Tech', 'Fitness', 'Business', 'Faith', 'Gardening', 'Photography', 'Volunteering', 'Fashion', 'Gaming', 'Podcasts'];
    const LOOKING = { chat: 'someone to talk to first', serious: 'something serious', fun: 'someone to go out with', friends: 'new friends' };

    /* the profile and tone live with your account; people, likes and messages
       live on the site's server, so the chat is with a real person on another
       phone — nothing here is a sample */
    const state = { profile: null, tone: 'warm' };
    let signedIn = null;
    let people = [];        // everyone else with a profile, as the server sent them
    let active = '';         // the peer id of the open chat
    let messages = [];       // the messages with that match
    let notice = '';
    let tab = 'profile';
    let saveTimer = 0;
    let pollTimer = 0;
    let chatTimer = 0;
    let loadingPeople = false;
    let loadingChat = false;
    let peopleAgain = false;
    let chatAgain = false;

    const api = async (path, body) => {
      const res = await fetch('/api/love/' + path, body === undefined
        ? { cache: 'no-store', headers: { accept: 'application/json' } }
        : { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
      let data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) {
        const err = new Error((data && data.error) || 'The Love service did not answer.');
        err.status = res.status;
        if (res.status === 401 && signedIn) sessionEnded('Your session ended — sign in again.');
        throw err;
      }
      return data || {};
    };

    const save = () => {
      if (!signedIn) return;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = 0;
        api('state', { state: { profile: state.profile, tone: state.tone } }).catch(() => { /* the next save tries again */ });
      }, 300);
    };

    const byId = (id) => people.find((p) => p.id === id) || null;
    const first = (n) => String(n || '').split(' ')[0];
    const swatch = (name) => {
      let h = 0;
      for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) % 360;
      return 'hsl(' + h + ', 70%, 62%)';
    };

    /* ---------- tabs ---------- */
    const showTab = (name) => {
      tab = name;
      $$('[data-lv-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.lvTab === name)));
      ['profile', 'discover', 'matches'].forEach((k) => {
        const el = $('#lv-' + k);
        if (el) el.hidden = k !== name;
      });
      if (name === 'discover') { if (!people.length) loadPeople(); else renderDiscover(); }
      if (name === 'matches') { loadPeople(); renderMatches(); if (active) loadChat(true); }
      schedule();
    };
    $$('[data-lv-tab]').forEach((b) => b.addEventListener('click', () => { showTab(b.dataset.lvTab); track('love'); }));

    /* ---------- profile form ---------- */
    const citySel = $('#lv-city');
    if (citySel) {
      CITY.forEach((c) => {
        const o = document.createElement('option');
        o.value = c;
        o.textContent = c;
        citySel.appendChild(o);
      });
    }
    const interestBox = $('#lv-interests');
    const chosen = new Set(state.profile && Array.isArray(state.profile.interests) ? state.profile.interests : []);
    if (interestBox) {
      INTERESTS.forEach((name) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = name;
        b.setAttribute('aria-pressed', String(chosen.has(name)));
        b.addEventListener('click', () => {
          if (chosen.has(name)) chosen.delete(name);
          else if (chosen.size >= 8) { if ($('#lv-live')) $('#lv-live').textContent = 'Pick up to 8 interests.'; return; }
          else chosen.add(name);
          b.setAttribute('aria-pressed', String(chosen.has(name)));
        });
        interestBox.appendChild(b);
      });
    }
    const live = $('#lv-live');
    const loadForm = () => {
      const p = state.profile;
      if (!p) return;
      if ($('#lv-name')) $('#lv-name').value = p.name || '';
      if ($('#lv-age')) $('#lv-age').value = p.age || '';
      if ($('#lv-bio')) $('#lv-bio').value = p.bio || '';
      if (citySel && p.city) citySel.value = p.city;
      if ($('#lv-looking') && p.looking) $('#lv-looking').value = p.looking;
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = ($('#lv-name') ? $('#lv-name').value : '').trim().slice(0, 24);
      const age = Number($('#lv-age') ? $('#lv-age').value : 0);
      const city = citySel ? citySel.value : CITY[0];
      const looking = $('#lv-looking') ? $('#lv-looking').value : 'chat';
      const bio = ($('#lv-bio') ? $('#lv-bio').value : '').trim().slice(0, 140);
      if (name.length < 2) { if (live) live.textContent = 'Add your first name (2+ letters).'; return; }
      if (!Number.isFinite(age) || age < 18 || age > 99) { if (live) live.textContent = 'This app is for adults only — enter an age of 18 or more.'; return; }
      if (chosen.size < 2) { if (live) live.textContent = 'Pick at least two interests so matchmaking has something to work with.'; return; }
      state.profile = { name: name, age: Math.round(age), city: city, looking: looking, bio: bio, interests: Array.from(chosen) };
      save();
      if (live) live.textContent = 'Saved to your account. Open Discover to see who is on Love.';
      status();
      people = [];
      showTab('discover');
      loadPeople();
      track('love');
    });

    /* ---------- matchmaking: the score and the reasons ---------- */
    const rankOf = (p) => {
      const me = state.profile;
      if (!me) return { score: 0, shared: [] };
      const shared = (me.interests || []).filter((i) => p.interests.indexOf(i) > -1);
      const gap = Math.abs((Number(me.age) || 99) - p.age);
      const s = 12 + Math.min(48, shared.length * 14) + (me.city === p.city ? 14 : 0) + (gap <= 3 ? 12 : gap <= 6 ? 6 : 0) + (me.looking === p.looking ? 10 : 0);
      return { score: Math.max(5, Math.min(98, s)), shared: shared };
    };
    const whyOf = (p, shared) => {
      const out = [];
      if (shared.length) out.push('You both like ' + shared.slice(0, 3).join(' and ') + '.');
      if (state.profile.city === p.city) out.push('You are both in ' + p.city + '.');
      if (Math.abs(state.profile.age - p.age) <= 3) out.push('You are close in age.');
      if (state.profile.looking === p.looking) out.push('You are both looking for ' + LOOKING[p.looking] + '.');
      if (!out.length) out.push('New to you — a good reason to say hello first.');
      return out;
    };

    /* ---------- the wingman: the right sentence ---------- */
    const fill = (tpl, name, i1, i2) => String(tpl).replace(/\{name\}/g, name).replace(/\{i1\}/g, i1).replace(/\{i2\}/g, i2);
    const openers = (p, tone, goal) => {
      const me = state.profile || { interests: [] };
      const name = first(p.name) || 'there';
      const shared = (me.interests || []).filter((i) => (p.interests || []).indexOf(i) > -1);
      const i1 = shared[0] || p.interests[0] || 'your week';
      const i2 = shared[1] || p.interests[1] || i1;
      const bank = {
        warm: [
          'Hi {name} — I liked what you wrote about {i1}. What got you into it?',
          'Hey {name}, nice to meet you. I saw we both like {i1} — what is your favourite thing about it?',
          '{name}, your profile reads like someone who laughs easily. What has been the best part of your week?'
        ],
        playful: [
          'Okay {name}: {i1} and {i2}. Strong opening move. What is the story behind it?',
          'Hi {name} — I was going to open with something clever, then saw {i1}. So: one word, best pick?',
          '{name}, important question: {i1} or {i2}? Whichever you pick tells me a lot.'
        ],
        direct: [
          'Hi {name}, I liked your profile. Are you free for a quick coffee this week?',
          'Hey {name} — we matched. Fancy a drink on Friday?',
          'Hi {name}. You seem interesting. What are you doing at the weekend?'
        ],
        gentle: [
          'Hi {name}, no rush — I just wanted to say hello. What are you up to this week?',
          'Hey {name}. I liked how you wrote about {i1}. No pressure, just saying hi.',
          'Hi {name}, hope your day is a good one. What is something you are looking forward to?'
        ]
      };
      const list = (bank[tone] || bank.warm).map((t) => fill(t, name, i1, i2));
      const g = String(goal || '').trim();
      if (g) {
        const clean = g.replace(/^hi\s+/i, '').replace(/[.\s]+$/, '');
        list.unshift('Hi ' + name + ' — ' + clean + (/[?!]$/.test(clean) ? '' : '?'));
      }
      return list;
    };
    const topicOf = (msg) => {
      const stop = /^(about|after|again|answer|because|before|being|conversation|could|doing|every|first|going|good|great|hear|hello|hey|honest|laugh|little|match|maybe|message|nice|please|question|really|right|share|should|smile|something|someone|sorry|still|talking|thanks|thank|their|there|these|thing|things|think|those|today|tonight|tomorrow|very|week|weekend|where|which|while|would|yesterday|your|yours)$/i;
      const words = String(msg || '').replace(/[^\w\s'-]/g, ' ').split(/\s+/).filter((w) => w.length > 4 && !stop.test(w));
      return words.length ? words[0].toLowerCase() : '';
    };
    const replies = (p, tone, theirMsg) => {
      const me = state.profile || { interests: [] };
      const shared = (me.interests || []).filter((i) => (p.interests || []).indexOf(i) > -1);
      const t = topicOf(theirMsg) || shared[0] || p.interests[0] || 'that';
      const bank = {
        warm: [
          'That sounds lovely — I would love to hear more about {t}.',
          'I like how you put that. What made you think of {t}?',
          'Honestly, that made me smile. Tell me more.'
        ],
        playful: [
          'Okay, {t} — you have my attention. Go on.',
          'Bold answer. I respect it. What is next on the list?',
          'I was going to say something clever, but {t} beat me to it.'
        ],
        direct: [
          'Sounds good. Are you free to meet this week?',
          'Let us take this off the app — what is your favourite spot near you?',
          'I am interested. When are you free for a coffee?'
        ],
        gentle: [
          'No pressure at all — I just appreciated that. What are you up to today?',
          'That is kind of you to say. I would like to hear more when you have time.',
          'Thanks for saying that — it is a nice way to start a conversation.'
        ]
      };
      const list = (bank[tone] || bank.warm).map((x) => x.replace(/\{t\}/g, t));
      if (/\?/.test(String(theirMsg || ''))) list.unshift('Good question — I am still thinking about it. What would you pick?');
      return list;
    };
    const checkSentence = (text, p) => {
      const s = String(text || '').trim();
      const flags = [];
      const tips = [];
      const low = s.toLowerCase();
      if (!s) return { flags: ['Write a sentence first.'], tips: [], better: '' };
      if (/^(hi+|hey+|hello+|yo+)[\s!.,?]*$/i.test(s)) flags.push('Too short — “hey” gives them nothing to answer. Add a detail about them or a question.');
      else if (s.length < 14) flags.push('Very short — add a detail about them.');
      if (s.length > 280) flags.push('Long for a chat message — cut it to one or two sentences.');
      if (s === s.toUpperCase() && /[A-Z]{4,}/.test(s)) flags.push('All caps reads as shouting — write in normal case.');
      if (/\b(love you|marry me|my soulmate|my wife|my husband)\b/i.test(low)) flags.push('That is too intense this early — keep the first message light.');
      if (/\b(money|cash|dollars|naira|shillings|cedis|rand|btc|crypto|western union|bank card|gift card)\b/i.test(low)) flags.push('Never talk about money with a new match — that is the most common scam. Stop here.');
      if (/\b(home address|where do you live|send me your location|your address|your pin|password|otp|verification code)\b/i.test(low)) flags.push('Keep personal details private — do not ask for an address, PIN or a code.');
      if (/\b(nudes|send pics|send me a photo|sext)\b/i.test(low)) flags.push('Sexual messages this early can end the conversation — and may break the platform rules.');
      if (/\b(you are beautiful|you are gorgeous|so hot|ur hot)\b/i.test(low)) flags.push('Looks-only lines are easy to ignore. Talk about something they wrote instead.');
      if (!/\?/.test(s) && s.length < 90) tips.push('Add a question — it gives them a way to reply.');
      if (!/\byou\b/i.test(s)) tips.push('Say “you” once — make it about them, not about you.');
      if (p && p.name && low.indexOf(first(p.name).toLowerCase()) < 0) tips.push('Use their name once — it reads personal.');
      let better = '';
      if (flags.length) {
        const target = p || byId(active) || { name: 'there', interests: ['your week'] };
        better = openers(target, state.tone || 'warm', '')[0];
      }
      return { flags: flags, tips: tips, better: better };
    };

    const sugBox = $('#lv-suggestions');
    let sugList = [];
    const suggest = (list) => {
      sugList = list || [];
      if (!sugBox) return;
      sugBox.textContent = '';
      sugList.forEach((text, i) => {
        const li = document.createElement('li');
        const p = document.createElement('p');
        p.textContent = text;
        const row = document.createElement('div');
        row.className = 'sky-row';
        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'sky-btn';
        use.textContent = 'Use this';
        use.addEventListener('click', () => {
          const input = $('#lv-msg-input');
          if (input) { input.value = text; input.focus(); }
          track('love');
        });
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'sky-btn';
        copy.textContent = 'Copy';
        copy.addEventListener('click', () => {
          const done = () => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(sugList[i]).then(done).catch(() => {});
            return;
          }
          /* no clipboard in an older webview: copy from a field the page cannot show */
          try {
            const ta = document.createElement('textarea');
            ta.value = sugList[i];
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.top = '-1000px';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            if (ok) done();
          } catch (e) { /* nothing else to try */ }
        });
        row.appendChild(use);
        row.appendChild(copy);
        li.className = 'lv-sug';
        li.appendChild(p);
        li.appendChild(row);
        sugBox.appendChild(li);
      });
    };

    /* ---------- discover ---------- */
    const card = $('#lv-card');
    const noticeEl = $('#lv-notice');
    const setNotice = (text) => {
      notice = text || '';
      if (!noticeEl) return;
      noticeEl.textContent = notice;
      noticeEl.hidden = !notice;
    };

    const freshPeople = () => people.filter((p) => !p.liked);
    const suggestFor = (p) => {
      if (!p) { suggest([]); return; }
      const tone = $('#lv-tone') ? $('#lv-tone').value : 'warm';
      const theirs = messages.filter((m) => m.from === 'them');
      const last = theirs.length ? theirs[theirs.length - 1].text : '';
      suggest(last ? replies(p, tone, last) : openers(p, tone, ''));
    };

    const renderDiscover = () => {
      if (!card) return;
      card.textContent = '';
      if (!state.profile) {
        const h = document.createElement('h3');
        h.className = 'form-title';
        h.textContent = 'Save your profile first';
        const p = document.createElement('p');
        p.textContent = 'Fill in the Profile tab — a name, your interests and what you are looking for — and the matchmaking starts.';
        card.appendChild(h);
        card.appendChild(p);
        return;
      }
      const pool = freshPeople();
      if (!pool.length) {
        const h = document.createElement('h3');
        h.className = 'form-title';
        h.textContent = people.length ? 'You have liked everyone for now' : 'Nobody else is here yet';
        const p = document.createElement('p');
        p.textContent = people.length
          ? 'Come back soon — new members show up here as they join, and anyone who likes you back moves to Matches & chat.'
          : 'Love is growing: when someone else signs up and fills in a profile, they show up here. Share your link and check back soon.';
        card.appendChild(h);
        card.appendChild(p);
        return;
      }
      pool.sort((a, b) => rankOf(b).score - rankOf(a).score);
      const p = pool[0];
      const r = rankOf(p);

      const head = document.createElement('div');
      head.className = 'lv-head';
      const av = document.createElement('div');
      av.className = 'lv-avatar';
      av.style.background = swatch(p.name);
      av.setAttribute('aria-hidden', 'true');
      av.textContent = p.name.slice(0, 1);
      const who = document.createElement('div');
      const h = document.createElement('h3');
      h.style.margin = '0';
      h.textContent = p.name + ', ' + p.age;
      const sub = document.createElement('p');
      sub.className = 'form-note';
      sub.style.margin = '0';
      sub.textContent = p.city + ' · ' + LOOKING[p.looking];
      who.appendChild(h);
      who.appendChild(sub);
      head.appendChild(av);
      head.appendChild(who);
      card.appendChild(head);

      const row = document.createElement('div');
      row.className = 'lv-score-row';
      const sc = document.createElement('span');
      sc.className = 'lv-score';
      sc.textContent = r.score + '% match';
      const pill = document.createElement('span');
      pill.className = 'lv-pill';
      pill.textContent = p.likedBy ? 'Likes you' : 'AI matchmaking';
      row.appendChild(sc);
      row.appendChild(pill);
      card.appendChild(row);

      const bio = document.createElement('p');
      bio.textContent = p.bio;
      card.appendChild(bio);

      const why = document.createElement('ul');
      why.className = 'pts';
      whyOf(p, r.shared).forEach((line) => {
        const li = document.createElement('li');
        li.textContent = line;
        why.appendChild(li);
      });
      card.appendChild(why);

      const sharedBox = document.createElement('div');
      sharedBox.className = 'chips';
      p.interests.forEach((name) => {
        const s = document.createElement('span');
        s.className = 'lv-pill';
        s.style.borderColor = r.shared.indexOf(name) > -1 ? 'var(--lime)' : 'var(--line)';
        s.textContent = name;
        sharedBox.appendChild(s);
      });
      card.appendChild(sharedBox);

      const actions = document.createElement('div');
      actions.className = 'sky-row';
      const pass = document.createElement('button');
      pass.type = 'button';
      pass.className = 'sky-btn';
      pass.textContent = 'Pass';
      pass.addEventListener('click', () => {
        pass.disabled = true;
        like.disabled = true;
        api('like', { peer: p.id, like: false }).then(() => {
          people = people.filter((x) => x.id !== p.id);
          renderDiscover();
          status();
          track('love');
        }).catch((err) => {
          pass.disabled = false;
          like.disabled = false;
          setNotice(err.message || 'The Love service did not answer — try again.');
        });
      });
      const like = document.createElement('button');
      like.type = 'button';
      like.className = 'btn btn--sm';
      like.textContent = 'Like';
      like.addEventListener('click', () => {
        pass.disabled = true;
        like.disabled = true;
        api('like', { peer: p.id, like: true }).then((res) => {
          p.liked = true;
          if (res.matched) {
            p.matched = true;
            p.likedBy = true;
            active = p.id;
            messages = [];
            setNotice('It is a match with ' + first(p.name) + '! Open Matches &amp; chat and let the wingman write your first line.');
          } else {
            setNotice('Liked ' + first(p.name) + '. If they like you back, they will show up in Matches &amp; chat.');
          }
          renderDiscover();
          status();
          track('love');
        }).catch((err) => {
          pass.disabled = false;
          like.disabled = false;
          setNotice(err.message || 'The Love service did not answer — try again.');
        });
      });
      const wing = document.createElement('button');
      wing.type = 'button';
      wing.className = 'sky-btn';
      wing.textContent = 'Write my opener';
      wing.addEventListener('click', () => {
        const tone = $('#lv-tone') ? $('#lv-tone').value : 'warm';
        suggest(openers(p, tone, ''));
        if (p.matched) { active = p.id; showTab('matches'); }
      });
      actions.appendChild(like);
      actions.appendChild(pass);
      actions.appendChild(wing);
      card.appendChild(actions);
    };

    /* ---------- matches and chat ---------- */
    const listBox = $('#lv-matches-list');
    const emptyMsg = $('#lv-match-empty');
    const chatBox = $('#lv-chat');
    const whoEl = $('#lv-chat-who');
    const thread = $('#lv-thread');
    const input = $('#lv-msg-input');
    const feedback = $('#lv-feedback');

    const renderThread = () => {
      if (!thread) return;
      thread.textContent = '';
      messages.forEach((m) => {
        const b = document.createElement('div');
        b.className = 'lv-bubble' + (m.from === 'me' ? ' lv-bubble--me' : '');
        b.textContent = m.text;
        thread.appendChild(b);
      });
      thread.scrollTop = thread.scrollHeight;
    };

    const renderMatches = () => {
      const matched = people.filter((p) => p.matched);
      if (!active && matched.length) active = matched[0].id;
      if (active && !matched.some((p) => p.id === active)) active = matched.length ? matched[0].id : '';
      if (listBox) {
        listBox.textContent = '';
        matched.forEach((p) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'chip';
          b.setAttribute('aria-pressed', String(p.id === active));
          b.textContent = p.name + (p.unread ? ' · ' + p.unread : '');
          b.addEventListener('click', () => {
            active = p.id;
            messages = [];
            if (p.unread) p.unread = 0;
            renderMatches();
            loadChat(true);
            suggestFor(byId(active));
          });
          listBox.appendChild(b);
        });
      }
      const has = matched.length > 0 && byId(active);
      if (emptyMsg) emptyMsg.hidden = matched.length > 0;
      if (chatBox) chatBox.hidden = !has;
      if (has) {
        const p = byId(active);
        if (whoEl) whoEl.textContent = 'Chatting with ' + p.name + ', ' + p.age + ' · ' + p.city + ' · live — new messages show up here within seconds';
        renderThread();
        if (!sugList.length) suggestFor(p);
      } else if (whoEl) whoEl.textContent = '';
      status();
    };

    const loadChat = async (quiet) => {
      if (!active) return;
      if (loadingChat) { chatAgain = true; return; }
      loadingChat = true;
      try {
        const d = await api('chat?peer=' + encodeURIComponent(active));
        const list = Array.isArray(d.messages) ? d.messages : [];
        const grew = list.length !== messages.length || (list.length && messages.length && list[list.length - 1].id !== messages[messages.length - 1].id);
        messages = list;
        const p = byId(active);
        if (p) p.unread = 0;
        if (grew) {
          renderThread();
          suggestFor(p);
        } else if (quiet) renderThread();
      } catch (err) {
        if (!quiet && feedback) {
          feedback.textContent = err.message || 'The chat did not answer — trying again.';
          feedback.hidden = false;
        }
      } finally {
        loadingChat = false;
        if (chatAgain) { chatAgain = false; loadChat(true); }
      }
    };

    const loadPeople = async (quiet) => {
      if (!signedIn) return;
      if (loadingPeople) { peopleAgain = true; return; }
      loadingPeople = true;
      try {
        const d = await api('people');
        const list = Array.isArray(d.people) ? d.people : [];
        people = list;
        if (quiet) { if (tab === 'matches') renderMatches(); return; }
        if (tab === 'discover') renderDiscover();
        if (tab === 'matches') renderMatches();
        status();
      } catch (err) {
        if (!quiet && tab === 'discover') setNotice(err.message || 'The Love service did not answer — try again.');
      } finally {
        loadingPeople = false;
        if (peopleAgain) { peopleAgain = false; loadPeople(quiet); }
      }
    };

    const send = async () => {
      if (!input || !active) return;
      const text = input.value.trim().slice(0, 240);
      if (!text) return;
      if (feedback) feedback.hidden = true;
      try {
        await api('chat', { peer: active, text: text });
        input.value = '';
        suggest([]);
        await loadChat(true);
        track('love');
      } catch (err) {
        if (feedback) {
          feedback.textContent = err.message || 'The message did not send — try again.';
          feedback.hidden = false;
        }
      }
    };
    if ($('#lv-send')) $('#lv-send').addEventListener('click', send);
    if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });

    if ($('#lv-check')) {
      $('#lv-check').addEventListener('click', () => {
        if (!feedback) return;
        const res = checkSentence(input ? input.value : '', byId(active));
        const lines = [];
        res.flags.forEach((f) => lines.push('⚠ ' + f));
        res.tips.forEach((f) => lines.push('· ' + f));
        if (res.better) lines.push('Try this instead: “' + res.better + '”');
        if (!res.flags.length && !res.tips.length) lines.push('Good sentence — send it.');
        feedback.innerHTML = lines.map(esc).join('<br>');
        feedback.hidden = false;
        track('love');
      });
    }

    if ($('#lv-block')) {
      $('#lv-block').addEventListener('click', () => {
        if (!active) return;
        const id = active;
        const p = byId(id);
        api('block', { peer: id }).then(() => {
          people = people.filter((x) => x.id !== id);
          messages = [];
          active = '';
          if (chatBox) chatBox.hidden = true;
          if (thread) thread.textContent = '';
          renderMatches();
          loadPeople(true);
          if (p && noticeEl) { setNotice('Blocked ' + p.name + '. They are hidden from each other and the chat is closed.'); }
          track('love');
        }).catch((err) => {
          if (feedback) { feedback.textContent = err.message || 'Could not block — try again.'; feedback.hidden = false; }
        });
      });
    }

    /* ---------- polling: light, only while the page is open and visible ---------- */
    const schedule = () => {
      window.clearInterval(pollTimer);
      window.clearInterval(chatTimer);
      pollTimer = 0;
      chatTimer = 0;
      if (!signedIn || document.hidden) return;
      if (tab === 'matches') {
        pollTimer = window.setInterval(() => loadPeople(true), 10000);
        chatTimer = window.setInterval(() => loadChat(true), 4000);
      } else if (tab === 'discover') {
        pollTimer = window.setInterval(() => loadPeople(true), 15000);
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { schedule(); return; }
      if (signedIn) { loadPeople(true); if (active) loadChat(true); }
      schedule();
    });

    /* ---------- the AI wingman panel ---------- */
    const toneSel = $('#lv-tone');
    if (toneSel) {
      toneSel.value = state.tone || 'warm';
      toneSel.addEventListener('change', () => {
        state.tone = toneSel.value;
        save();
        if (byId(active)) suggestFor(byId(active));
      });
    }
    if ($('#lv-suggest')) {
      $('#lv-suggest').addEventListener('click', () => {
        const p = byId(active) || freshPeople()[0] || { name: 'there', interests: ['your week'] };
        const tone = toneSel ? toneSel.value : 'warm';
        const goal = $('#lv-goal') ? $('#lv-goal').value : '';
        const theirs = messages.filter((m) => m.from === 'them');
        const last = theirs.length ? theirs[theirs.length - 1].text : '';
        suggest(last ? replies(p, tone, last).concat(openers(p, tone, goal)).slice(0, 4) : openers(p, tone, goal));
        if (goal && $('#lv-goal')) $('#lv-goal').value = '';
        track('love');
      });
    }

    const status = () => {
      const el = $('#lv-status');
      if (!el) return;
      const who = signedIn ? 'Signed in as ' + signedIn.email + ' · ' : '';
      if (!state.profile) { el.textContent = who + 'No Love profile yet — fill in your name, age and interests to start.'; return; }
      const n = people.filter((p) => p.matched).length;
      el.textContent = who + 'Profile: ' + state.profile.name + ', ' + state.profile.age + ' · ' + n + (n === 1 ? ' match' : ' matches') + ' · kept with your account · the chat is real and stored on the server · the wingman runs in your browser.';
    };

    if ($('#lv-reset')) {
      $('#lv-reset').addEventListener('click', () => {
        if (!signedIn) return;
        api('reset', {}).then(() => {
          state.profile = null;
          people = [];
          messages = [];
          active = '';
          chosen.clear();
          if (interestBox) $$('button', interestBox).forEach((b) => b.setAttribute('aria-pressed', 'false'));
          ['lv-name', 'lv-age', 'lv-bio'].forEach((id) => { const el = $('#' + id); if (el) el.value = ''; });
          setNotice('');
          if (live) live.textContent = 'Cleared. Your Love profile, likes, matches and chat messages are gone from your account.';
          if (thread) thread.textContent = '';
          if (chatBox) chatBox.hidden = true;
          if (emptyMsg) emptyMsg.hidden = false;
          if (listBox) listBox.textContent = '';
          suggest([]);
          showTab('profile');
          status();
        }).catch((err) => {
          if (live) live.textContent = err.message || 'Could not reset — try again.';
        });
      });
    }

    /* ---------- accounts: sign in with your email ---------- */
    const AUTH = $('#lv-account');
    const AUTH_FORM = $('#lv-auth-form');
    const AUTH_TITLE = $('#lv-acct-title');
    const AUTH_NOTE = $('#lv-acct-note');
    const AUTH_SUBMIT = $('#lv-auth-submit');
    const AUTH_SWITCH = $('#lv-auth-switch');
    const AUTH_LIVE = $('#lv-auth-live');
    const AUTH_NAME_FIELD = $('#lv-name-field');
    const AUTH_LOCAL = $('#lv-local-continue');
    const ACCT_WHO = $('#lv-acct-who');
    const SIGNOUT = $('#lv-signout');
    const TABS = $('.tabs');
    let authMode = 'signin';

    const setMode = (mode) => {
      authMode = mode;
      if (AUTH_TITLE) AUTH_TITLE.textContent = mode === 'signup' ? 'Create your account' : 'Sign in with your email';
      if (AUTH_SUBMIT) AUTH_SUBMIT.textContent = mode === 'signup' ? 'Create account' : 'Sign in';
      if (AUTH_NAME_FIELD) AUTH_NAME_FIELD.hidden = mode !== 'signup';
      if (AUTH_SWITCH) AUTH_SWITCH.textContent = mode === 'signup' ? 'Sign in instead' : 'Create an account instead';
      if (AUTH_NOTE) {
        AUTH_NOTE.textContent = mode === 'signup'
          ? 'An email address and a password of 8+ characters with at least one letter and one number. Only a hash of your password is kept on this site’s server — never the password itself, and no email is sent to you.'
          : 'Use the email address and password you signed up with. Your profile, likes, matches and chat messages are kept with your account on this site’s server.';
      }
      if ($('#lv-password')) $('#lv-password').setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
    };

    const syncChips = () => {
      const list = (state.profile && Array.isArray(state.profile.interests)) ? state.profile.interests : [];
      chosen.clear();
      list.forEach((x) => chosen.add(x));
      if (interestBox) $$('button', interestBox).forEach((b) => b.setAttribute('aria-pressed', String(chosen.has(b.textContent))));
    };

    const gateOn = (apiDown) => {
      if (AUTH) AUTH.hidden = false;
      if (TABS) TABS.hidden = true;
      ['profile', 'discover', 'matches'].forEach((k) => { const el = $('#lv-' + k); if (el) el.hidden = true; });
      if (AUTH_LOCAL) AUTH_LOCAL.hidden = true;
      if (SIGNOUT) SIGNOUT.hidden = true;
      if (ACCT_WHO) ACCT_WHO.textContent = '';
      if (AUTH_LIVE && apiDown) {
        AUTH_LIVE.textContent = /(^|\.)youtubemedia\.com$/i.test(location.hostname)
          ? 'Accounts are not switched on here yet — try again in a little while.'
          : 'Accounts are not switched on at this address. Open youtubemedia.com/love/app.html to sign in.';
      }
    };

    /* the account is gone (signed out, or the session ended): back to the gate */
    function sessionEnded(message) {
      signedIn = null;
      state.profile = null;
      people = [];
      messages = [];
      active = '';
      setNotice('');
      suggest([]);
      if (AUTH_FORM) AUTH_FORM.reset();
      setMode('signin');
      gateOn(false);
      if (AUTH_LIVE) AUTH_LIVE.textContent = message || 'You are signed out.';
      schedule();
      status();
    }

    const showApp = () => {
      if (AUTH) AUTH.hidden = true;
      if (TABS) TABS.hidden = false;
      if (SIGNOUT) SIGNOUT.hidden = false;
      if (ACCT_WHO) ACCT_WHO.textContent = signedIn ? 'Signed in as ' + signedIn.email : '';
      setNotice('');
      syncChips();
      loadForm();
      status();
      showTab(state.profile ? 'discover' : 'profile');
    };

    const loadState = async () => {
      try {
        const res = await fetch('/api/love/state', { cache: 'no-store', headers: { accept: 'application/json' } });
        if (!res.ok) return;
        const data = await res.json();
        const s = data && data.state;
        state.profile = s && s.profile && typeof s.profile === 'object' ? s.profile : null;
        if (s && typeof s.tone === 'string') state.tone = s.tone;
        if (toneSel) toneSel.value = state.tone || 'warm';
      } catch (e) { /* the page still works, just without the old profile */ }
    };

    const checkMe = async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store', headers: { accept: 'application/json' } });
        if (res.status === 401) return { api: true, user: null };
        if (res.status === 503) return { api: false, down: true, user: null };
        if (!res.ok) return { api: false, down: false, user: null };
        const data = await res.json();
        return { api: true, user: data && data.email ? data : null };
      } catch (e) {
        return { api: false, down: false, user: null };
      }
    };

    if (AUTH_SWITCH) {
      AUTH_SWITCH.addEventListener('click', () => {
        setMode(authMode === 'signup' ? 'signin' : 'signup');
        if (AUTH_LIVE) AUTH_LIVE.textContent = '';
      });
    }

    if (AUTH_FORM) {
      AUTH_FORM.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!AUTH_LIVE) return;
        const email = ($('#lv-email') ? $('#lv-email').value : '').trim();
        const password = $('#lv-password') ? $('#lv-password').value : '';
        const name = $('#lv-account-name') ? $('#lv-account-name').value.trim() : '';
        AUTH_LIVE.textContent = authMode === 'signup' ? 'Creating your account…' : 'Signing in…';
        try {
          const res = await fetch('/api/auth/' + (authMode === 'signup' ? 'signup' : 'signin'), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(authMode === 'signup' ? { email: email, password: password, name: name } : { email: email, password: password })
          });
          let data = null;
          try { data = await res.json(); } catch (err) { data = null; }
          if (!res.ok) {
            AUTH_LIVE.textContent = data && data.error ? String(data.error) : 'Something went wrong — try again.';
            return;
          }
          signedIn = { email: data.email, name: data.name };
          AUTH_LIVE.textContent = '';
          if ($('#lv-password')) $('#lv-password').value = '';
          await loadState();
          if (!state.profile && $('#lv-name')) $('#lv-name').value = data.name || '';
          showApp();
          track('love');
        } catch (err) {
          AUTH_LIVE.textContent = 'The account server did not answer. Check your connection and try again.';
        }
      });
    }

    if (SIGNOUT) {
      SIGNOUT.addEventListener('click', async () => {
        try {
          await fetch('/api/auth/signout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        } catch (e) { /* ignore */ }
        sessionEnded('You are signed out.');
      });
    }

    const boot = async () => {
      setMode('signin');
      const r = await checkMe();
      if (r.api) {
        if (r.user) {
          signedIn = r.user;
          await loadState();
          showApp();
          return;
        }
        gateOn(false);
        status();
        return;
      }
      if (r.down) gateOn(true);
      else {
        gateOn(false);
        if (AUTH_LIVE) AUTH_LIVE.textContent = 'The account server did not answer. Check your connection and try again.';
      }
      status();
    };
    boot();
  };

  if (document.body && document.body.dataset.page === 'love') initLove();
})();
