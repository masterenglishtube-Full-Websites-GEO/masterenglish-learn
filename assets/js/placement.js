// Placement test (placement-test.html): 25 questions, then 5 goals questions (each answer
// picks the next question), then an email address. The level, learner type, first lesson and the
// course that fits are shown right away (2026-12-22: about 4 in 10 never clicked through from the
// email); the answers with explanations go by email, via the Worker's /placement/result.
// Answers are picked, then confirmed with «تأكيد»; «رجوع» goes back to change one.
(function () {
  const QUESTIONS = JSON.parse(document.getElementById("ptQuestions").textContent);
  const GOALS = JSON.parse(document.getElementById("ptGoals").textContent);
  const API = "https://soft-wave-c3e8-masterenglish-fulfillment.masterenglishtube.workers.dev";
  const GOOGLE_CLIENT_ID = "564162958911-lf8strh07g2oilos6srha0hj95d04o55.apps.googleusercontent.com";
  const AR = "٠١٢٣٤٥٦٧٨٩", ar = (n) => String(n).replace(/[0-9]/g, (d) => AR[d]);
  const $ = (id) => document.getElementById(id);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  const ERRORS = {
    invalid_email: "هذا البريد لا يبدو صحيحاً. تأكد منه وحاول مرة أخرى.",
    rate_limited: "أرسلنا النتيجة إلى هذا البريد عدة مرات خلال الساعة الأخيرة. تفقد البريد الوارد ومجلد Spam.",
    rate_limited_ip: "أُرسلت نتائج كثيرة من هذا الجهاز خلال الساعة الأخيرة. حاول بعد قليل.",
    send_failed: "تعذّر إرسال الرسالة الآن. حاول بعد قليل، أو راسلنا على noor@masterenglish.me",
    invalid_token: "لم يكتمل تسجيل الدخول بحساب Google. حاول مرة أخرى.",
    login_required: "انتهت جلسة تسجيل الدخول. اكتب بريدك أو سجّل الدخول بحساب Google.",
  };
  let i = 0, score = 0, level = "";
  const answers = [];
  const orders = []; // shuffled option order per question, kept when the visitor goes back
  let picked = null; // the option chosen on screen, not yet confirmed
  const gPath = [GOALS.start]; // goals questions asked so far, in order
  const gAns = {}; // goals question id -> option id
  let lastSend = null; // the request body to repeat when the visitor asks to resend

  function shuffle(a) { a = a.slice(); for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; }

  function only(id) {
    ["ptStart", "ptRun", "ptGoalsIntro", "ptGoalsRun", "ptGate", "ptSent"].forEach((x) => { $(x).hidden = x !== id; });
  }

  // Choice buttons that select (aria-pressed) instead of moving on; onPick enables «تأكيد».
  function choices(box, opts, current, onPick) {
    box.innerHTML = "";
    opts.forEach((opt) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "quiz-choice"; b.dir = "auto"; b.textContent = opt.label;
      b.setAttribute("aria-pressed", String(opt.value === current));
      b.addEventListener("click", () => {
        box.querySelectorAll(".quiz-choice").forEach((x) => x.setAttribute("aria-pressed", "false"));
        b.setAttribute("aria-pressed", "true");
        onPick(opt.value);
      });
      box.appendChild(b);
    });
  }

  function show() {
    const q = QUESTIONS[i];
    only("ptRun");
    $("ptCount").textContent = `السؤال ${ar(i + 1)} من ${ar(QUESTIONS.length)}`;
    $("ptLevelTag").textContent = q.level;
    $("ptBar").style.width = (i / QUESTIONS.length * 100) + "%";
    $("ptQ").textContent = q.q;
    $("ptSayWrap").hidden = !q.say;
    $("ptSayFallback").hidden = true;
    if (!orders[i]) orders[i] = shuffle(q.o.map((label, idx) => ({ label, value: idx }))).concat([{ label: "لا أعرف", value: -1 }]);
    picked = answers[i] === undefined ? null : answers[i];
    $("ptNext").disabled = picked === null;
    $("ptNext").textContent = i === QUESTIONS.length - 1 ? "تأكيد وإنهاء الاختبار" : "تأكيد";
    $("ptBack").style.visibility = i === 0 ? "hidden" : "visible";
    choices($("ptChoices"), orders[i], picked, (v) => { picked = v; $("ptNext").disabled = false; });
  }

  $("ptNext").addEventListener("click", () => {
    if (picked === null) return;
    answers[i] = picked;
    if (i < QUESTIONS.length - 1) { i++; show(); } else {
      if (!testDoneSent && window.MELearner) { testDoneSent = true; window.MELearner.track("test_done", String(answers.filter((a, k) => a === QUESTIONS[k].a).length)); }
      goalsIntro();
    }
  });
  $("ptBack").addEventListener("click", () => { if (i > 0) { i--; show(); } });
  let testDoneSent = false;

  // Goals: every branch has GOALS.steps questions; only the answers on the current path are sent.
  function goalsIntro() {
    only("ptGoalsIntro");
    $("pt").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $("ptGoalsGo").addEventListener("click", showGoal);
  $("ptGoalsBackToTest").addEventListener("click", () => { i = QUESTIONS.length - 1; show(); });

  function showGoal() {
    const id = gPath[gPath.length - 1], q = GOALS.q[id];
    only("ptGoalsRun");
    $("ptGCount").textContent = `سؤال ${ar(gPath.length)} من ${ar(GOALS.steps)}`;
    $("ptGBar").style.width = ((gPath.length - 1) / GOALS.steps * 100) + "%";
    $("ptGQ").textContent = q.t;
    picked = gAns[id] === undefined ? null : gAns[id];
    $("ptGNext").disabled = picked === null;
    const opt = q.o.find((o) => o.id === picked);
    $("ptGNext").textContent = (picked === null ? !q.o[0].next : !(opt && opt.next)) ? "تأكيد وإرسال" : "تأكيد";
    const reply = (v) => { const o = q.o.find((x) => x.id === v); $("ptGReply").textContent = (o && o.r) || ""; $("ptGReply").hidden = !(o && o.r); };
    reply(picked);
    choices($("ptGChoices"), q.o.map((o) => ({ label: o.t, value: o.id })), picked, (v) => {
      picked = v;
      $("ptGNext").disabled = false;
      $("ptGNext").textContent = q.o.find((o) => o.id === v).next ? "تأكيد" : "تأكيد وإرسال";
      reply(v);
    });
  }

  // What the plan covers, shown before the email step.
  function teaser() {
    const label = (qid) => { const q = GOALS.q[qid], o = q && q.o.find((x) => x.id === gAns[qid]); return o ? o.t : ""; };
    const second = gPath[1] ? label(gPath[1]) : "";
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const cells = [
      ["هدفك", [label("goal"), second].filter(Boolean).join(" · ")],
      ["وقت تعلّمك", label("time")],
    ].filter((c) => c[1]).map((c) => `<div><span>${c[0]}</span><b>${esc(c[1])}</b></div>`);
    cells.push(`<div><span>مستواك ونوعك كمتعلم</span><b class="pt-lock">●●● · ●●●●●</b><small>في الخطوة التالية</small></div>`);
    cells.push(`<div><span>قائمة دروسك</span><b>مرتبة لمستواك ونوعك</b><small>في الخطوة التالية</small></div>`);
    $("ptTeaser").innerHTML = cells.join("");
  }

  $("ptGNext").addEventListener("click", () => {
    if (picked === null) return;
    const id = gPath[gPath.length - 1];
    gAns[id] = picked;
    const next = GOALS.q[id].o.find((o) => o.id === picked).next;
    if (next) { gPath.push(next); showGoal(); } else {
      if (window.MELearner) window.MELearner.track("goals_done", Object.values(goals()).join(">"));
      finish();
    }
  });
  $("ptGBack").addEventListener("click", () => {
    if (gPath.length > 1) { gPath.pop(); showGoal(); } else goalsIntro();
  });
  const goals = () => Object.fromEntries(gPath.filter((id) => gAns[id] !== undefined).map((id) => [id, gAns[id]]));

  // Listening questions play a real recording (q.audio). The device's own text-to-speech
  // (Arabic or robotic voices on many phones, sometimes silence) is only the fallback.
  let player = null;
  $("ptSay").addEventListener("click", () => {
    const q = QUESTIONS[i];
    const fallback = () => {
      const ok = window.MELearner && window.MELearner.speak(q.say);
      if (!ok) { $("ptSayFallback").hidden = false; $("ptSayFallback").textContent = "(متصفحك لا يدعم الصوت، الجملة: " + q.say + ")"; }
    };
    if (!q.audio) return fallback();
    if (player) player.pause();
    player = new Audio(q.audio);
    player.play().catch(fallback);
  });

  function levelFor(s) { return s <= 5 ? "A1" : s <= 10 ? "A2" : s <= 15 ? "B1" : s <= 20 ? "B2" : "C1"; }

  // The result is shown once the Worker has accepted and emailed it (see sent()).
  function finish() {
    score = answers.filter((a, k) => a === QUESTIONS[k].a).length;
    level = levelFor(score);
    teaser();
    only("ptGate");
    $("pt").scrollIntoView({ behavior: "smooth", block: "start" });
    const token = store.get("me_auth_token");
    if (token) {
      fetch(API + "/auth/me", { headers: { Authorization: "Bearer " + token } }).then((r) => r.json()).then((d) => {
        if (!d.logged_in || !d.email) return;
        $("ptAccountEmail").textContent = d.email;
        $("ptAccount").hidden = false;
        $("ptChoose").hidden = true;
      }).catch(() => {});
    }
    loadGoogle();
  }

  function loadGoogle() {
    const render = () => {
      google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => send({ credential: r.credential }) });
      google.accounts.id.renderButton($("ptGoogle"), { theme: "filled_blue", size: "large", shape: "pill", text: "continue_with", locale: "ar", width: 300 });
    };
    if (window.google && window.google.accounts) return render();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = render;
    document.head.appendChild(s);
  }

  function status(el, text, isError) { el.textContent = text || ""; el.className = "pt-status" + (isError ? " error" : ""); }

  async function send(extra, statusEl) {
    statusEl = statusEl || $("ptStatus");
    status(statusEl, "جارِ تحضير نتيجتك...");
    document.querySelectorAll("#ptGate button, #ptSent button").forEach((b) => { b.disabled = true; });
    const headers = { "Content-Type": "application/json" };
    if (extra.use_account) headers.Authorization = "Bearer " + store.get("me_auth_token");
    try {
      const res = await fetch(API + "/placement/result", {
        method: "POST", headers, body: JSON.stringify({ answers, goals: goals(), session_id: store.get("me_sid"), ...extra }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) throw new Error(d.error || "send_failed");
      if (d.token) store.set("me_auth_token", d.token);
      lastSend = extra.credential ? { use_account: true } : extra; // Google visitors are signed in now
      sent(d.email, d);
    } catch (e) {
      status(statusEl, ERRORS[e.message] || ERRORS.send_failed, true);
    } finally {
      document.querySelectorAll("#ptGate button, #ptSent button").forEach((b) => { b.disabled = false; });
    }
  }

  function sent(email, d) {
    only("ptSent");
    $("ptSentTo").textContent = email;
    status($("ptSentStatus"), "");
    const domain = email.split("@")[1] || "";
    const inbox = /gmail|googlemail/.test(domain) ? "https://mail.google.com/mail/u/0/#search/from%3Anoor%40masterenglish.me"
      : /hotmail|outlook|live|msn/.test(domain) ? "https://outlook.live.com/mail/0/"
      : /yahoo/.test(domain) ? "https://mail.yahoo.com/" : /icloud|me\.com/.test(domain) ? "https://www.icloud.com/mail/" : "";
    $("ptOpenMail").hidden = !inbox;
    if (inbox) $("ptOpenMail").href = inbox;
    if (window.MELearner) window.MELearner.setLevel(level, score, d && d.avatar ? { avatar: d.avatar, list: d.list, rec: d.rec || null } : null);
    showResult(d || {});
    sampleLesson((d || {}).rec);
    $("pt").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Level, type and the first lesson of their own list, on the page itself.
  const LEVEL_NAMES = { A1: "مبتدئ", A2: "مبتدئ متقدم", B1: "متوسط", B2: "فوق المتوسط", C1: "متقدم" };
  function showResult(d) {
    const T = (x) => window.MELearner && window.MELearner.track("next_step", x);
    const type = (GOALS.types || {})[d.avatar];
    const list = /^[a-z]+-[abc][12]$/.test(d.list || "") ? `plans/${d.list}.html` : "paths/index.html";
    $("ptResult").innerHTML = `<div class="pt-res">
      <p style="margin:0;">مستواك التقريبي</p><span class="lv">${level}</span>
      <h2>${LEVEL_NAMES[level]}${type ? ` · «${type.name}»` : ""}</h2>
      ${type ? `<p>${type.focus}</p>` : ""}
      <p class="first" id="ptFirst" hidden></p>
      <a class="btn btn-primary btn-lg" id="ptStart1" href="${list}">ابدأ الدرس الأول ←</a><br>
      <a class="pt-link" id="ptList" href="${list}">افتح قائمة دروسي كاملة</a></div>`;
    $("ptStart1").addEventListener("click", () => T("result:lesson1"));
    $("ptList").addEventListener("click", () => T("result:list"));
    T("result:shown");
    if (!d.list) return;
    // The first item of the list (same file the comeback emails use): [id or path, title, address].
    fetch("plans/lessons.json").then((r) => r.json()).then((all) => {
      const first = (all[d.list] || []).find((x) => level !== "A1" || !/where-to-start|4iIxIdzxbzI/.test(x[0]));
      if (!first || !/^https:\/\/www\.(masterenglish\.me|youtube\.com)\//.test(first[2])) return;
      $("ptFirst").textContent = "درسك الأول: " + first[1]; $("ptFirst").hidden = false;
      const a = $("ptStart1");
      a.href = first[2].replace("https://www.masterenglish.me/", "");
      if (/youtube/.test(first[2])) { a.target = "_blank"; a.rel = "noopener"; }
    }).catch(() => {});
  }

  // The course their answers point to, with the reason in their own words.
  function courseCard(rec) {
    const all = (window.MEOffers || {}).COURSES || {};
    const g = goals();
    const why = ((GOALS.why || []).find(([q, o, slug]) => g[q] === o && slug === rec) || [])[3];
    if (rec === "pace") {
      return { page: "pace-executive.html", cta: "تعرّف على PACE", html: `<h3>لأنك تعمل في منصب قيادي</h3><p>PACE تدريب فردي مباشر مع نور، على اجتماعاتك وعروضك الحقيقية. بالتقديم، ويبدأ بمكالمة تشخيص قصيرة.</p>` };
    }
    const c = all[rec] || all.pronunciation;
    if (!c) return { page: "courses.html", cta: "شاهد الكورسات", html: "<h3>كورسات أتقن الإنجليزية</h3><p>لكل هدف كورس مرتب بالشرح العربي.</p>" };
    return { page: c.page, cta: "شاهد الكورس", html: `<h3>الكورس الذي يناسب إجاباتك: <bdi>${c.name}</bdi></h3><p>${why ? `من إجاباتك: ${why}.` : c.why + "."}</p><p>${c.has.slice(0, 2).join(" · ")} · ${c.price}$ مرة واحدة.</p>` };
  }

  // A 2-minute free lesson right after the result (Noor, 2026-11-15): celebrate finishing the test,
  // teach one surprising thing (the American flap T), give one thing to solve, celebrate the try,
  // then celebrate the right answer. Ends with the full lesson and the pronunciation course.
  function sampleLesson(rec) {
    if ($("ptSample")) return;
    const T = (type, target) => window.MELearner && window.MELearner.track(type, target);
    const say = (t) => window.MELearner && window.MELearner.speak(t);
    const css = document.createElement("style");
    css.textContent = `
      #ptSample { margin: 26px 0 0; text-align: right; }
      #ptSample .ps-card { background: #fff; border: 1px solid var(--border); border-radius: var(--radius); padding: 18px 18px 16px; margin: 0 0 14px; animation: psIn .45s ease both; }
      #ptSample .ps-cheer { background: var(--accent-light); border: none; text-align: center; }
      #ptSample .ps-cheer .big { font-size: 34px; display: block; animation: psPop .6s ease both; }
      #ptSample h3 { margin: 0 0 8px; font-size: 18px; }
      #ptSample p { margin: 0 0 10px; line-height: 1.8; }
      #ptSample .ps-say { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 4px; }
      #ptSample .ps-say button, #ptSample .ps-opts button { font: inherit; border: 1px solid var(--border); background: var(--paper); border-radius: 999px; padding: 8px 14px; cursor: pointer; }
      #ptSample .ps-say button span, #ptSample .ps-opts button { direction: ltr; unicode-bidi: isolate; }
      #ptSample .ps-opts { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin: 10px 0; }
      #ptSample .ps-opts button { border-radius: 12px; font-weight: 700; font-size: 17px; }
      #ptSample .ps-opts button.right { background: #e3f4ea; border-color: #2e8b57; }
      #ptSample .ps-opts button.wrong { background: #fbe9e7; border-color: #d9534f; }
      #ptSample .ps-msg { min-height: 1em; margin: 6px 0 0; font-weight: 700; }
      #ptSample .ps-msg.win { animation: psPop .5s ease both; }
      #ptSample .ps-next { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
      @keyframes psIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
      @keyframes psPop { 0% { transform: scale(.6); opacity: 0; } 70% { transform: scale(1.12); opacity: 1; } 100% { transform: scale(1); } }
      @media (prefers-reduced-motion: reduce) { #ptSample * { animation: none !important; } }`;
    document.head.appendChild(css);

    const box = document.createElement("div");
    box.id = "ptSample";
    box.innerHTML = `
      <div class="ps-card ps-cheer"><span class="big">🎉</span><h3>أحسنت! أنهيت الاختبار كاملاً</h3>
        <p>كثيرون يبدؤون ولا يكملون، وأنت أكملت. خذ هدية صغيرة: درس من دقيقتين.</p></div>
      <div class="ps-card"><h3>لماذا يقول الأمريكي water «وُدَر»؟</h3>
        <p>حين يأتي حرف T بين حرفين متحركين، ولا يكون في مقطع مشدد، يلفظه الأمريكيون مثل D خفيفة وسريعة. لهذا قد لا تعرف كلمة تحفظها جيداً حين تسمعها في فيلم.</p>
        <div class="ps-say">
          <button type="button" data-say="water"><span>🔊 water</span></button>
          <button type="button" data-say="better"><span>🔊 better</span></button>
          <button type="button" data-say="get it"><span>🔊 get it</span></button>
        </div>
        <p style="font-size:14px; color:var(--ink-soft); margin:6px 0 0;">لكن في أول الكلمة تبقى T قوية: <span lang="en">time, table</span>.</p></div>
      <div class="ps-card" id="psQ"><h3>دورك: في أي كلمة تُلفظ T مثل D خفيفة؟</h3>
        <div class="ps-opts">
          <button type="button" data-a="time">time</button><button type="button" data-a="city">city</button>
          <button type="button" data-a="stop">stop</button><button type="button" data-a="street">street</button>
        </div>
        <p class="ps-msg" id="psMsg" role="status" aria-live="polite"></p>
        <p class="ps-msg" id="psWin" role="status" aria-live="polite"></p></div>`;
    $("ptSent").appendChild(box);

    box.querySelectorAll("[data-say]").forEach((b) => b.addEventListener("click", () => say(b.dataset.say)));
    let tried = false;
    box.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => {
      const right = b.dataset.a === "city";
      if (!tried) { tried = true; $("psMsg").textContent = "👏 رائع أنك جرّبت! كل محاولة تدرّب أذنك."; }
      b.classList.add(right ? "right" : "wrong");
      say(b.dataset.a);
      if (!right) {
        $("psWin").className = "ps-msg";
        $("psWin").textContent = b.dataset.a === "time" ? "في time حرف T في أول الكلمة، فيبقى قوياً. جرّب كلمة أخرى." : `في ${b.dataset.a} حرف T بجانب حرف ساكن (s أو r)، فيبقى قوياً. جرّب كلمة أخرى.`;
        T("quiz_done", "sample_flap_t:wrong:" + b.dataset.a);
        return;
      }
      box.querySelectorAll("[data-a]").forEach((x) => { x.disabled = true; });
      $("psWin").className = "ps-msg win";
      $("psWin").innerHTML = "✅ إجابة صحيحة! <span lang=\"en\">city</span> تُسمع «سِدي». أذنك الآن تلتقط ما لا ينتبه له أغلب المتعلمين.";
      T("quiz_done", "sample_flap_t:right");
    }));
    // Always there, not only after the right answer (2026-12-22).
    const next = document.createElement("div");
    next.className = "ps-card";
    const c = courseCard(rec);
    next.innerHTML = `${c.html}
      <div class="ps-next"><a class="btn btn-primary" href="${c.page}?utm_source=site&utm_campaign=test_result" data-next="sample:course:${rec || ""}">${c.cta}</a>
      <a class="btn btn-ghost" href="lessons/american-t-sound-pronunciation.html" data-next="sample:lesson">الدرس المجاني الكامل عن T</a></div>`;
    $("psQ").after(next);
    next.querySelectorAll("[data-next]").forEach((a) => a.addEventListener("click", () => T("next_step", a.dataset.next)));
    T("next_step", "sample:shown");
  }

  // Typo check for common providers: "gmial.com" -> "gmail.com"
  const DOMAINS = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "icloud.com", "live.com", "msn.com", "aol.com", "outlook.sa", "hotmail.fr"];
  function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, x) => [x]);
    for (let y = 1; y <= b.length; y++) d[0][y] = y;
    for (let x = 1; x <= a.length; x++) for (let y = 1; y <= b.length; y++) {
      d[x][y] = Math.min(d[x - 1][y] + 1, d[x][y - 1] + 1, d[x - 1][y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1));
    }
    return d[a.length][b.length];
  }
  function suggestion(email) {
    const at = email.lastIndexOf("@");
    if (at < 1) return null;
    if (/^www\./i.test(email)) return email.slice(4); // "www.name@gmail.com" is almost always a typo
    const dom = email.slice(at + 1).toLowerCase();
    if (DOMAINS.includes(dom)) return null;
    let best = null;
    DOMAINS.forEach((x) => { const n = distance(dom, x); if (n > 0 && n <= 2 && (!best || n < best.n)) best = { x, n }; });
    return best ? email.slice(0, at + 1) + best.x : null;
  }

  let confirmedTypo = "";
  $("ptEmailForm").addEventListener("submit", (e) => {
    e.preventDefault();
    // A pasted link brings "mailto:" (one result bounced on 2026-10-04); spaces and <> too.
    const email = $("ptEmail").value.trim().toLowerCase().replace(/^mailto:/, "").replace(/^<|>$/g, "").replace(/\s+/g, "");
    $("ptEmail").value = email;
    $("ptSuggest").hidden = true;
    if (!/^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return status($("ptStatus"), ERRORS.invalid_email, true);
    const fix = suggestion(email);
    if (fix && confirmedTypo !== email) {
      status($("ptStatus"), "");
      const box = $("ptSuggest");
      box.innerHTML = "هل تقصد <button type=\"button\" dir=\"ltr\"></button>؟ أو <button type=\"button\">أرسل إلى ما كتبتُ</button>";
      const [useFix, keep] = box.querySelectorAll("button");
      useFix.textContent = fix;
      useFix.addEventListener("click", () => { $("ptEmail").value = fix; box.hidden = true; send({ email: fix }); });
      keep.addEventListener("click", () => { confirmedTypo = email; box.hidden = true; send({ email }); });
      box.hidden = false;
      return;
    }
    send({ email });
  });

  $("ptSendAccount").addEventListener("click", () => send({ use_account: true }));
  $("ptUseOther").addEventListener("click", () => { $("ptAccount").hidden = true; $("ptChoose").hidden = false; $("ptEmail").focus(); });
  $("ptResend").addEventListener("click", () => { if (lastSend) send(lastSend, $("ptSentStatus")); });
  $("ptGateBack").addEventListener("click", showGoal);
  $("ptChange").addEventListener("click", () => {
    only("ptGate");
    $("ptAccount").hidden = true; $("ptChoose").hidden = false;
    status($("ptStatus"), "");
    $("ptEmail").focus(); $("ptEmail").select();
  });

  $("ptGo").addEventListener("click", () => { if (window.MELearner) window.MELearner.track("test_start", ""); show(); });
})();
