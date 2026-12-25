// Site-wide visitor login: a small header widget offering "Sign in with
// Google" (one click) or a magic-link email fallback. Purely opt-in --
// nothing on the site is gated behind it. Once logged in, every future
// pageview (see track.js) carries the visitor's token, so their browsing
// gets attached to their real profile in admin.html instead of staying
// anonymous.
(function () {
  const API = "https://soft-wave-c3e8-masterenglish-fulfillment.masterenglishtube.workers.dev";
  const GOOGLE_CLIENT_ID = "564162958911-lf8strh07g2oilos6srha0hj95d04o55.apps.googleusercontent.com";
  const TOKEN_KEY = "me_auth_token";

  function getSessionId() {
    try {
      return localStorage.getItem("me_sid") || null;
    } catch (e) {
      return null;
    }
  }

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch (e) {
      return null;
    }
  }

  function setToken(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch (e) {}
  }

  function clearToken() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch (e) {}
  }

  let btn, panel, googleBtnWrap, emailForm, statusEl, menuEl, headLabel;

  function loadGoogleScript(cb) {
    if (window.google && window.google.accounts) return cb();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = cb;
    document.head.appendChild(s);
  }

  async function handleGoogleCredential(response) {
    statusEl.textContent = "جارِ تسجيل الدخول...";
    statusEl.className = "";
    try {
      const res = await fetch(API + "/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: response.credential, session_id: getSessionId() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "failed");
      setToken(data.token);
      renderLoggedIn(data.name, data.email);
      panel.classList.remove("open");
    } catch (e) {
      statusEl.textContent = "حدث خطأ، حاول مرة أخرى";
      statusEl.className = "me-auth-error";
    }
  }

  function renderGoogleButton() {
    loadGoogleScript(() => {
      try {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleGoogleCredential,
        });
        googleBtnWrap.innerHTML = "";
        window.google.accounts.id.renderButton(googleBtnWrap, {
          theme: "outline",
          size: "large",
          text: "signin_with",
          locale: "ar",
        });
      } catch (e) {}
    });
  }

  function renderLoggedOut() {
    btn.textContent = "تسجيل الدخول";
    btn.classList.remove("me-auth-logged-in");
    headLabel.textContent = "تسجيل الدخول";
    googleBtnWrap.style.display = "";
    document.querySelector(".me-auth-divider").style.display = "";
    emailForm.style.display = "";
    menuEl.classList.remove("open");
  }

  function renderLoggedIn(name, email) {
    const label = name || (email ? email.split("@")[0] : "حسابي");
    btn.textContent = `مرحباً، ${label}`;
    btn.classList.add("me-auth-logged-in");
    headLabel.textContent = label;
    googleBtnWrap.style.display = "none";
    document.querySelector(".me-auth-divider").style.display = "none";
    emailForm.style.display = "none";
    menuEl.classList.add("open");
  }

  async function checkLoginState() {
    const token = getToken();
    if (!token) {
      renderLoggedOut();
      return;
    }
    try {
      const res = await fetch(API + "/auth/me", {
        headers: { Authorization: "Bearer " + token },
      });
      const data = await res.json();
      if (data.logged_in) {
        renderLoggedIn(data.name, data.email);
      } else {
        clearToken();
        renderLoggedOut();
      }
    } catch (e) {
      // Network hiccup -- don't log the visitor out over a transient error.
    }
  }

  function positionPanel() {
    const rect = btn.getBoundingClientRect();
    panel.style.top = rect.bottom + 8 + "px";
    // getBoundingClientRect() is always physical (LTR) pixels regardless of
    // page direction, so anchor with physical `left`/`right`, not a logical
    // property -- mixing the two here previously pushed the panel off-screen.
    const panelWidth = 300;
    let left = rect.left;
    left = Math.min(left, window.innerWidth - panelWidth - 12);
    left = Math.max(left, 12);
    panel.style.right = "auto";
    panel.style.left = left + "px";
  }

  document.addEventListener("DOMContentLoaded", () => {
    const headerInner = document.querySelector(".header-inner");
    if (!headerInner) return;
    const ctaBtn = headerInner.querySelector(".btn-nav");

    btn = document.createElement("button");
    btn.id = "meAuthBtn";
    btn.type = "button";
    btn.textContent = "تسجيل الدخول";

    if (ctaBtn) {
      ctaBtn.parentNode.insertBefore(btn, ctaBtn);
    } else {
      headerInner.appendChild(btn);
    }

    panel = document.createElement("div");
    panel.id = "meAuthPanel";
    panel.innerHTML = `
      <div class="me-auth-head">
        <strong id="meAuthHeadLabel">تسجيل الدخول</strong>
        <button type="button" id="meAuthClose" aria-label="إغلاق">&times;</button>
      </div>
      <div id="meAuthGoogleBtn"></div>
      <p class="me-auth-divider">أو</p>
      <form id="meAuthEmailForm">
        <input type="email" id="meAuthEmail" required placeholder="بريدك الإلكتروني">
        <button type="submit" id="meAuthSubmit">أرسل رابط الدخول</button>
      </form>
      <div class="me-auth-menu" id="meAuthMenu">
        <p style="font-size:13px; color:var(--ink-soft); margin:0 0 10px;">أنت مسجل الدخول</p>
        <button type="button" id="meAuthLogout">تسجيل الخروج</button>
      </div>
      <p id="meAuthStatus"></p>
    `;
    document.body.appendChild(panel);

    googleBtnWrap = document.getElementById("meAuthGoogleBtn");
    emailForm = document.getElementById("meAuthEmailForm");
    statusEl = document.getElementById("meAuthStatus");
    menuEl = document.getElementById("meAuthMenu");
    headLabel = document.getElementById("meAuthHeadLabel");

    btn.addEventListener("click", () => {
      const willOpen = !panel.classList.contains("open");
      if (willOpen) {
        positionPanel();
        if (!btn.classList.contains("me-auth-logged-in")) renderGoogleButton();
      }
      panel.classList.toggle("open", willOpen);
    });

    document.getElementById("meAuthClose").addEventListener("click", () => {
      panel.classList.remove("open");
    });

    document.getElementById("meAuthLogout").addEventListener("click", async () => {
      const token = getToken();
      clearToken();
      renderLoggedOut();
      panel.classList.remove("open");
      if (token) {
        fetch(API + "/auth/logout", {
          method: "POST",
          headers: { Authorization: "Bearer " + token },
        }).catch(() => {});
      }
    });

    emailForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("meAuthEmail").value.trim();
      const submitBtn = document.getElementById("meAuthSubmit");
      if (!email || !email.includes("@")) {
        statusEl.textContent = "الرجاء إدخال بريد إلكتروني صحيح";
        statusEl.className = "me-auth-error";
        return;
      }
      submitBtn.disabled = true;
      statusEl.textContent = "جارِ الإرسال...";
      statusEl.className = "";
      try {
        const res = await fetch(API + "/auth/request-link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, session_id: getSessionId() }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          statusEl.textContent = data.detail || "حدث خطأ، حاول مرة أخرى";
          statusEl.className = "me-auth-error";
        } else {
          statusEl.textContent = `أرسلنا رابط الدخول إلى ${email} ✉️ لم يصلك خلال دقائق؟ تحقق من مجلد الرسائل غير المرغوب فيها (Spam)، وإذا لم تجده هناك أيضاً راسلنا على noor@masterenglish.me.`;
          statusEl.className = "me-auth-success";
          emailForm.reset();
        }
      } catch (e) {
        statusEl.textContent = "حدث خطأ تقني، حاول مرة أخرى";
        statusEl.className = "me-auth-error";
      } finally {
        submitBtn.disabled = false;
      }
    });

    checkLoginState();
  });
})();

