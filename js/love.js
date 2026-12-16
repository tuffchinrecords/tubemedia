/* Tube Media Love — a dating social network with an AI wingman, all in the browser. */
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
    const KEY = 'tm_love_v1';
    const CITY = ['Kingston, Jamaica', 'London, UK', 'New York, USA', 'Lagos, Nigeria', 'Accra, Ghana', 'Nairobi, Kenya', 'Johannesburg, South Africa', 'Paris, France', 'Dubai, UAE', 'Toronto, Canada', 'São Paulo, Brazil', 'Mumbai, India'];
    const INTERESTS = ['Music', 'Dancehall', 'Cooking', 'Football', 'Reading', 'Travel', 'Film', 'Art', 'Tech', 'Fitness', 'Business', 'Faith', 'Gardening', 'Photography', 'Volunteering', 'Fashion', 'Gaming', 'Podcasts'];
    const LOOKING = { chat: 'someone to talk to first', serious: 'something serious', fun: 'someone to go out with', friends: 'new friends' };

    const PROFILES = [
      { id: 'amara', name: 'Amara', age: 27, city: 'Kingston, Jamaica', looking: 'chat', interests: ['Music', 'Dancehall', 'Cooking', 'Travel'], bio: 'Designer by day, cook at the weekend. Looking for someone who laughs easily.', likesYou: true },
      { id: 'kwame', name: 'Kwame', age: 30, city: 'Accra, Ghana', looking: 'serious', interests: ['Football', 'Business', 'Tech', 'Music'], bio: 'I build small apps and play football badly on Saturdays.', likesYou: false },
      { id: 'zuri', name: 'Zuri', age: 26, city: 'Nairobi, Kenya', looking: 'chat', interests: ['Reading', 'Photography', 'Travel', 'Podcasts'], bio: 'Photographer with a long reading list. Ask me about the first photo I kept.', likesYou: true },
      { id: 'tariq', name: 'Tariq', age: 32, city: 'London, UK', looking: 'fun', interests: ['Art', 'Film', 'Football', 'Travel'], bio: 'Love a gallery and a late film. Happy to show someone around.', likesYou: false },
      { id: 'nia', name: 'Nia', age: 29, city: 'London, UK', looking: 'serious', interests: ['Gardening', 'Volunteering', 'Reading', 'Cooking'], bio: 'Grow my own herbs, feed my neighbours, read poetry. Looking for something real.', likesYou: true },
      { id: 'leila', name: 'Leila', age: 25, city: 'Dubai, UAE', looking: 'chat', interests: ['Fashion', 'Photography', 'Fitness', 'Music'], bio: 'Morning runner, evening storyteller. Start with a good question.', likesYou: false },
      { id: 'musa', name: 'Musa', age: 28, city: 'Lagos, Nigeria', looking: 'serious', interests: ['Tech', 'Podcasts', 'Business', 'Music'], bio: 'Founder, podcast listener, always planning a trip.', likesYou: true },
      { id: 'ayo', name: 'Ayo', age: 24, city: 'Lagos, Nigeria', looking: 'fun', interests: ['Music', 'Dancehall', 'Fashion', 'Gaming'], bio: 'Music all day. Will drag you to a dance floor.', likesYou: false },
      { id: 'thandi', name: 'Thandi', age: 31, city: 'Johannesburg, South Africa', looking: 'serious', interests: ['Fitness', 'Cooking', 'Volunteering', 'Travel'], bio: 'Runs at sunrise, cooks for a crowd, believes in a plan.', likesYou: true },
      { id: 'diego', name: 'Diego', age: 27, city: 'São Paulo, Brazil', looking: 'fun', interests: ['Music', 'Football', 'Film', 'Gaming'], bio: 'Football on Sunday, cinema on Wednesday.', likesYou: false },
      { id: 'aisha', name: 'Aisha', age: 28, city: 'Nairobi, Kenya', looking: 'chat', interests: ['Faith', 'Reading', 'Volunteering', 'Cooking'], bio: 'Teaches, reads, and always has room for one more at the table.', likesYou: true },
      { id: 'sam', name: 'Sam', age: 33, city: 'Toronto, Canada', looking: 'serious', interests: ['Tech', 'Art', 'Reading', 'Gardening'], bio: 'Quiet nerdy, good with plants. Would rather a long talk than a short date.', likesYou: false },
      { id: 'ravi', name: 'Ravi', age: 29, city: 'Mumbai, India', looking: 'chat', interests: ['Tech', 'Cooking', 'Film', 'Reading'], bio: 'Cook, engineer, film nerd. Ask about my terrible masala recipe.', likesYou: false },
      { id: 'mei', name: 'Mei', age: 26, city: 'Toronto, Canada', looking: 'friends', interests: ['Art', 'Reading', 'Podcasts', 'Gardening'], bio: 'Illustrator. Here for good conversation and new people.', likesYou: true }
    ];

    const state = { profile: null, liked: [], passed: [], matched: [], chats: {}, active: '', tone: 'warm' };
    let signedIn = null;      // { email, name } while signed in to an account
    let localOnly = false;    // true when there is no account server here (static host)
    let saveTimer = 0;
    const LOCAL_KEY = 'tm_love_local';

    const save = () => {
      if (localOnly) {
        try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
        return;
      }
      if (!signedIn) return;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = 0;
        fetch('/api/love/state', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ state: state })
        }).catch(() => { /* the next change will try again */ });
      }, 350);
    };

    const applyState = (s) => {
      state.profile = null;
      state.liked = [];
      state.passed = [];
      state.matched = [];
      state.chats = {};
      state.active = '';
      if (!s || typeof s !== 'object') return;
      if (s.profile && typeof s.profile === 'object') state.profile = s.profile;
      state.liked = Array.isArray(s.liked) ? s.liked : [];
      state.passed = Array.isArray(s.passed) ? s.passed : [];
      state.matched = Array.isArray(s.matched) ? s.matched : [];
      state.chats = s.chats && typeof s.chats === 'object' ? s.chats : {};
      state.active = typeof s.active === 'string' ? s.active : '';
    };
    const byId = (id) => PROFILES.find((p) => p.id === id) || null;
    const first = (n) => String(n || '').split(' ')[0];
    const swatch = (name) => {
      let h = 0;
      for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) % 360;
      return 'hsl(' + h + ', 70%, 62%)';
    };

    /* ---------- tabs ---------- */
    const showTab = (name) => {
      $$('[data-lv-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.lvTab === name)));
      ['profile', 'discover', 'matches'].forEach((k) => {
        const el = $('#lv-' + k);
        if (el) el.hidden = k !== name;
      });
      if (name === 'discover') renderDiscover();
      if (name === 'matches') renderMatches();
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
          if (chosen.has(name)) chosen.delete(name); else if (chosen.size >= 8) { $('#lv-live').textContent = 'Pick up to 8 interests.'; return; } else chosen.add(name);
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
      if (live) live.textContent = localOnly ? 'Saved in this browser. Open Discover to see your matches.' : 'Saved to your account. Open Discover to see your matches.';
      status();
      showTab('discover');
      track('love');
    });

    /* ---------- matchmaking ---------- */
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

    const card = $('#lv-card');
    const notice = $('#lv-notice');
    const setNotice = (text) => {
      if (!notice) return;
      notice.textContent = text || '';
      notice.hidden = !text;
    };

    const renderDiscover = () => {
      if (!card) return;
      card.textContent = '';
      setNotice('');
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
      const pool = PROFILES.filter((p) => state.liked.indexOf(p.id) < 0 && state.passed.indexOf(p.id) < 0);
      if (!pool.length) {
        const h = document.createElement('h3');
        h.className = 'form-title';
        h.textContent = 'That is everyone for now';
        const p = document.createElement('p');
        p.textContent = 'You have seen all ' + PROFILES.length + ' sample people. Tap “Reset my Love data” in the Profile tab to start again.';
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
      pill.textContent = 'AI matchmaking';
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
        if (state.passed.indexOf(p.id) < 0) state.passed.push(p.id);
        save();
        status();
        renderDiscover();
      });
      const like = document.createElement('button');
      like.type = 'button';
      like.className = 'btn btn--sm';
      like.textContent = 'Like';
      like.addEventListener('click', () => {
        if (state.liked.indexOf(p.id) < 0) state.liked.push(p.id);
        if (p.likesYou && state.matched.indexOf(p.id) < 0) state.matched.push(p.id);
        if (p.likesYou) {
          if (!state.chats[p.id] || !state.chats[p.id].length) {
            state.chats[p.id] = [{ from: 'them', text: 'Hey! Good to match — how is your week going?' }];
          }
          state.active = p.id;
          setNotice('It is a match with ' + first(p.name) + '! Open the Matches tab and let the wingman write your first line.');
        } else {
          setNotice('Liked ' + first(p.name) + '. If they like you back, they will show up in Matches.');
        }
        save();
        status();
        renderDiscover();
        track('love');
      });
      const wing = document.createElement('button');
      wing.type = 'button';
      wing.className = 'sky-btn';
      wing.textContent = 'Write my opener';
      wing.addEventListener('click', () => {
        state.active = p.id;
        const tone = $('#lv-tone') ? $('#lv-tone').value : 'warm';
        suggest(openers(p, tone, ''));
        showTab('matches');
      });
      actions.appendChild(like);
      actions.appendChild(pass);
      actions.appendChild(wing);
      card.appendChild(actions);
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
        const target = p || (state.active ? byId(state.active) : null) || { name: 'there', interests: ['your week'] };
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
          if (input) {
            input.value = text;
            input.focus();
          }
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
          }
        });
        row.appendChild(use);
        row.appendChild(copy);
        li.className = 'lv-sug';
        li.appendChild(p);
        li.appendChild(row);
        sugBox.appendChild(li);
      });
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
      const msgs = state.chats[state.active] || [];
      msgs.forEach((m) => {
        const b = document.createElement('div');
        b.className = 'lv-bubble' + (m.from === 'me' ? ' lv-bubble--me' : '');
        b.textContent = m.text;
        thread.appendChild(b);
      });
      thread.scrollTop = thread.scrollHeight;
    };

    const refreshMate = () => {
      const p = byId(state.active);
      if (!p || !chatBox) return;
      if (whoEl) whoEl.textContent = 'Chatting with ' + p.name + ', ' + p.age + ' · ' + p.city;
      renderThread();
    };

    const renderMatches = () => {
      if (listBox) {
        listBox.textContent = '';
        state.matched.forEach((id) => {
          const p = byId(id);
          if (!p) return;
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'chip';
          b.setAttribute('aria-pressed', String(id === state.active));
          b.textContent = p.name;
          b.addEventListener('click', () => {
            state.active = id;
            refreshMate();
            renderMatches();
            const tone = $('#lv-tone') ? $('#lv-tone').value : 'warm';
            const msgs = state.chats[id] || [];
            const last = msgs.length && msgs[msgs.length - 1].from === 'them' ? msgs[msgs.length - 1].text : '';
            suggest(last ? replies(p, tone, last) : openers(p, tone, ''));
          });
          listBox.appendChild(b);
        });
      }
      const has = state.matched.length > 0 && byId(state.active);
      if (emptyMsg) emptyMsg.hidden = state.matched.length > 0;
      if (chatBox) chatBox.hidden = !has;
      if (has) refreshMate();
      if (has && !sugList.length) {
        const p = byId(state.active);
        const tone = $('#lv-tone') ? $('#lv-tone').value : 'warm';
        const msgs = state.chats[state.active] || [];
        const last = msgs.length && msgs[msgs.length - 1].from === 'them' ? msgs[msgs.length - 1].text : '';
        suggest(last ? replies(p, tone, last) : openers(p, tone, ''));
      }
    };

    const send = () => {
      if (!input || !state.active) return;
      const text = input.value.trim().slice(0, 240);
      if (!text) return;
      if (!state.chats[state.active]) state.chats[state.active] = [];
      state.chats[state.active].push({ from: 'me', text: text });
      input.value = '';
      if (feedback) feedback.hidden = true;
      save();
      renderThread();
      suggest([]);
      track('love');
      const p = byId(state.active);
      setTimeout(() => {
        if (!p) return;
        const msgs = state.chats[state.active] || [];
        const theirs = msgs.filter((m) => m.from === 'them').length;
        const pick = [
          'That made me laugh. Okay, your turn: what is one thing you never skip on a Saturday?',
          'I like that. Tell me more — what got you into it?',
          'Good answer. What are you up to this weekend?',
          'You are easy to talk to. What made you join this app?',
          'Okay, I am curious now. What is your best trip so far?'
        ][theirs % 5];
        state.chats[state.active].push({ from: 'them', text: pick });
        save();
        renderThread();
        const tone = $('#lv-tone') ? $('#lv-tone').value : 'warm';
        suggest(replies(p, tone, pick));
      }, 900);
    };

    if ($('#lv-send')) $('#lv-send').addEventListener('click', send);
    if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });

    if ($('#lv-check')) {
      $('#lv-check').addEventListener('click', () => {
        if (!feedback) return;
        const res = checkSentence(input ? input.value : '', byId(state.active));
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
        if (!state.active) return;
        const id = state.active;
        if (state.passed.indexOf(id) < 0) state.passed.push(id);
        state.matched = state.matched.filter((x) => x !== id);
        delete state.chats[id];
        state.active = state.matched[0] || '';
        save();
        status();
        renderMatches();
        const p = byId(id);
        setNotice((p ? 'Blocked ' + p.name : 'Blocked') + '. They are hidden and the chat is gone from this browser.');
        track('love');
      });
    }

    /* ---------- the AI wingman panel ---------- */
    const toneSel = $('#lv-tone');
    if (toneSel) {
      toneSel.value = state.tone || 'warm';
      toneSel.addEventListener('change', () => {
        state.tone = toneSel.value;
        const p = byId(state.active);
        if (p) {
          const msgs = state.chats[state.active] || [];
          const last = msgs.length && msgs[msgs.length - 1].from === 'them' ? msgs[msgs.length - 1].text : '';
          suggest(last ? replies(p, state.tone, last) : openers(p, state.tone, ''));
        }
      });
    }
    if ($('#lv-suggest')) {
      $('#lv-suggest').addEventListener('click', () => {
        const p = byId(state.active) || { name: 'there', interests: ['your week'], likesYou: true };
        const tone = toneSel ? toneSel.value : 'warm';
        const goal = $('#lv-goal') ? $('#lv-goal').value : '';
        const msgs = state.chats[state.active] || [];
        const last = msgs.length && msgs[msgs.length - 1].from === 'them' ? msgs[msgs.length - 1].text : '';
        suggest(last ? replies(p, tone, last).concat(openers(p, tone, goal)).slice(0, 4) : openers(p, tone, goal));
        if (goal && $('#lv-goal')) $('#lv-goal').value = '';
        track('love');
      });
    }

    const status = () => {
      const el = $('#lv-status');
      if (!el) return;
      const who = signedIn ? 'Signed in as ' + signedIn.email + ' · ' : '';
      if (localOnly) {
        el.textContent = who + (state.profile
          ? 'Local only — ' + state.profile.name + ', ' + state.profile.age + ' · ' + state.matched.length + (state.matched.length === 1 ? ' match' : ' matches') + ' · saved in this browser only.'
          : 'Local only — no account, nothing leaves this browser. Fill in your profile to start.');
        return;
      }
      if (!state.profile) { el.textContent = who + 'No Love profile yet — fill in your name, age and interests to start.'; return; }
      el.textContent = who + 'Profile: ' + state.profile.name + ', ' + state.profile.age + ' · ' + state.matched.length + (state.matched.length === 1 ? ' match' : ' matches') + ' · saved to your account · AI runs in your browser.';
    };

    if ($('#lv-reset')) {
      $('#lv-reset').addEventListener('click', () => {
        try { localStorage.removeItem(KEY); localStorage.removeItem(LOCAL_KEY); } catch (e) { /* ignore */ }
        state.profile = null;
        state.liked = [];
        state.passed = [];
        state.matched = [];
        state.chats = {};
        state.active = '';
        save();
        if (live) live.textContent = 'Cleared. Your Love profile, matches and chats are gone from your account.';
        if (card) renderDiscover();
        if (thread) thread.textContent = '';
        if (chatBox) chatBox.hidden = true;
        if (emptyMsg) emptyMsg.hidden = false;
        if (listBox) listBox.textContent = '';
        if (interestBox) {
          chosen.clear();
          $$('button', interestBox).forEach((b) => b.setAttribute('aria-pressed', 'false'));
        }
        status();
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
          ? 'An email address and a password of 8+ characters with at least one letter and one number. Only a scrypt hash of your password is kept on this site’s server — never the password itself, and no email is sent to you.'
          : 'Use the email address and password you signed up with. Your Love profile, matches and chats are kept with your account on this site’s server.';
      }
      if ($('#lv-password')) $('#lv-password').setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
    };

    const syncChips = () => {
      const list = (state.profile && Array.isArray(state.profile.interests)) ? state.profile.interests : [];
      chosen.clear();
      list.forEach((x) => chosen.add(x));
      if (interestBox) $$('button', interestBox).forEach((b) => b.setAttribute('aria-pressed', String(chosen.has(b.textContent))));
    };

    const gateOn = (allowLocal) => {
      if (AUTH) AUTH.hidden = false;
      if (TABS) TABS.hidden = true;
      ['profile', 'discover', 'matches'].forEach((k) => { const el = $('#lv-' + k); if (el) el.hidden = true; });
      if (AUTH_LOCAL) AUTH_LOCAL.hidden = !allowLocal;
      if (SIGNOUT) SIGNOUT.hidden = true;
      if (ACCT_WHO) ACCT_WHO.textContent = '';
    };

    const showApp = () => {
      if (AUTH) AUTH.hidden = true;
      if (TABS) TABS.hidden = false;
      if (SIGNOUT) SIGNOUT.hidden = localOnly;
      if (ACCT_WHO) ACCT_WHO.textContent = signedIn ? 'Signed in as ' + signedIn.email : (localOnly ? 'Local only — not signed in.' : '');
      syncChips();
      loadForm();
      status();
      showTab(state.profile ? 'discover' : 'profile');
      if (state.profile && state.matched.length && !state.active) state.active = state.matched[0];
    };

    const loadState = async () => {
      try {
        const res = await fetch('/api/love/state', { cache: 'no-store', headers: { accept: 'application/json' } });
        if (!res.ok) return;
        const data = await res.json();
        applyState(data && data.state);
      } catch (e) { /* ignore: the page still works, just without the old data */ }
    };

    const checkMe = async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store', headers: { accept: 'application/json' } });
        if (res.status === 401) return { api: true, user: null };
        if (!res.ok) return { api: false, user: null };
        const data = await res.json();
        return { api: true, user: data && data.email ? data : null };
      } catch (e) {
        return { api: false, user: null };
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
          localOnly = false;
          AUTH_LIVE.textContent = '';
          if ($('#lv-password')) $('#lv-password').value = '';
          await loadState();
          if (!state.profile && $('#lv-name')) $('#lv-name').value = data.name || '';
          showApp();
          track('love');
        } catch (err) {
          AUTH_LIVE.textContent = 'The account server did not answer. Tap Run so the preview runs the site’s server, or check your connection and try again.';
        }
      });
    }

    if (AUTH_LOCAL) {
      AUTH_LOCAL.addEventListener('click', () => {
        localOnly = true;
        if (AUTH) AUTH.hidden = true;
        if (TABS) TABS.hidden = false;
        try {
          const raw = localStorage.getItem(LOCAL_KEY);
          if (raw) applyState(JSON.parse(raw));
        } catch (e) { /* ignore */ }
        showApp();
      });
    }

    if (SIGNOUT) {
      SIGNOUT.addEventListener('click', async () => {
        try {
          await fetch('/api/auth/signout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        } catch (e) { /* ignore */ }
        signedIn = null;
        state.profile = null;
        state.liked = [];
        state.passed = [];
        state.matched = [];
        state.chats = {};
        state.active = '';
        if (AUTH_FORM) AUTH_FORM.reset();
        setMode('signin');
        gateOn(false);
        if (AUTH_LIVE) AUTH_LIVE.textContent = 'You are signed out.';
        status();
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
      /* no account server on this host: offer the older local-only version */
      localOnly = true;
      gateOn(true);
      try {
        const raw = localStorage.getItem(LOCAL_KEY);
        if (raw) applyState(JSON.parse(raw));
      } catch (e) { /* ignore */ }
      status();
    };
    boot();
  };

  if (document.body && document.body.dataset.page === 'love') initLove();
})();
