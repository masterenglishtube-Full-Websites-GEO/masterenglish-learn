// Learner layer, loaded on every public page:
//  1. counts clicks to YouTube (video vs subscribe) so admin analytics shows which
//     pages feed the channel;
//  2. keeps the learner's progress (articles read, quiz scores, placement level,
//     saved phrases, last page) in localStorage, and syncs it to the account when
//     the visitor is signed in (same me_auth_token as the header login);
//  3. adds a "listen" button to English phrases inside article text (browser
//     speech synthesis, American voice) with an option to save the phrase.
// Other scripts use window.MELearner.recordQuiz(key, score, total) etc.
(function () {
  const API = "https://soft-wave-c3e8-masterenglish-fulfillment.masterenglishtube.workers.dev";
  const SELF = document.currentScript && document.currentScript.src;
  const KEY = "me_progress";
  const TOKEN_KEY = "me_auth_token";

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };

  // ---- events ------------------------------------------------------------
  function track(type, target) {
    if (store.get("me_internal") === "1") return; // Noor's own browser (see track.js)
    const body = JSON.stringify({ event_type: type, target: target || "", path: location.pathname, session_id: store.get("me_sid"), visitor_id: store.get("me_vid") });
    try {
      if (navigator.sendBeacon) navigator.sendBeacon(API + "/track/event", new Blob([body], { type: "text/plain;charset=UTF-8" }));
      else fetch(API + "/track/event", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true });
    } catch (e) {}
  }

  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || a.hasAttribute("data-seek")) return;
    const href = a.href;
    if (!/youtube\.com|youtu\.be/.test(href)) return;
    if (/sub_confirmation/.test(href)) return track("yt_subscribe", href);
    const m = href.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
    track("yt_click", m ? m[1] : href);
    if (m) markWatched(m[1]);
  }, true);

  // Chapter links under an embedded lesson: jump the embed to that moment.
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-seek]");
    if (!a) return;
    const frame = document.querySelector('iframe[src*="/embed/' + a.dataset.video + '"]');
    if (!frame) return;
    e.preventDefault();
    frame.src = frame.src.split("?")[0] + "?start=" + a.dataset.seek + "&autoplay=1";
    frame.scrollIntoView({ behavior: "smooth", block: "center" });
    track("video_play", a.dataset.video + "@" + a.dataset.seek);
    markWatched(a.dataset.video);
  });

  // Plays of embedded lesson videos: the iframe takes focus when clicked.
  window.addEventListener("blur", () => {
    const f = document.activeElement;
    if (f && f.tagName === "IFRAME" && /youtube/.test(f.src)) {
      const m = f.src.match(/embed\/([A-Za-z0-9_-]{11})/);
      track("video_play", m ? m[1] : "");
      if (m) markWatched(m[1]);
    }
  });

  // ---- progress ----------------------------------------------------------
  function load() {
    try { return JSON.parse(store.get(KEY)) || {}; } catch (e) { return {}; }
  }
  const EMPTY = () => ({ read: {}, watched: {}, quizzes: {}, phrases: [], level: null, last: null, daily: {}, speak: {}, review: {}, badges: {}, levels: [], challenge: {}, rest: {}, goal: null, quest: {} });
  let state = Object.assign(EMPTY(), load());
  function fill() { const e = EMPTY(); for (const k of Object.keys(e)) if (state[k] == null) state[k] = e[k]; }
  fill();

  function markWatched(id) {
    state.watched[id] = Date.now();
    save();
    document.dispatchEvent(new CustomEvent("me:progress"));
  }
  let syncTimer = null;

  function save() {
    store.set(KEY, JSON.stringify(state));
    document.dispatchEvent(new CustomEvent("me:progress"));
    const token = store.get(TOKEN_KEY);
    if (!token) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      fetch(API + "/learner/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ progress: state }),
        keepalive: true,
      }).then((r) => r.ok ? r.json() : null).then((d) => {
        if (d && d.progress) { state = d.progress; fill(); store.set(KEY, JSON.stringify(state)); }
      }).catch(() => {});
    }, 1500);
  }

  function pullFromAccount() {
    const token = store.get(TOKEN_KEY);
    if (!token || sessionStorage.getItem("me_progress_pulled")) return;
    fetch(API + "/learner/progress", { headers: { Authorization: "Bearer " + token } })
      .then((r) => r.ok ? r.json() : null)
      .then((d) => {
        try { sessionStorage.setItem("me_progress_pulled", "1"); } catch (e) {}
        if (d && d.progress) save(); // server merges its copy with ours and returns the union
        else if (Object.keys(state.read).length || state.phrases.length) save();
      }).catch(() => {});
  }

  const api = {
    get: () => state,
    recordQuiz(key, score, total) {
      const cur = state.quizzes[key];
      if (!cur || score >= cur.score) state.quizzes[key] = { score, total, ts: Date.now() };
      save();
      track("quiz_done", key + ":" + score + "/" + total);
    },
    setLevel(level, score, extra) {
      if (state.level && state.level.level) state.levels = (state.levels || []).filter((l) => l.ts !== state.level.ts).concat([{ level: state.level.level, score: state.level.score, ts: state.level.ts }]).slice(-20);
      state.level = Object.assign({ level, score, ts: Date.now() }, extra || {}); // extra: learner type + list id
      save();
      track("placement_done", level);
    },
    savePhrase(en, title) {
      if (!en) return;
      state.phrases = state.phrases.filter((p) => p.en.toLowerCase() !== en.toLowerCase());
      state.phrases.unshift({ en, src: location.pathname, title: title || document.title.split("|")[0].trim(), ts: Date.now() });
      state.phrases = state.phrases.slice(0, 300);
      save();
    },
    // "Today's 10 minutes" finished (personal.js): one mark per local day, for the streak.
    markDaily() {
      const key = dayKey(new Date());
      if (state.daily[key]) return;
      state.daily[key] = 1;
      save();
      track("daily_done", key);
    },
    // Speaking practice (speak.html, daily.html): keeps the best score per item; returns it with the old best.
    recordSpeak(key, score) {
      const prev = state.speak[key] || 0;
      if (score > prev) { state.speak[key] = score; save(); }
      return { best: Math.max(prev, score), prev };
    },
    // Phrase review (play.js flashcards): Leitner boxes 0-5, next review after 1, 2, 4, 8, 16 days.
    reviewPhrase(en, knew) {
      const cur = state.review[en] || { box: 0 };
      const box = knew ? Math.min(5, cur.box + 1) : 0;
      state.review[en] = { box, due: Date.now() + [0, 1, 2, 4, 8, 16][box] * 86400000, ts: Date.now() };
      save();
    },
    setGoal(days) { state.goal = { days, ts: Date.now() }; save(); track("goal_set", String(days)); },
    // Word of the week (play.js): the days this week the learner used the word.
    questDay(week, day) { state.quest[week] = state.quest[week] || {}; if (state.quest[week][day]) return false; state.quest[week][day] = 1; save(); return true; },
    dayKey,
    setFlag(field, key, value) { state[field] = state[field] || {}; if (state[field][key]) return false; state[field][key] = value || Date.now(); save(); return true; },
    // Days with any learning, and the streak. One missed day per 7 is a free rest day, so a busy
    // day doesn't break a long streak (the rest days used are saved, the weekly email reads them).
    activeDays() {
      const days = new Set(Object.keys(state.daily || {}));
      const add = (ts) => { if (ts) days.add(dayKey(new Date(+ts))); };
      Object.values(state.read || {}).forEach(add);
      Object.values(state.watched || {}).forEach(add);
      Object.values(state.quizzes || {}).forEach((q) => add(q && q.ts));
      return days;
    },
    streak() {
      const days = api.activeDays(), rest = state.rest || {};
      const d = new Date(), today = days.has(dayKey(d));
      if (!today) d.setDate(d.getDate() - 1);
      let n = 0, lastRest = -99, newRest = null;
      for (let i = 0; i < 1000; i++) {
        const k = dayKey(d);
        if (days.has(k)) n++;
        else if (rest[k] || (n > 0 && i - lastRest >= 7 && days.has(dayKey(new Date(d.getTime() - 86400000))))) {
          lastRest = i;
          if (!rest[k]) newRest = k;
        } else break;
        d.setDate(d.getDate() - 1);
      }
      if (newRest) { state.rest[newRest] = 1; store.set(KEY, JSON.stringify(state)); }
      return { n, today, rested: !!newRest || Object.keys(rest).length > 0 };
    },
    removePhrase(en) {
      state.phrases = state.phrases.filter((p) => p.en !== en);
      save();
    },
    track,
    speak,
  };
  function dayKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  window.MELearner = api;

  // Article, lesson or guide read = 60% scrolled after at least 25 seconds on the page.
  const isArticle = /\/(articles|lessons|guides)\/(?!index)[^/]+\.html$/.test(location.pathname);
  // Course pages open with a question, so their name comes from the breadcrumb (or the page title).
  const crumb = document.querySelector(".article-hero .breadcrumb");
  const pageTitle = location.pathname.includes("/products/")
    ? (crumb ? crumb.textContent.split("←").pop() : document.title.split("|")[0])
    : (document.querySelector("h1") || {}).textContent || document.title;
  if (isArticle || /\/(products|paths|topics|lessons|guides)\//.test(location.pathname)) {
    state.last = { path: location.pathname, title: pageTitle.trim().slice(0, 160), ts: Date.now() };
    store.set(KEY, JSON.stringify(state));
  }
  if (isArticle) {
    const started = Date.now();
    let done = !!state.read[location.pathname];
    window.addEventListener("scroll", () => {
      if (done) return;
      const doc = document.documentElement;
      const pct = (window.scrollY + doc.clientHeight) / Math.max(1, doc.scrollHeight);
      if (pct > 0.6 && Date.now() - started > 25000) {
        done = true;
        state.read[location.pathname] = Date.now();
        save();
      }
    }, { passive: true });
  }

  // ---- listen to English phrases ------------------------------------------
  let voice = null;
  function pickVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = speechSynthesis.getVoices();
    return voices.find((v) => /en[-_]US/i.test(v.lang) && /google|samantha|aria|jenny|natural/i.test(v.name)) ||
      voices.find((v) => /en[-_]US/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
  }
  if ("speechSynthesis" in window) {
    voice = pickVoice();
    speechSynthesis.onvoiceschanged = () => { voice = pickVoice(); };
  }
  function speak(text, onEnd) {
    if (!("speechSynthesis" in window)) return false;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    if (voice) u.voice = voice;
    u.rate = 0.9;
    if (onEnd) u.onend = u.onerror = onEnd;
    speechSynthesis.speak(u);
    return true;
  }

  const SKIP = /^(master english|youtube|google|udemy|coursera|zoom|teams|pdf|ielts|toefl|cefr|chatgpt|ai|in english|ok|a1|a2|b1|b2|c1|c2|the commuter challenge|pace|stripe|whatsapp|linkedin|email|e-?mail)$/i;
  const PHRASE_RE = /[A-Za-z][A-Za-z'’-]*(?:[ \t]*[,]?[ \t]+[A-Za-z][A-Za-z'’-]*)*(?:[ \t]*(?:\.\.\.|…|[?!.]))?/g;

  let toast = null;
  function showToast(text) {
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "me-say-toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.innerHTML = "";
    const label = document.createElement("span");
    label.lang = "en"; label.dir = "ltr";
    label.textContent = "🔊 " + text;
    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    const saved = state.phrases.some((p) => p.en.toLowerCase() === text.toLowerCase());
    saveBtn.textContent = saved ? "✓ محفوظة" : "☆ احفظ العبارة";
    saveBtn.disabled = saved;
    saveBtn.addEventListener("click", () => {
      api.savePhrase(text);
      saveBtn.textContent = "✓ محفوظة";
      saveBtn.disabled = true;
    });
    const link = document.createElement("a");
    link.href = (location.pathname.includes("/articles/") || /\/(paths|topics|lessons|guides)\//.test(location.pathname) ? "../" : "") + "my-learning.html";
    link.textContent = "عباراتي";
    toast.append(label, saveBtn, link);
    toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toast.classList.remove("show"), 6000);
  }

  function addListenButtons() {
    if (!("speechSynthesis" in window)) return;
    if (document.documentElement.lang === "en") return; // English pages: everything is English, no buttons
    const roots = document.querySelectorAll(".article-body .prose, .guide-body");
    roots.forEach((root) => {
      // Dialogue lines and phrase lists: one 🔊 per line that reads the whole line and highlights it
      // while it plays (2026-11-15: a line used to get a button after every half-sentence).
      root.querySelectorAll(".dlg p, .phrases li").forEach((el) => {
        const src = el.matches(".phrases li") ? el.querySelector(".en") : el;
        if (!src) return;
        const clone = src.cloneNode(true);
        clone.querySelectorAll("b, .me-say-btn").forEach((x) => x.remove()); // not the speaker's name
        const line = clone.textContent.replace(/\s+/g, " ").trim();
        if (!/[A-Za-z]{3}/.test(line)) return;
        el.setAttribute("data-no-say", "");
        el.classList.add("me-line");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "me-say-btn";
        btn.setAttribute("aria-label", "استمع: " + line);
        btn.textContent = "🔊";
        btn.addEventListener("click", () => {
          document.querySelectorAll(".me-line.speaking").forEach((x) => x.classList.remove("speaking"));
          el.classList.add("speaking");
          speak(line, () => el.classList.remove("speaking"));
          showToast(line);
          track("tts_play", line.slice(0, 120));
        });
        src.appendChild(btn);
      });
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const p = node.parentElement;
          if (!p || !/[A-Za-z]{2}/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
          if (p.closest("a, button, script, style, code, .en-note, .video-caption, .author-box, .related-links, #relatedVideosWidget, .article-cta, .quiz-choice, .me-say, h1, h2, .breadcrumb, .article-meta, [data-no-say], .lesson-quiz, .quiz-q, .dlg b, .vocab-head")) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach((node) => {
        const text = node.nodeValue;
        PHRASE_RE.lastIndex = 0;
        const parts = [];
        let last = 0, m;
        while ((m = PHRASE_RE.exec(text))) {
          const phrase = m[0].trim();
          const letters = phrase.replace(/[^A-Za-z]/g, "");
          if (letters.length < 3 || SKIP.test(phrase.replace(/[?!.…]+$/, ""))) continue;
          parts.push([m.index, m.index + m[0].length, phrase]);
        }
        if (!parts.length) return;
        const frag = document.createDocumentFragment();
        parts.forEach(([s, e, phrase]) => {
          if (s > last) frag.appendChild(document.createTextNode(text.slice(last, s)));
          const span = document.createElement("span");
          span.className = "me-say";
          span.lang = "en";
          span.textContent = text.slice(s, e);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "me-say-btn";
          btn.setAttribute("aria-label", "استمع: " + phrase);
          btn.textContent = "🔊";
          btn.addEventListener("click", () => {
            speak(phrase);
            showToast(phrase);
            track("tts_play", phrase.slice(0, 120));
          });
          span.appendChild(btn);
          frag.appendChild(span);
          last = e;
        });
        if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
        node.parentNode.replaceChild(frag, node);
      });
    });
  }

  // personal.js (phone tab bar, next step, homepage greeting) and play.js (streak, badges, progress,
  // phrase review) come with every page that has this file.
  function loadPersonal() {
    for (const name of ["personal.js", "play.js", "offers.js"]) {
      if (!SELF || document.querySelector(`script[src*="${name}"]`)) continue;
      const s = document.createElement("script");
      s.src = SELF.replace("learner.js", name);
      s.async = false; // keep the order: play.js uses the tab bar personal.js builds
      document.body.appendChild(s);
    }
  }

  // One floating help button instead of several (help-hub.js), on pages that have the widgets.
  function loadHelpHub() {
    if (!SELF || document.querySelector('script[src*="help-hub.js"]')) return;
    if (!document.querySelector('script[src*="help-bot.js"], script[src*="contact-widget.js"]')) return;
    const s = document.createElement("script");
    s.src = SELF.replace("learner.js", "help-hub.js");
    document.body.appendChild(s);
  }

  function init() {
    addListenButtons();
    pullFromAccount();
    loadPersonal();
    loadHelpHub();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