// Full-inbox notice (Noor, 2026-12-25): someone whose email bounces because it is full, but who still
// visits the site, is told here, since no email can reach them. Asked once per visit (POST /mail/status);
// "later" hides it for 3 days, "I emptied it" switches Noor's emails back on.
(function () {
  const API = "https://soft-wave-c3e8-masterenglish-fulfillment.masterenglishtube.workers.dev";
  const get = (s, k) => { try { return s.getItem(k); } catch (e) { return null; } };
  const set = (s, k, v) => { try { s.setItem(k, v); } catch (e) {} };
  const token = get(localStorage, "me_auth_token"), vid = get(localStorage, "me_vid");
  if (!token && !vid) return; // first visit: nobody we know
  if (Number(get(localStorage, "me_inbox_later")) > Date.now()) return;

  const ask = (extra) => fetch(API + "/mail/status", {
    method: "POST",
    headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}),
    body: JSON.stringify(Object.assign({ visitor_id: vid }, extra)),
  }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));

  function show(d) {
    const header = document.getElementById("siteHeader");
    if (!header || document.getElementById("meInbox")) return;
    const box = document.createElement("section");
    box.id = "meInbox";
    box.dir = "rtl";
    box.setAttribute("aria-label", "تنبيه عن بريدك");
    box.innerHTML = `<style>
      #meInbox{background:#fff3d4;border-bottom:2px solid #f4b82e;color:#2a1c00;padding:16px 18px;font-size:16px;line-height:1.8}
      #meInbox .in{max-width:900px;margin:0 auto}
      #meInbox strong{display:block;font-size:18px}
      #meInbox p{margin:4px 0 12px}
      #meInbox bdi{font-weight:700}
      #meInbox .row{display:flex;flex-wrap:wrap;gap:10px}
      #meInbox a,#meInbox button{font:inherit;font-weight:700;border-radius:8px;padding:9px 16px;min-height:44px;cursor:pointer;border:1px solid #2a1c00;background:none;color:#2a1c00;text-decoration:none}
      #meInbox .main{background:#2a1c00;color:#fff}
      #meInbox button.later{border-color:transparent;text-decoration:underline}
    </style><div class="in"><strong>حاولت أن أراسلك، لكن رسائلي لا تصل إليك</strong>
      <p>يبدو أن مساحة بريدك <bdi class="who" dir="ltr"></bdi> ممتلئة. أفرغ جزءاً منها لتصلك دروسي من جديد: احذف الرسائل القديمة والملفات الكبيرة، ثم أفرغ سلة المهملات.<span class="g"></span><br>نور</p>
      <div class="row"><a class="main" target="_blank" rel="noopener" href="https://one.google.com/storage">افتح مساحة التخزين</a><button type="button" class="done">أفرغت بريدي</button><button type="button" class="later">لاحقاً</button></div></div>`;
    box.querySelector(".who").textContent = d.hint || "";
    if (d.gmail) box.querySelector(".g").textContent = " في Gmail، الصور وملفات Google Drive تأخذ من المساحة نفسها.";
    else { box.querySelector("a.main").remove(); box.querySelector(".done").classList.add("main"); }
    box.querySelector(".later").addEventListener("click", () => {
      set(localStorage, "me_inbox_later", String(Date.now() + 3 * 864e5));
      box.remove();
    });
    const done = box.querySelector(".done");
    done.addEventListener("click", () => {
      done.disabled = true;
      ask({ cleared: true }).then(() => {
        set(sessionStorage, "me_inbox", "ok");
        box.querySelector(".in").innerHTML = "<strong>شكراً! ستصلك رسائلي من جديد.</strong>";
        setTimeout(() => box.remove(), 6000);
      }).catch(() => { done.disabled = false; done.textContent = "لم ينجح، حاول مرة أخرى"; });
    });
    header.insertAdjacentElement("afterend", box);
  }

  function start() {
    const known = get(sessionStorage, "me_inbox");
    if (known === "ok") return;
    if (known) { try { show(JSON.parse(known)); } catch (e) {} return; }
    ask().then((d) => {
      set(sessionStorage, "me_inbox", d.inbox_full ? JSON.stringify({ hint: d.hint, gmail: d.gmail }) : "ok");
      if (d.inbox_full) show(d);
    }).catch(() => {});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
