// Embedded Stripe Checkout, built before the visitor reaches the payment box (email step only as a fallback).
// Looks for a container with [data-price-slug], containing:
//   #checkoutStep1 (email input + start button) and #checkoutMount (embed target).
(function () {
  const STRIPE_PUBLISHABLE_KEY = "pk_live_YhbsS2Srfbdv7v0W7FLpQmp600ozhyFpLL";
  const API = "https://soft-wave-c3e8-masterenglish-fulfillment.masterenglishtube.workers.dev";

  document.addEventListener("DOMContentLoaded", () => {
    const block = document.querySelector("[data-price-slug]");
    if (!block) return;

    const slug = block.dataset.priceSlug;
    const step1 = block.querySelector("#checkoutStep1");
    const mount = block.querySelector("#checkoutMount");
    const emailInput = block.querySelector("#checkoutEmail");
    const startBtn = block.querySelector("#checkoutStartBtn");
    const errorEl = block.querySelector("#checkoutError");

    if (!step1 || !mount || !emailInput || !startBtn) return;

    // The card form sits in a white box with a "loading" line behind it: Stripe's form is see-through until
    // it is drawn, which looked like an empty green box for seconds (2026-12-23). Its first paint covers the line.
    addStyles();
    const holder = document.createElement("div");
    holder.className = "pay-holder";
    holder.hidden = true;
    holder.innerHTML = `<div class="pay-wait"><b>نفتح نموذج البطاقة الآمن...</b><span>إذا لم يظهر، حدّث الصفحة أو راسل noor@masterenglish.me</span></div>`;
    mount.before(holder);
    holder.appendChild(mount);
    const showForm = (on) => { holder.hidden = !on; step1.style.display = on ? "none" : ""; mount.style.display = on ? "block" : "none"; block.classList.toggle("checkout-open", on); };

    const siteRoot = location.href.replace(/products\/[^/]*$/, "").replace(/[?#].*$/, "");
    let refCode = null;
    try { refCode = localStorage.getItem("me_ref_code"); } catch (e) {}

    // Asks our server for a Stripe session and mounts Stripe's form in the page.
    // email is optional: without it, Stripe's own form asks for it.
    let opening = null;
    let current = null, openedAt = 0, lastEmail;
    function open(email) {
      if (opening) return opening;
      lastEmail = email;
      if (!email) showForm(true); // no flash of the email step before the form replaces it
      const stripeReady = Promise.race([loadStripeJs(), new Promise((_, no) => setTimeout(() => no(new Error("stripe_slow")), 25000))]);
      stripeReady.catch(() => {});
      return (opening = (async () => {
        // Signed-in visitors send their login, so the server fills in their email (2026-11-11).
        const headers = { "Content-Type": "application/json" };
        try { const t = localStorage.getItem("me_auth_token"); if (t) headers.Authorization = "Bearer " + t; } catch (e) {}
        const res = await fetch(API + "/checkout/create", {
          method: "POST",
          headers,
          body: JSON.stringify({ slug, email: email || undefined, origin: siteRoot, ref_code: refCode || undefined }),
        });
        const data = await res.json();
        if (!res.ok || !data.client_secret) throw new Error(data.error || "checkout_failed");
        await stripeReady;
        const stripe = Stripe(STRIPE_PUBLISHABLE_KEY);
        const checkout = await stripe.initEmbeddedCheckout({ clientSecret: data.client_secret });
        // Phones: the green box's side padding left Stripe's form too narrow, so it was cut off
        // on the right (2026-10-29). The open box gets slim padding (style.css .checkout-open).
        showForm(true);
        mount.dir = "ltr";
        checkout.mount(mount);
        current = checkout; openedAt = Date.now();
        afterOpen();
      })().catch((e) => { opening = null; if (!current) showForm(false); throw e; }));
    }

    // Under and above the form, once it is open. The help text used to be inside the email step, which is
    // hidden as soon as the form opens, so nobody at the card fields saw it (2026-12-23).
    const track = (type, target) => { if (window.MELearner) window.MELearner.track(type, target + ":" + slug); };
    let opened = false;
    function afterOpen() {
      if (opened) return;
      opened = true;
      holder.insertAdjacentHTML("beforebegin", `<details class="pay-key"><summary>النموذج بالإنجليزية؟ هذا معنى كل خانة</summary>
        <dl><dt>Email</dt><dd>بريدك، ويصلك عليه الكورس</dd><dt>Card information</dt><dd>رقم البطاقة، ثم تاريخ انتهائها (MM/YY)، ثم الأرقام الثلاثة خلفها (CVC)</dd>
        <dt>Cardholder name</dt><dd>الاسم كما هو مكتوب على البطاقة</dd><dt>Country or region</dt><dd>بلد البطاقة</dd><dt>Pay</dt><dd>ادفع</dd></dl></details>`);
      holder.insertAdjacentHTML("afterend", `<div class="pay-help"><span>🔒 الدفع عبر Stripe، ولا نرى رقم بطاقتك</span>
        <span>إذا لم تنجح بطاقتك: جرّب بطاقة أخرى، أو تأكد أنها مفعّلة للشراء من الإنترنت ومن خارج بلدك، أو راسل <a href="mailto:noor@masterenglish.me">noor@masterenglish.me</a> ونساعدك.</span></div>
        <div class="pay-why"><b>تريد أن تبدأ، وشيء ما يوقفك؟ أخبرنا بضغطة</b><div>
        <button type="button" data-why="price">الاستثمار كبير عليّ الآن</button><button type="button" data-why="card">بطاقتي لا تعمل، أو ليس لدي بطاقة</button>
        <button type="button" data-why="fit">لست متأكداً أنه يناسبني</button><button type="button" data-why="later">أحتاج وقتاً لأفكر</button></div><p role="status"></p></div>`);
      const answers = {
        price: `مفهوم. ابدأ اليوم مجاناً مع <a href="${siteRoot}paths/index.html">مسارات التعلّم</a>، وكل يوم تتدرب فيه استثمار في نفسك.`,
        card: `جرّب بطاقة فيزا أو ماستركارد مفعّلة للشراء من الإنترنت ومن خارج بلدك. إذا لم تنجح، راسل <a href="mailto:noor@masterenglish.me">noor@masterenglish.me</a> واذكر بلدك.`,
        fit: `<a href="${siteRoot}placement-test.html">اختبار المستوى المجاني</a> يقترح لك الكورس الأنسب من إجاباتك.`,
        later: "خذ وقتك. شكراً لأنك أخبرتنا.",
      };
      const why = block.querySelector(".pay-why");
      why.addEventListener("click", (e) => {
        const b = e.target.closest("[data-why]");
        if (!b) return;
        track("offer_view", "why_not:" + b.dataset.why);
        why.querySelectorAll("[data-why]").forEach((x) => { x.disabled = true; x.classList.toggle("on", x === b); });
        why.querySelector("p").innerHTML = answers[b.dataset.why];
      });
      // Two honest counts: the form was really on screen, and someone tapped into its fields.
      if ("IntersectionObserver" in window) {
        const seen = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { seen.disconnect(); track("offer_view", "paybox"); } }, { rootMargin: "-40% 0px -40% 0px" });
        seen.observe(holder);
      }
      let touched = false;
      window.addEventListener("blur", () => setTimeout(() => {
        if (!touched && mount.contains(document.activeElement)) { touched = true; track("offer_click", "pay_touch"); }
      }, 0));
    }

    // Currencies with a fixed rate to the dollar, so the number is never out of date.
    const FIXED = { "Asia/Riyadh": [3.75, "بالريال السعودي"], "Asia/Dubai": [3.6725, "بالدرهم الإماراتي"], "Asia/Qatar": [3.64, "بالريال القطري"],
      "Asia/Bahrain": [0.376, "بالدينار البحريني"], "Asia/Muscat": [0.3845, "بالريال العُماني"], "Asia/Amman": [0.709, "بالدينار الأردني"] };
    try {
      const rate = FIXED[Intl.DateTimeFormat().resolvedOptions().timeZone], line = block.querySelector(".price-line:not(.price-line-compare)");
      const usd = rate && line && Number((line.textContent.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).match(/\d+/g) || []).join("|"));
      if (usd) line.insertAdjacentHTML("afterend", `<div class="pay-local">حوالي ${String(Math.round(usd * rate[0])).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d])} ${rate[1]}</div>`);
    } catch (e) {}

    // The server closes an unpaid form after 2 hours (that sends the reminder email). Someone who
    // keeps the page open longer gets a fresh form when they come back to the tab (2026-11-29).
    function refreshIfOld(mins) {
      if (!current || Date.now() - openedAt < (mins || 100) * 60 * 1000 || document.visibilityState === "hidden") return;
      try { current.destroy(); } catch (e) {}
      current = null; opening = null;
      open(lastEmail).catch(() => {});
    }
    document.addEventListener("visibilitychange", () => refreshIfOld(100));
    setInterval(() => refreshIfOld(118), 60 * 1000); // while they watch: only right before it would close

    // Noor, 2026-11-11: the form should be there already, not a grey loading screen after a click.
    // Stripe needs 2 to 4 seconds to build its form, so it is built before the visitor reaches the
    // box: when the box is about two screens away, or at once when a buy shortcut is pressed.
    // Stripe's form asks for the email itself. If this fails, the email step below stays as before.
    const early = () => open().catch(() => {});
    document.addEventListener("me:buy", early);
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { io.disconnect(); early(); }
      }, { rootMargin: "200% 0px" });
      io.observe(block);
    } else {
      early();
    }

    startBtn.addEventListener("click", async () => {
      const email = emailInput.value.trim();
      errorEl.textContent = "";

      if (!email || !email.includes("@")) {
        errorEl.textContent = "الرجاء إدخال بريد إلكتروني صحيح.";
        return;
      }

      startBtn.disabled = true;
      startBtn.textContent = "جارِ التحضير...";
      try {
        await open(email);
      } catch (e) {
        errorEl.textContent = "حدث خطأ أثناء تحضير الدفع. حاول مرة أخرى أو راسلنا على noor@masterenglish.me";
        startBtn.disabled = false;
        startBtn.textContent = "ابدأ الآن";
      }
    });
  });

  function addStyles() {
    const st = document.createElement("style");
    st.textContent = `.pay-holder{position:relative;min-height:420px;margin:16px auto 0;background:#fff;border-radius:12px;overflow:hidden}
.pay-holder[hidden]{display:none}.pay-holder #checkoutMount{position:relative;z-index:1;margin:0 auto!important}
.pay-wait{position:absolute;inset:0 0 auto;padding:70px 20px 0;color:#14161d;text-align:center}
.pay-wait b{display:block;font-size:16px}.pay-wait span{display:block;margin-top:12px;font-size:13.5px;color:#4d5562;opacity:0;animation:payLate .3s 12s forwards}
@keyframes payLate{to{opacity:1}}
.pay-local{margin:-10px 0 18px;font-size:14.5px;color:#fff}
.pay-key{margin:16px auto 0;text-align:start;font-size:14.5px;color:#fff;padding:0 8px}.pay-key summary{cursor:pointer;text-align:center;padding:10px 0;color:var(--gold);font-weight:700}
.pay-key dl{margin:4px 0 0;display:grid;grid-template-columns:auto 1fr;gap:6px 14px}.pay-key dt{direction:ltr;text-align:end;font-weight:700}.pay-key dd{margin:0}
.pay-help{display:grid;gap:6px;margin:16px auto 0;padding:0 10px;font-size:13.5px;line-height:1.7;color:#e3eee9}
.pay-why{margin:18px 8px 4px;padding-top:16px;border-top:1px solid rgba(255,255,255,.2);color:#fff}
.pay-why div{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:10px}
.pay-why button{min-height:44px;padding:8px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.5);background:transparent;color:#fff;font:inherit;font-size:14px;cursor:pointer}
.pay-why button:disabled{opacity:.55;cursor:default}.pay-why button.on{opacity:1;background:#fff;color:#14161d}
.pay-why p{margin:12px 0 0!important;color:#fff!important;font-size:14.5px}`;
    document.head.appendChild(st);
  }

  let stripeJs = null;
  function loadStripeJs() {
    if (stripeJs) return stripeJs;
    return (stripeJs = new Promise((resolve, reject) => {
      if (window.Stripe) return resolve();
      const script = document.createElement("script");
      script.src = "https://js.stripe.com/v3/";
      script.onload = resolve;
      script.onerror = () => { stripeJs = null; reject(); };
      document.head.appendChild(script);
    }));
  }
  // Fetch Stripe's script as soon as the page is idle, so the form opens quickly after the email.
  const warm = () => { if (document.querySelector("[data-price-slug]")) loadStripeJs().catch(() => {}); };
  if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 3000 }); else setTimeout(warm, 1500);
})();
