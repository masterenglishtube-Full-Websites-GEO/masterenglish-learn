// Waiting list form on the Executive English Core pages (registration closed for now, 2026-12-23).
// The worker saves the person and alerts Noor and the admins (POST /course/waitlist).
(function () {
  const API = "https://soft-wave-c3e8-masterenglish-fulfillment.masterenglishtube.workers.dev";
  const form = document.getElementById("waitlistForm");
  if (!form) return;
  const status = document.getElementById("waitlistStatus");
  const btn = form.querySelector("button");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    btn.disabled = true;
    status.textContent = "لحظة...";
    let session = "";
    try { session = localStorage.getItem("me_sid") || ""; } catch (err) {}
    try {
      const res = await fetch(API + "/course/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: document.getElementById("waitlistEmail").value.trim(),
          situation: document.getElementById("waitlistSituation").value.trim(),
          page: location.pathname, session_id: session,
        }),
      });
      if (res.status === 400) { status.textContent = "تأكد من كتابة بريدك بشكل صحيح."; btn.disabled = false; return; }
      if (!res.ok) throw new Error("failed");
      form.style.display = "none";
      status.textContent = "أنت الآن في قائمة الانتظار. نراسلك حين يفتح التسجيل.";
    } catch (err) {
      status.innerHTML = 'لم نستطع الحفظ. حاول مرة أخرى، أو راسل <a href="mailto:noor@masterenglish.me" style="color:var(--gold);">noor@masterenglish.me</a>.';
      btn.disabled = false;
    }
  });
})();
