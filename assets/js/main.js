// Affiliate referral capture -- a visitor can land on any page (article,
// video page, homepage) before eventually reaching a product's checkout, so
// this runs site-wide and remembers the code in localStorage until purchase.
// Last-touch attribution: a newer ?ref= always overwrites an older one.
(function captureAffiliateRef() {
  try {
    const params = new URLSearchParams(location.search);
    const ref = params.get('ref');
    if (ref && /^[a-zA-Z0-9_-]{2,40}$/.test(ref)) {
      localStorage.setItem('me_ref_code', ref.toUpperCase());
    }
  } catch (e) {}
})();

// Sticky header shadow on scroll
const header = document.getElementById('siteHeader');
if (header) {
  window.addEventListener('scroll', () => {
    header.classList.toggle('scrolled', window.scrollY > 10);
  }, { passive: true });
}

// Mobile nav toggle
const navToggle = document.getElementById('navToggle');
const mainNav = document.getElementById('mainNav');
if (navToggle && mainNav) {
  // Screen readers hear whether the menu is open; Escape closes it and returns focus to the button.
  navToggle.setAttribute('aria-controls', 'mainNav');
  navToggle.setAttribute('aria-expanded', 'false');
  const setOpen = (open) => {
    mainNav.classList.toggle('open', open);
    navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  navToggle.addEventListener('click', () => {
    const open = !mainNav.classList.contains('open');
    setOpen(open);
    if (open) { const first = mainNav.querySelector('a'); if (first) first.focus(); }
  });
  mainNav.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => setOpen(false));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mainNav.classList.contains('open')) { setOpen(false); navToggle.focus(); }
  });
}

// Reveal on scroll
const revealEls = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window && revealEls.length) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });
  revealEls.forEach(el => io.observe(el));
} else {
  revealEls.forEach(el => el.classList.add('in'));
}

// ---------------------------------------------------------------------------
// Motion layer (2026-12-14): section edges, page transitions (CSS), parallax,
// scroll entrances, cursor spotlight + magnetic buttons, media entrances,
// stat count-up. Everything is scoped under html.fx in style.css, so with
// reduced motion, Save-Data or no JS the site looks exactly as before.
// Rules: never transform #checkoutMount or its parents, never end an entrance
// on a transform (fixed children like Stripe 3DS / sticky buy bar), and remove
// the helper classes once done so the cards' own hover transitions come back.
(function motion() {
  const conn = navigator.connection || {};
  if (!window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches || conn.saveData) return;
  const root = document.documentElement;
  root.classList.add('fx');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // 1) Page transitions: prefetch same-site pages on hover so the CSS view
  //    transition feels instant. HTML pages only (never /t/, /u, worker paths).
  if (HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
    const s = document.createElement('script');
    s.type = 'speculationrules';
    s.textContent = JSON.stringify({ prefetch: [{ source: 'document', eagerness: 'moderate', where: { and: [
      { or: [{ href_matches: '/*.html' }, { href_matches: '/' }] },
      { not: { selector_matches: '[target], [download], .no-prefetch, [href*="admin"]' } }
    ] } }] });
    document.head.appendChild(s);
  }

  // Nothing that holds the payment form, a form, or a fixed widget gets animated.
  const unsafe = (el) => el.closest('#checkoutMount, form, .mo-sticky-buy, #meHelpBotPanel, [data-no-fx]') || el.querySelector('#checkoutMount, iframe, form');

  // 2) Scroll entrances for cards and section heads, staggered per batch.
  //    Only things below the first screen, so the hero (LCP) is never hidden.
  const CARDS = '.lib-card, .wall-card, .video-card, .article-index-card, .course-card:not(.reveal), .type-card, .path-card, .real-comment-card, .vid-card, .ml-card, .door, .section-head, .stats-card .stat, .pace-band .wrap > h2, .faq-item, .author-box';
  const MEDIA = '.lib-card img, .video-card img, .vid-card img, .aic-thumb, .article-index-card img, .article-body figure img, .article-body p > img, .about img, .hero-portrait img';
  const fold = () => window.innerHeight * 0.92;
  let batch = 0, batchTimer = 0;
  const cleanup = (el, cls, ms) => setTimeout(() => { el.classList.remove(cls, 'fx-in'); el.style.removeProperty('--i'); }, ms);
  const enter = (el) => {
    el.style.setProperty('--i', Math.min(batch++, 7));
    clearTimeout(batchTimer); batchTimer = setTimeout(() => { batch = 0; }, 120);
    let done = false;
    const go = () => { if (done) return; done = true; el.classList.add('fx-in'); cleanup(el, el.classList.contains('fx-m') ? 'fx-m' : 'fx-r', 1500); };
    if (el.tagName === 'IMG' && !el.complete) {
      el.addEventListener('load', go, { once: true }); el.addEventListener('error', go, { once: true });
      setTimeout(go, 1200);
    } else go(); // already in its start state since tag(), so no extra frame is needed
  };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); enter(e.target); } });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 }) : null;
  const tag = (scope) => {
    if (!io) return;
    const f = fold();
    scope.querySelectorAll(CARDS + ',' + MEDIA).forEach((el) => {
      if (el.dataset.fx || unsafe(el)) return;
      el.dataset.fx = '1';
      if (el.getBoundingClientRect().top < f) return; // already on screen: leave it alone
      // Inside a sideways-scrolling row (mobile video strips): off-screen cards would never "enter".
      const row = el.parentElement && el.closest('.vid-row, .lib-grid, .wall-grid, [class*="scroller"], [class*="carousel"]');
      if (row && /auto|scroll/.test(getComputedStyle(row).overflowX)) return;
      el.classList.add(el.matches(MEDIA) ? 'fx-m' : 'fx-r');
      io.observe(el);
    });
  };
  tag(document);
  // Cards that other scripts render later (library, wall, related videos).
  if ('MutationObserver' in window) {
    let pending = false;
    new MutationObserver(() => {
      if (pending) return; pending = true;
      requestAnimationFrame(() => { pending = false; tag(document); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  // 3) Section transitions: dark bands rise over the page with rounded,
  //    inset edges that open up as they reach the middle of the screen.
  const sheets = [...document.querySelectorAll('.band-dark, .cta-band, .pace-band.b-dark, .pace-band.b-gold, .youtube-promo, .site-footer')].filter((el) => !unsafe(el));
  sheets.forEach((el) => el.classList.add('fx-sheet'));

  // 4) Parallax: hero decorations drift at different speeds (wide screens only).
  const hero = document.querySelector('.hero, .page-hero, .article-hero');
  const layers = window.innerWidth >= 900 ? [
    ['.hero-portrait', -0.05], ['.hero-ring', 0.09], ['.hero-thumb.t1', -0.16], ['.hero-thumb.t2', 0.14], ['.yt-badge', -0.11]
  ].map(([sel, k]) => [document.querySelector(sel), k]).filter(([el]) => el) : [];

  let ticking = false;
  const frame = () => {
    ticking = false;
    const vh = window.innerHeight, y = window.scrollY;
    sheets.forEach((el) => {
      const top = el.getBoundingClientRect().top;
      if (top > vh || top < -vh) return;
      const p = Math.max(0, Math.min(1, (vh - top) / (vh * 0.55)));
      el.style.setProperty('--p', p.toFixed(3));
    });
    // Measured from the hero's own top, so a box above it (welcome-back card) doesn't shift it early.
    const top = hero ? hero.getBoundingClientRect().top : 0;
    if (hero && top < vh && top > -hero.offsetHeight) {
      const rel = Math.max(0, -top);
      hero.style.setProperty('--hy', rel.toFixed(1));
      layers.forEach(([el, k]) => { el.style.translate = `0 ${(rel * k).toFixed(1)}px`; });
    }
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  frame();

  // 5) Cursor: soft gold spotlight that follows the pointer on cards, and
  //    primary buttons that lean toward it. Mouse/trackpad only.
  if (finePointer) {
    const GLOW = '.lib-card, .video-card, .article-index-card, .course-card, .type-card, .path-card, .vid-card, .door, .real-comment-card, .stats-card, .ml-card';
    let lastCard = null;
    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest && e.target.closest(GLOW);
      if (card && !unsafe(card)) {
        if (!card.querySelector(':scope > .fx-glow')) {
          if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
          const g = document.createElement('span'); g.className = 'fx-glow'; g.setAttribute('aria-hidden', 'true');
          card.appendChild(g);
        }
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        card.style.setProperty('--my', (e.clientY - r.top) + 'px');
        card.classList.add('fx-lit');
      }
      if (lastCard && lastCard !== card) lastCard.classList.remove('fx-lit');
      lastCard = card;

      const btn = e.target.closest && e.target.closest('.btn-primary, .btn-gold, .btn-lg');
      if (btn && !unsafe(btn)) {
        const r = btn.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
        const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
        btn.style.translate = `${(dx * 5).toFixed(1)}px ${(dy * 4).toFixed(1)}px`;
        btn.classList.add('fx-mag');
      }
    }, { passive: true });
    document.addEventListener('pointerout', (e) => {
      const btn = e.target.closest && e.target.closest('.fx-mag');
      if (btn && !btn.contains(e.relatedTarget)) { btn.style.translate = ''; }
      const card = e.target.closest && e.target.closest('.fx-lit');
      if (card && !card.contains(e.relatedTarget)) card.classList.remove('fx-lit');
    }, { passive: true });
  }

  // 6) Stat count-up (homepage stats card). Keeps Arabic digits, ٬ and ٫,
  //    and the words around the number; the real number stays in the HTML.
  const AR = '٠١٢٣٤٥٦٧٨٩';
  const toLatin = (s) => s.replace(/[٠-٩]/g, (d) => AR.indexOf(d));
  const toArabic = (s) => s.replace(/[0-9]/g, (d) => AR[d]);
  const counters = [...document.querySelectorAll('.stats-card .stat strong')];
  if (io && counters.length) {
    const cio = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      cio.unobserve(e.target);
      const el = e.target, orig = el.textContent;
      const m = orig.match(/[٠-٩0-9][٠-٩0-9٬,]*(?:[٫.][٠-٩0-9]+)?/);
      if (!m) return;
      const raw = toLatin(m[0]);
      const grouped = /[٬,]/.test(raw), decSep = m[0].includes('٫') ? '٫' : '.';
      const parts = raw.replace(/[٬,]/g, '').split(/[٫.]/);
      const target = parseFloat(parts.join('.')), decimals = parts[1] ? parts[1].length : 0;
      if (!(target > 1)) return;
      const arabic = /[٠-٩]/.test(m[0]);
      const fmt = (v) => {
        let [i, d] = v.toFixed(decimals).split('.');
        if (grouped) i = i.replace(/\B(?=(\d{3})+(?!\d))/g, arabic ? '٬' : ',');
        let out = d ? i + decSep + d : i;
        return arabic ? toArabic(out) : out;
      };
      el.setAttribute('aria-label', orig);
      const t0 = performance.now(), dur = 1300;
      const step = (now) => {
        const k = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
        el.textContent = orig.replace(m[0], fmt(target * ease));
        if (k < 1) requestAnimationFrame(step); else { el.textContent = orig; el.removeAttribute('aria-label'); }
      };
      requestAnimationFrame(step);
    }), { threshold: 0.6 });
    counters.forEach((el) => cio.observe(el));
  }

  // 7) Reading progress bar on lesson/article pages.
  const body = document.querySelector('.article-body');
  if (body && body.offsetHeight > window.innerHeight * 1.5) {
    const bar = document.createElement('div'); bar.className = 'fx-progress'; bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    const upd = () => {
      const r = body.getBoundingClientRect();
      const k = Math.max(0, Math.min(1, (window.innerHeight * 0.4 - r.top) / r.height));
      bar.style.transform = `scaleX(${k.toFixed(4)})`;
    };
    window.addEventListener('scroll', () => requestAnimationFrame(upd), { passive: true });
    upd();
  }
})();
