/* © 2026 Click Digital Agency — concept, design & development. All rights reserved.
   No copying, reuse or redistribution without prior written permission. */
/* =========================================================
   Dr. MAG — site behaviour + booking engine
   ========================================================= */
(() => {
  "use strict";

  /* ---------------------------------------------------------
     CONFIG — edit these values before launch
     --------------------------------------------------------- */
  const CONFIG = {
    phone: "+201099533990",
    whatsapp: "201099533990", // international format, no "+"

    // Optional: URL that receives each booking as JSON (POST), e.g. a Google Apps Script,
    // Formspree, Make/Zapier webhook or your clinic system. Leave "" to send bookings via WhatsApp.
    bookingEndpoint: "",

    payments: {
      instapay: "",     // InstaPay address, e.g. "drmag@instapay"  (empty = details sent on WhatsApp)
      vodafoneCash: "", // Vodafone Cash wallet, e.g. "01099533990" (empty = details sent on WhatsApp)
      cardLink: ""      // Secure payment link (Paymob / Kashier / Fawry…) that supports Apple Pay & Google Pay
    },

    // Weekly schedule per clinic — weekday numbers: 0 Sun, 1 Mon, 2 Tue, 3 Wed, 4 Thu, 5 Fri, 6 Sat.
    // Hours are 24h; "to" is the time of the last appointment's end. Update to the real schedule.
    branches: {
      heliopolis: { days: [6, 2], from: 14, to: 21, maps: "Heliopolis, Cairo, Egypt" },
      newcairo:   { days: [0, 3], from: 14, to: 21, maps: "Fifth Settlement, New Cairo, Egypt" },
      october:    { days: [1, 4], from: 14, to: 21, maps: "Sheikh Zayed City, Giza, Egypt" }
    },
    slotMinutes: 30,
    bookingWindowDays: 60,
    minLeadHours: 2
  };

  const SERVICES = ["consult", "lips", "fillers", "botox", "biostim", "poly", "derm", "renew"];
  const BRANCHES = ["heliopolis", "newcairo", "october"];
  const PAY = ["cash", "instapay", "vf", "apple", "google"];
  const STEPS = 5;

  const html = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const store = {
    get(k, s = localStorage) { try { return JSON.parse(s.getItem(k)); } catch (e) { return null; } },
    set(k, v, s = localStorage) { try { s.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };

  /* ---------------------------------------------------------
     i18n
     --------------------------------------------------------- */
  let lang = "en";
  const t = (key) => {
    const d = window.I18N[lang] || window.I18N.en;
    const v = d[key] !== undefined ? d[key] : window.I18N.en[key];
    return v !== undefined ? v : key;
  };
  const fmt = (str, vars) => String(str).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ""));
  const locale = () => (lang === "ar" ? "ar-EG" : "en-GB");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function detectLang() {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "ar" || q === "en") return q;
    const saved = store.get("mag_lang");
    if (saved === "ar" || saved === "en") return saved;
    return (navigator.language || "").toLowerCase().startsWith("ar") ? "ar" : "en";
  }

  function applyLang(l) {
    lang = l;
    html.lang = l;
    html.dir = l === "ar" ? "rtl" : "ltr";
    $$("[data-i18n]").forEach((el) => { const v = t(el.dataset.i18n); if (typeof v === "string") el.textContent = v; });
    $$("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    $$("[data-i18n-attr]").forEach((el) => {
      el.dataset.i18nAttr.split(";").forEach((pair) => {
        const [attr, key] = pair.split(":");
        if (attr && key) el.setAttribute(attr.trim(), t(key.trim()));
      });
    });
    document.title = t("meta.title");
    const md = $('meta[name="description"]');
    if (md) md.setAttribute("content", t("meta.desc"));
    const toggle = $("[data-lang-toggle]");
    if (toggle) toggle.setAttribute("aria-label", l === "ar" ? "Switch to English" : "التحويل للعربية");
    updateWaLinks();
    store.set("mag_lang", l);
    const url = new URL(location.href);
    url.searchParams.set("lang", l);
    history.replaceState(history.state, "", url);
    renderNextSlot();
    if (bk.isOpen) renderBooking();
  }

  function waUrl(text) {
    return `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(text)}`;
  }
  function updateWaLinks() {
    const greet = lang === "ar" ? "أهلًا فريق د. MAG، عندي استفسار." : "Hello Dr. MAG team, I have a question.";
    $$("[data-wa-link]").forEach((a) => { a.href = waUrl(greet); });
  }

  /* ---------------------------------------------------------
     Intro + hero
     --------------------------------------------------------- */
  function startIntro() {
    const intro = $("#intro");
    const ready = () => html.classList.add("is-ready");
    if (!intro || reduceMotion || html.classList.contains("no-intro")) {
      if (intro) intro.remove();
      requestAnimationFrame(ready);
      return;
    }
    store.set("mag_intro", 1, sessionStorage);
    setTimeout(() => {
      intro.classList.add("is-done");
      setTimeout(ready, 250);
      setTimeout(() => intro.remove(), 1400);
    }, 1300);
  }

  /* ---------------------------------------------------------
     Header, menu, floating actions
     --------------------------------------------------------- */
  const header = $("#header");
  const menu = $("#mobile-menu");
  const burger = $("[data-menu-toggle]");
  const fab = $(".fab-wa");
  const mbar = $(".mobile-bar");
  let lastY = 0;

  function onScroll() {
    const y = window.scrollY;
    header.classList.toggle("is-scrolled", y > 30);
    if (!menu.hidden || y < 700) header.classList.remove("is-hidden");
    else if (y > lastY + 6) header.classList.add("is-hidden");
    else if (y < lastY - 6) header.classList.remove("is-hidden");
    const past = y > window.innerHeight * 0.6;
    fab.classList.toggle("is-visible", past);
    mbar.classList.toggle("is-visible", past);
    lastY = y;
  }

  function setMenu(open) {
    menu.hidden = !open;
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.body.classList.toggle("is-locked", open);
    if (open) header.classList.remove("is-hidden");
  }

  /* ---------------------------------------------------------
     Reveal, counters, marquee, cards
     --------------------------------------------------------- */
  function setupReveal() {
    const els = $$("[data-anim]");
    if (reduceMotion || !("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("is-in")); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    els.forEach((e) => { if (!e.closest(".hero")) io.observe(e); });
    // hero items reveal after intro
    const heroEls = $$(".hero [data-anim]");
    const showHero = () => heroEls.forEach((e) => e.classList.add("is-in"));
    if (html.classList.contains("is-ready")) showHero();
    else new MutationObserver((m, obs) => { if (html.classList.contains("is-ready")) { showHero(); obs.disconnect(); } })
      .observe(html, { attributes: true, attributeFilter: ["class"] });
  }

  function setupCounters() {
    const els = $$(".counter");
    const run = (el) => {
      const end = +el.dataset.count, suf = el.dataset.suffix || "";
      if (reduceMotion) { el.textContent = end + suf; return; }
      const t0 = performance.now(), dur = 1600;
      const tick = (now) => {
        const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(end * e) + suf;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if (!("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { run(en.target); io.unobserve(en.target); } });
    }, { threshold: 0.6 });
    els.forEach((e) => io.observe(e));
  }

  function setupMarquee() {
    const track = $(".marquee__track");
    if (!track) return;
    const base = track.innerHTML;
    track.innerHTML = base + base + base + base;
  }

  function setupTreatments() {
    const tabs = $$(".tab");
    const cards = $$(".tr-card");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const f = tab.dataset.filter;
        tabs.forEach((x) => { const on = x === tab; x.classList.toggle("is-active", on); x.setAttribute("aria-selected", String(on)); });
        cards.forEach((c) => {
          const show = f === "all" || c.dataset.cat.split(" ").includes(f);
          c.classList.toggle("is-hidden", !show);
          if (show) { c.classList.remove("is-entering"); void c.offsetWidth; c.classList.add("is-entering"); c.classList.add("is-in"); }
        });
      });
    });
    if (finePointer) {
      cards.forEach((c) => c.addEventListener("pointermove", (e) => {
        const r = c.getBoundingClientRect();
        c.style.setProperty("--mx", `${e.clientX - r.left}px`);
        c.style.setProperty("--my", `${e.clientY - r.top}px`);
      }));
    }
  }

  function setupMagnetic() {
    if (!finePointer || reduceMotion) return;
    $$("[data-magnetic]").forEach((b) => {
      b.addEventListener("pointermove", (e) => {
        const r = b.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.18, y = (e.clientY - r.top - r.height / 2) * 0.3;
        b.style.transform = `translate(${x}px, ${y}px)`;
      });
      b.addEventListener("pointerleave", () => { b.style.transform = ""; });
    });
  }

  function setupCompare() {
    const stage = $(".compare__stage");
    const range = $(".compare__range");
    if (!stage || !range) return;
    const set = (v) => { stage.style.setProperty("--pos", `${v}%`); };
    range.addEventListener("input", () => set(range.value));
    // gentle hint animation the first time it is seen
    if (reduceMotion || !("IntersectionObserver" in window)) return;
    let touched = false;
    range.addEventListener("pointerdown", () => { touched = true; }, { once: true });
    const io = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      const frames = [50, 28, 72, 50];
      let i = 0;
      const step = () => {
        if (touched || i >= frames.length - 1) return;
        const from = frames[i], to = frames[i + 1], t0 = performance.now(), dur = 700;
        const tick = (now) => {
          if (touched) return;
          const p = Math.min(1, (now - t0) / dur), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
          const v = from + (to - from) * e;
          set(v); range.value = v;
          if (p < 1) requestAnimationFrame(tick); else { i++; setTimeout(step, 120); }
        };
        requestAnimationFrame(tick);
      };
      setTimeout(step, 900);
    }, { threshold: 0.6 });
    io.observe(stage);
  }

  function setupFaq() {
    $$(".qa").forEach((d) => {
      const s = $("summary", d), a = $(".qa__a", d);
      s.addEventListener("click", (e) => {
        e.preventDefault();
        if (d.dataset.busy) return;
        if (reduceMotion) { d.open = !d.open; return; }
        d.dataset.busy = "1";
        const done = () => { a.style.cssText = ""; delete d.dataset.busy; };
        if (d.open) {
          a.style.height = a.scrollHeight + "px";
          requestAnimationFrame(() => {
            a.style.transition = "height .45s cubic-bezier(.22,1,.36,1), opacity .3s"; a.style.height = "0px"; a.style.opacity = "0";
          });
          setTimeout(() => { d.open = false; done(); }, 460);
        } else {
          d.open = true;
          const h = a.scrollHeight;
          a.style.height = "0px"; a.style.opacity = "0";
          requestAnimationFrame(() => {
            a.style.transition = "height .5s cubic-bezier(.22,1,.36,1), opacity .5s"; a.style.height = h + "px"; a.style.opacity = "1";
          });
          setTimeout(done, 520);
        }
      });
    });
  }

  function setupActiveNav() {
    const links = $$(".nav a");
    const map = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
    if (!("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          links.forEach((l) => l.classList.remove("is-active"));
          const l = map.get(en.target.id);
          if (l) l.classList.add("is-active");
        }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    map.forEach((_, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
  }

  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-on"), 2400);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch (_) { /* ignore */ }
      ta.remove();
    }
    toast(t("toast.copied"));
  }

  /* =========================================================
     BOOKING
     ========================================================= */
  const bk = {
    isOpen: false,
    step: 0,
    dir: 1,
    lastFocus: null,
    calMonth: null,
    result: null,
    data: { service: "", branch: "", date: "", time: "", name: "", phone: "", email: "", visit: "first", notes: "", consent: false, pay: "" }
  };
  const el = {
    root: $("#booking"),
    panel: $(".booking__panel"),
    progress: $("#bk-progress"),
    step: $("#bk-step"),
    form: $("#bk-form"),
    summary: $("#bk-summary"),
    foot: $("#bk-foot"),
    back: $("#bk-back"),
    next: $("#bk-next"),
    error: $("#bk-error")
  };

  /* ---- dates ---- */
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = () => startOfDay(new Date());
  const lastDay = () => { const d = today(); d.setDate(d.getDate() + CONFIG.bookingWindowDays); return d; };

  function slotsFor(dateStr, branch) {
    const cfg = CONFIG.branches[branch];
    if (!cfg || !dateStr) return [];
    const day = parseYmd(dateStr);
    if (!cfg.days.includes(day.getDay())) return [];
    const out = [];
    const minTime = Date.now() + CONFIG.minLeadHours * 3600 * 1000;
    for (let m = cfg.from * 60; m + CONFIG.slotMinutes <= cfg.to * 60; m += CONFIG.slotMinutes) {
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(m / 60), m % 60);
      if (at.getTime() >= minTime) out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
    }
    return out;
  }
  function isDayAvailable(d, branch) {
    if (d < today() || d > lastDay()) return false;
    return slotsFor(ymd(d), branch).length > 0;
  }
  const timeLabel = (hhmm) => {
    const [h, m] = hhmm.split(":").map(Number);
    return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(2026, 0, 1, h, m));
  };
  const dateLabel = (s, opts = { weekday: "long", day: "numeric", month: "long" }) => new Intl.DateTimeFormat(locale(), opts).format(parseYmd(s));
  const dayNames = (style) => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale(), { weekday: style }).format(new Date(2026, 11, 19 + i))); // Sat → Fri
  const weekdayName = (n, style = "short") => new Intl.DateTimeFormat(locale(), { weekday: style }).format(new Date(2026, 11, 20 + n)); // 20 Dec 2026 = Sunday

  /* ---- next available slot (hero shortcut, computed from CONFIG.branches) ---- */
  function findNextSlot() {
    const start = today();
    for (let i = 0; i <= CONFIG.bookingWindowDays; i++) {
      const ds = ymd(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      let best = null;
      BRANCHES.forEach((b) => {
        const first = slotsFor(ds, b)[0];
        if (first && (!best || first < best.time)) best = { date: ds, time: first, branch: b };
      });
      if (best) return best;
    }
    return null;
  }
  function renderNextSlot() {
    const btn = $("#next-slot"), when = $("#next-slot-when");
    if (!btn || !when) return;
    const n = findNextSlot();
    if (!n) { btn.hidden = true; return; }
    const diff = Math.round((parseYmd(n.date) - today()) / 864e5);
    const day = diff === 0 ? t("next.today") : diff === 1 ? t("next.tomorrow")
      : dateLabel(n.date, { weekday: "short", day: "numeric", month: "short" });
    const text = `${day} · ${timeLabel(n.time)} · ${brName(n.branch)}`;
    when.textContent = text;
    btn.dataset.bookBranch = n.branch;
    btn.dataset.bookDate = n.date;
    btn.dataset.bookTime = n.time;
    btn.setAttribute("aria-label", fmt(t("next.aria"), { when: text }));
    btn.hidden = false;
  }

  /* ---- phone ---- */
  const normDigits = (s) => String(s)
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
  function normPhone(raw) {
    let p = normDigits(raw).replace(/[\s\-().]/g, "");
    if (/^\+?20|^0020/.test(p) || /^01/.test(p)) {
      const eg = p.replace(/^(\+20|0020|20)/, "").replace(/^0?/, "0");
      if (/^01[0125]\d{8}$/.test(eg)) return "+20" + eg.slice(1);
      return null;
    }
    if (/^(\+|00)\d{8,15}$/.test(p)) return "+" + p.replace(/^(\+|00)/, "");
    return null;
  }
  const validEmail = (e) => !e || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

  /* ---- persistence ---- */
  function saveDraft() { store.set("mag_draft", bk.data, sessionStorage); }
  function loadDraft() {
    const d = store.get("mag_draft", sessionStorage);
    if (!d) return;
    Object.keys(bk.data).forEach((k) => { if (d[k] !== undefined) bk.data[k] = d[k]; });
    if (bk.data.date && parseYmd(bk.data.date) < today()) bk.data.date = "";
    if (!bk.data.date || !slotsFor(bk.data.date, bk.data.branch).includes(bk.data.time)) bk.data.time = "";
  }

  /* ---- open / close ---- */
  function openBooking(prefill = {}) {
    if (prefill.service && SERVICES.includes(prefill.service)) bk.data.service = prefill.service;
    if (prefill.branch && BRANCHES.includes(prefill.branch)) {
      if (bk.data.branch !== prefill.branch) { bk.data.date = ""; bk.data.time = ""; }
      bk.data.branch = prefill.branch;
      // "Next available" shortcut: preselect the slot only if it is still bookable
      if (prefill.date && slotsFor(prefill.date, prefill.branch).includes(prefill.time)) {
        bk.data.date = prefill.date;
        bk.data.time = prefill.time;
      }
    }
    bk.result = null;
    bk.step = !bk.data.service ? 0 : !bk.data.branch ? 1 : 2;
    bk.dir = 1;
    bk.calMonth = null;
    saveDraft();
    if (!menu.hidden) setMenu(false);
    bk.lastFocus = document.activeElement;
    el.root.hidden = false;
    el.root.classList.remove("is-closing");
    document.body.classList.add("is-locked");
    bk.isOpen = true;
    if (!history.state || history.state.mag !== "booking") history.pushState({ mag: "booking" }, "", "#booking");
    renderBooking();
    requestAnimationFrame(() => { const h = $(".step-title", el.step); if (h) h.focus({ preventScroll: true }); });
  }

  function closeBooking(fromHistory = false) {
    if (!bk.isOpen) return;
    bk.isOpen = false;
    if (!fromHistory && history.state && history.state.mag === "booking") { history.back(); }
    el.root.classList.add("is-closing");
    setTimeout(() => {
      el.root.hidden = true;
      el.root.classList.remove("is-closing");
      document.body.classList.remove("is-locked");
      if (bk.result) resetAfterBooking();
      if (bk.lastFocus && bk.lastFocus.focus) bk.lastFocus.focus({ preventScroll: true });
    }, reduceMotion ? 0 : 340);
  }

  /* ---- render ---- */
  function renderBooking() {
    renderProgress();
    renderSummary();
    el.error.textContent = "";
    el.error.classList.remove("is-on");
    el.panel.classList.toggle("is-success", !!bk.result);
    if (bk.result) { renderSuccess(); return; }
    el.foot.hidden = false;
    const views = [viewService, viewBranch, viewDate, viewDetails, viewPay];
    el.step.className = "booking__step" + (bk.dir < 0 ? " is-back" : "");
    el.step.innerHTML = views[bk.step]();
    void el.step.offsetWidth;
    bindStep();
    el.back.style.visibility = bk.step === 0 ? "hidden" : "visible";
    const last = bk.step === STEPS - 1;
    el.next.querySelector("span").textContent = last
      ? (CONFIG.bookingEndpoint ? t("bk.confirm") : (lang === "ar" ? "أكّد وابعت على واتساب" : "Confirm & send on WhatsApp"))
      : t("bk.next");
    el.form.scrollTop = 0;
  }

  function renderProgress() {
    const names = t("bk.steps");
    el.progress.innerHTML = names.map((n, i) => {
      const cls = bk.result || i < bk.step ? "is-done" : i === bk.step ? "is-current" : "";
      return `<li class="${cls}" ${i === bk.step && !bk.result ? 'aria-current="step"' : ""}><span>${esc(n)}</span></li>`;
    }).join("");
  }

  function svcName(k) { const v = t("svc")[k]; return v ? v[0] : ""; }
  function brName(k) { const v = t("branch")[k]; return v ? v[0] : ""; }
  function payName(k) { return k ? t(`bk.pay.${k === "vf" ? "vf" : k}`) : ""; }

  function summaryRows() {
    const d = bk.data;
    const dt = d.date ? dateLabel(d.date) + (d.time ? ` · ${timeLabel(d.time)}` : "") : "";
    return [
      ["bk.sum.treatment", d.service ? svcName(d.service) : ""],
      ["bk.sum.branch", d.branch ? brName(d.branch) : ""],
      ["bk.sum.date", dt],
      ["bk.sum.name", d.name.trim()],
      ["bk.sum.phone", d.phone.trim()],
      ["bk.sum.pay", payName(d.pay)]
    ];
  }

  function renderSummary() {
    const rows = summaryRows().map(([k, v]) =>
      `<div class="sum__row"><dt>${esc(t(k))}</dt><dd class="${v ? "" : "is-empty"}" ${k === "bk.sum.phone" ? 'dir="ltr" style="text-align:start"' : ""}>${esc(v || t("bk.sum.empty"))}</dd></div>`).join("");
    el.summary.innerHTML = `
      <p class="sum__title">${esc(t("bk.sum.title"))}</p>
      <dl style="margin:0">${rows}</dl>
      <div class="sum__doc"><img src="assets/img/profile.jpg" alt="" width="44" height="44"><div><strong style="font-weight:400">${esc(t("bk.sum.doc"))}</strong><small>${esc(t("bk.sum.docrole"))}</small></div></div>
      <p class="sum__note">${esc(t("bk.sum.note"))}</p>`;
  }

  const head = (n) => `<h3 class="step-title" tabindex="-1">${esc(t(`bk.s${n}.t`))}</h3><p class="step-sub">${esc(t(`bk.s${n}.s`))}</p>`;

  function optCard(name, value, title, desc, tag, checked, extra = "") {
    return `<label class="opt">
      <input type="radio" name="${name}" value="${value}" ${checked ? "checked" : ""}>
      <span class="opt__box">${extra || '<span class="opt__radio" aria-hidden="true"></span>'}
        <span><span class="opt__t">${esc(title)}${tag ? `<span class="opt__tag">${esc(tag)}</span>` : ""}</span>${desc ? `<span class="opt__d">${esc(desc)}</span>` : ""}</span>
      </span></label>`;
  }

  function viewService() {
    const svc = t("svc");
    return head(1) + `<div class="opts" role="radiogroup" aria-label="${esc(t("bk.steps")[0])}">` +
      SERVICES.map((k) => optCard("service", k, svc[k][0], svc[k][1], svc[k][2], bk.data.service === k)).join("") + "</div>";
  }

  function viewBranch() {
    const br = t("branch");
    return head(2) + `<div class="opts opts--branches" role="radiogroup" aria-label="${esc(t("bk.steps")[1])}">` +
      BRANCHES.map((k) => {
        const days = CONFIG.branches[k].days.map((n) => weekdayName(n, "long")).join(" · ");
        return optCard("branch", k, br[k][0], `${br[k][1]} — ${t("days")} ${days}`, "", bk.data.branch === k);
      }).join("") + "</div>";
  }

  function viewDate() {
    if (!bk.calMonth) {
      const base = bk.data.date ? parseYmd(bk.data.date) : firstAvailable() || today();
      bk.calMonth = new Date(base.getFullYear(), base.getMonth(), 1);
    }
    return head(3) + `<div class="dt"><div class="cal" id="bk-cal">${calendarHTML()}</div><div class="slots" id="bk-slots">${slotsHTML()}</div></div>`;
  }

  function firstAvailable() {
    const d = today();
    for (let i = 0; i <= CONFIG.bookingWindowDays; i++) {
      if (isDayAvailable(d, bk.data.branch)) return new Date(d);
      d.setDate(d.getDate() + 1);
    }
    return null;
  }

  function calendarHTML() {
    const m = bk.calMonth;
    const y = m.getFullYear(), mo = m.getMonth();
    const first = new Date(y, mo, 1);
    const offset = (first.getDay() - 6 + 7) % 7; // Saturday-first week
    const daysIn = new Date(y, mo + 1, 0).getDate();
    const tdy = today();
    const canPrev = new Date(y, mo, 1) > new Date(tdy.getFullYear(), tdy.getMonth(), 1);
    const ld = lastDay();
    const canNext = new Date(y, mo + 1, 1) <= ld;
    const title = new Intl.DateTimeFormat(locale(), { month: "long", year: "numeric" }).format(first);
    const chev = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
    const chevR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
    let cells = dayNames("narrow").map((n, i) => `<span class="cal__dow" aria-hidden="true" title="${esc(dayNames("long")[i])}">${esc(n)}</span>`).join("");
    for (let i = 0; i < offset; i++) cells += "<span></span>";
    for (let d = 1; d <= daysIn; d++) {
      const date = new Date(y, mo, d);
      const s = ymd(date);
      const avail = isDayAvailable(date, bk.data.branch);
      const cls = ["cal__day", s === ymd(tdy) ? "is-today" : "", s === bk.data.date ? "is-selected" : ""].join(" ").trim();
      const label = new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(date);
      cells += `<button type="button" class="${cls}" data-day="${s}" ${avail ? "" : "disabled"} aria-pressed="${s === bk.data.date}" aria-label="${esc(label)}">${new Intl.NumberFormat(locale()).format(d)}</button>`;
    }
    return `<div class="cal__head"><span class="cal__month" aria-live="polite">${esc(title)}</span>
      <div class="cal__nav"><button type="button" data-cal="-1" ${canPrev ? "" : "disabled"} aria-label="${esc(t("bk.cal.prev"))}">${chev}</button>
      <button type="button" data-cal="1" ${canNext ? "" : "disabled"} aria-label="${esc(t("bk.cal.next"))}">${chevR}</button></div></div>
      <div class="cal__grid">${cells}</div><p class="cal__legend">${esc(t("bk.cal.legend"))}</p>`;
  }

  function slotsHTML() {
    if (!bk.data.date) return `<div class="slots__empty">${esc(t("bk.slots.pick"))}</div>`;
    const slots = slotsFor(bk.data.date, bk.data.branch);
    if (!slots.length) return `<div class="slots__empty">${esc(t("bk.slots.none"))}</div>`;
    const groups = [["bk.slots.morning", slots.filter((s) => +s.slice(0, 2) < 17)], ["bk.slots.evening", slots.filter((s) => +s.slice(0, 2) >= 17)]];
    return `<p class="slots__title">${esc(dateLabel(bk.data.date))}</p>` + groups.filter((g) => g[1].length).map(([k, list]) =>
      `<div class="slots__group"><p class="slots__label">${esc(t(k))}</p><div class="slots__grid" role="radiogroup" aria-label="${esc(t(k))}">` +
      list.map((s) => `<button type="button" class="slot ${s === bk.data.time ? "is-selected" : ""}" data-time="${s}" role="radio" aria-checked="${s === bk.data.time}">${esc(timeLabel(s))}</button>`).join("") +
      "</div></div>").join("");
  }

  function viewDetails() {
    const d = bk.data;
    return head(4) + `<div class="fields">
      <div class="field field--full" data-f="name"><label for="bk-name">${esc(t("bk.f.name"))}</label>
        <input id="bk-name" name="name" type="text" autocomplete="name" value="${esc(d.name)}" required aria-describedby="bk-name-err"><span class="field__err" id="bk-name-err"></span></div>
      <div class="field" data-f="phone"><label for="bk-phone">${esc(t("bk.f.phone"))}</label>
        <input id="bk-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" value="${esc(d.phone)}" required aria-describedby="bk-phone-hint bk-phone-err" placeholder="010 1234 5678">
        <span class="field__hint" id="bk-phone-hint">${esc(t("bk.f.phone.hint"))}</span><span class="field__err" id="bk-phone-err"></span></div>
      <div class="field" data-f="email"><label for="bk-email">${esc(t("bk.f.email"))} <small>${esc(t("bk.f.optional"))}</small></label>
        <input id="bk-email" name="email" type="email" inputmode="email" autocomplete="email" dir="ltr" value="${esc(d.email)}" aria-describedby="bk-email-err"><span class="field__err" id="bk-email-err"></span></div>
      <div class="field field--full"><span class="field__label" id="bk-visit-l" style="font-size:14px;font-weight:400">${esc(t("bk.f.visit"))}</span>
        <div class="seg" role="radiogroup" aria-labelledby="bk-visit-l">
          <label><input type="radio" name="visit" value="first" ${d.visit !== "return" ? "checked" : ""}><span>${esc(t("bk.f.first"))}</span></label>
          <label><input type="radio" name="visit" value="return" ${d.visit === "return" ? "checked" : ""}><span>${esc(t("bk.f.return"))}</span></label>
        </div></div>
      <div class="field field--full"><label for="bk-notes">${esc(t("bk.f.notes"))} <small>${esc(t("bk.f.optional"))}</small></label>
        <textarea id="bk-notes" name="notes" rows="3" maxlength="600" placeholder="${esc(t("bk.f.notes.ph"))}">${esc(d.notes)}</textarea></div>
      <div class="field field--full" data-f="consent"><label class="check"><input type="checkbox" name="consent" ${d.consent ? "checked" : ""} aria-describedby="bk-consent-err"><span>${esc(t("bk.f.consent"))}</span></label><span class="field__err" id="bk-consent-err"></span></div>
    </div>`;
  }

  const PAY_ICONS = {
    cash: '<span class="pay-ico pay-ico--cash" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" fill="none" stroke="#fff" stroke-width="1.5"/></svg></span>',
    instapay: '<span class="pay-ico pay-ico--insta" aria-hidden="true">IPN</span>',
    vf: '<span class="pay-ico pay-ico--vf" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#fff"/><path d="M13.2 7.5c-2.6.3-4.4 2.3-4.4 4.8 0 2.4 1.7 4.2 4 4.2 2 0 3.4-1.4 3.4-3.2 0-1.8-1.3-2.8-2.8-3.3-.1-1.1.1-1.9-.2-2.5z" fill="#e60000"/></svg></span>',
    apple: '<span class="pay-ico pay-ico--apple" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M16.4 12.6c0-2 1.6-2.9 1.7-3-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.3 2-1.4 2.4-.4 6 1 8 .7 1 1.5 2 2.5 2s1.4-.6 2.6-.6 1.5.6 2.6.6c1.1 0 1.8-1 2.4-2 .8-1.1 1.1-2.2 1.1-2.3 0 0-2.1-.8-2.1-3.1zM14.5 6.6c.5-.7.9-1.6.8-2.6-.8 0-1.8.5-2.3 1.2-.5.6-1 1.5-.8 2.4.9.1 1.8-.4 2.3-1z"/></svg></span>',
    google: '<span class="pay-ico pay-ico--google" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 12.2c0-.6-.1-1.2-.2-1.8H12v3.4h5c-.2 1.1-.9 2.1-1.9 2.7v2.3h3.1c1.8-1.7 2.8-4.1 2.8-6.6z" fill="#4285F4"/><path d="M12 21.5c2.6 0 4.7-.9 6.3-2.3l-3.1-2.3c-.9.6-2 .9-3.2.9-2.5 0-4.6-1.7-5.3-3.9H3.5v2.4a9.5 9.5 0 0 0 8.5 5.2z" fill="#34A853"/><path d="M6.7 13.9a5.7 5.7 0 0 1 0-3.7V7.8H3.5a9.5 9.5 0 0 0 0 8.5l3.2-2.4z" fill="#FBBC05"/><path d="M12 6.3c1.4 0 2.7.5 3.6 1.4l2.7-2.7A9.5 9.5 0 0 0 3.5 7.8l3.2 2.4C7.4 8 9.5 6.3 12 6.3z" fill="#EA4335"/></svg></span>'
  };

  function viewPay() {
    const d = bk.data;
    const opts = PAY.map((k) => {
      const key = k === "vf" ? "vf" : k;
      return optCard("pay", k, t(`bk.pay.${key}`), t(`bk.pay.${key}.d`), "", d.pay === k, '<span class="opt__radio" aria-hidden="true"></span>' + PAY_ICONS[k]);
    }).join("");
    const rows = summaryRows().map(([k, v]) => `<div class="sum__row"><dt>${esc(t(k))}</dt><dd ${k === "bk.sum.phone" ? 'dir="ltr" style="text-align:start"' : ""}>${esc(v || "—")}</dd></div>`).join("");
    return head(5) + `<div class="opts opts--pay" role="radiogroup" aria-label="${esc(t("bk.steps")[4])}">${opts}</div>
      <div id="bk-paydetail">${payDetailHTML()}</div>
      <div class="review"><p class="sum__title" style="margin-top:8px">${esc(t("bk.review"))}</p><dl style="margin:0">${rows}</dl></div>`;
  }

  function payDetailHTML() {
    const k = bk.data.pay;
    if (!k) return "";
    const name = payName(k);
    const P = CONFIG.payments;
    const later = `<p>${esc(fmt(t("bk.pay.detail.later"), { m: name }))}</p>`;
    let body = "";
    if (k === "cash") body = `<p>${esc(t("bk.pay.detail.cash"))}</p>`;
    else if (k === "instapay") body = P.instapay
      ? `<p>${esc(t("bk.pay.detail.instapay"))}</p><div class="copy-row"><code>${esc(P.instapay)}</code><button type="button" class="copy-btn" data-copy="${esc(P.instapay)}">${esc(t("bk.copy"))}</button></div><p>${esc(t("bk.pay.detail.ref"))}</p>`
      : later;
    else if (k === "vf") body = P.vodafoneCash
      ? `<p>${esc(t("bk.pay.detail.vf"))}</p><div class="copy-row"><code>${esc(P.vodafoneCash)}</code><button type="button" class="copy-btn" data-copy="${esc(P.vodafoneCash)}">${esc(t("bk.copy"))}</button></div><p>${esc(t("bk.pay.detail.ref"))}</p>`
      : later;
    else body = P.cardLink
      ? `<p>${esc(fmt(t("bk.pay.detail.link"), { m: name }))}</p><a class="btn btn--dark btn--sm" href="${esc(P.cardLink)}" target="_blank" rel="noopener">${esc(t("bk.pay.detail.open"))}</a>`
      : later;
    return `<div class="pay-detail">${body}</div>`;
  }

  /* ---- bind events for current step ---- */
  function bindStep() {
    const root = el.step;
    if (bk.step === 0 || bk.step === 1) {
      const name = bk.step === 0 ? "service" : "branch";
      $$(`input[name="${name}"]`, root).forEach((r) => {
        r.addEventListener("change", () => {
          if (name === "branch" && bk.data.branch !== r.value) { bk.data.date = ""; bk.data.time = ""; bk.calMonth = null; }
          bk.data[name] = r.value; saveDraft(); renderSummary(); clearError();
        });
        r.addEventListener("click", (e) => { if (e.detail > 0) setTimeout(() => { if (bk.data[name] === r.value && bk.isOpen) go(1); }, 260); });
      });
    }
    if (bk.step === 2) bindDate();
    if (bk.step === 3) {
      ["name", "phone", "email", "notes"].forEach((f) => {
        const inp = root.querySelector(`[name="${f}"]`);
        inp.addEventListener("input", () => { bk.data[f] = inp.value; saveDraft(); renderSummary(); fieldError(f, ""); clearError(); });
        if (f === "phone") inp.addEventListener("blur", () => { if (inp.value.trim() && !normPhone(inp.value)) fieldError("phone", t("bk.err.phone")); });
      });
      $$('input[name="visit"]', root).forEach((r) => r.addEventListener("change", () => { bk.data.visit = r.value; saveDraft(); }));
      const c = root.querySelector('[name="consent"]');
      c.addEventListener("change", () => { bk.data.consent = c.checked; saveDraft(); fieldError("consent", ""); clearError(); });
    }
    if (bk.step === 4) {
      $$('input[name="pay"]', root).forEach((r) => r.addEventListener("change", () => {
        bk.data.pay = r.value; saveDraft(); renderSummary(); clearError();
        $("#bk-paydetail", root).innerHTML = payDetailHTML();
        const rev = $(".review dl", root);
        if (rev) rev.innerHTML = summaryRows().map(([k, v]) => `<div class="sum__row"><dt>${esc(t(k))}</dt><dd ${k === "bk.sum.phone" ? 'dir="ltr" style="text-align:start"' : ""}>${esc(v || "—")}</dd></div>`).join("");
      }));
    }
  }

  function bindDate() {
    const cal = $("#bk-cal", el.step), slots = $("#bk-slots", el.step);
    cal.addEventListener("click", (e) => {
      const nav = e.target.closest("[data-cal]");
      if (nav && !nav.disabled) {
        bk.calMonth = new Date(bk.calMonth.getFullYear(), bk.calMonth.getMonth() + Number(nav.dataset.cal), 1);
        cal.innerHTML = calendarHTML();
        const again = $(`[data-cal="${nav.dataset.cal}"]`, cal);
        if (again && !again.disabled) again.focus(); else { const any = $("[data-cal]:not([disabled])", cal); if (any) any.focus(); }
        return;
      }
      const day = e.target.closest("[data-day]");
      if (day && !day.disabled) {
        if (bk.data.date !== day.dataset.day) bk.data.time = "";
        bk.data.date = day.dataset.day;
        saveDraft(); renderSummary(); clearError();
        cal.innerHTML = calendarHTML();
        slots.innerHTML = slotsHTML();
        const sel = $(`[data-day="${bk.data.date}"]`, cal); if (sel) sel.focus();
        if (window.matchMedia("(max-width: 860px)").matches) slots.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      }
    });
    slots.addEventListener("click", (e) => {
      const b = e.target.closest("[data-time]");
      if (!b) return;
      bk.data.time = b.dataset.time;
      saveDraft(); renderSummary(); clearError();
      $$("[data-time]", slots).forEach((x) => { const on = x === b; x.classList.toggle("is-selected", on); x.setAttribute("aria-checked", String(on)); });
    });
  }

  /* ---- validation + navigation ---- */
  function showError(msg) {
    el.error.textContent = msg;
    el.error.classList.add("is-on");
    if (!reduceMotion) el.next.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "translateX(0)" }], { duration: 300 });
  }
  function clearError() { el.error.textContent = ""; el.error.classList.remove("is-on"); }
  function fieldError(f, msg) {
    const box = $(`[data-f="${f}"]`, el.step);
    if (!box) return;
    box.classList.toggle("has-error", !!msg);
    const span = $(".field__err", box);
    if (span) span.textContent = msg;
    const inp = $("input", box);
    if (inp) inp.setAttribute("aria-invalid", msg ? "true" : "false");
  }

  function validate(step) {
    const d = bk.data;
    if (step === 0 && !d.service) return t("bk.err.treatment");
    if (step === 1 && !d.branch) return t("bk.err.branch");
    if (step === 2) {
      if (!d.date || !isDayAvailable(parseYmd(d.date), d.branch)) return t("bk.err.date");
      if (!d.time || !slotsFor(d.date, d.branch).includes(d.time)) return t("bk.err.time");
    }
    if (step === 3) {
      let first = null;
      const bad = (f, k) => { fieldError(f, t(k)); if (!first) first = [f, k]; };
      if (d.name.trim().length < 2) bad("name", "bk.err.name");
      if (!normPhone(d.phone)) bad("phone", "bk.err.phone");
      if (!validEmail(d.email)) bad("email", "bk.err.email");
      if (!d.consent) bad("consent", "bk.err.consent");
      if (first) { const inp = el.step.querySelector(`[name="${first[0]}"]`); if (inp) inp.focus(); return t(first[1]); }
    }
    if (step === 4 && !d.pay) return t("bk.err.pay");
    return "";
  }

  function go(delta) {
    if (delta > 0) {
      for (let s = 0; s <= bk.step; s++) {
        const err = validate(s);
        if (err) {
          if (s < bk.step) { bk.dir = -1; bk.step = s; renderBooking(); }
          showError(err);
          return;
        }
      }
      if (bk.step === STEPS - 1) { submit(); return; }
    }
    bk.dir = delta;
    let next = bk.step + delta;
    // After the treatment is chosen, skip clinic / date steps that are already filled
    // (e.g. from "Book here" on a clinic or the "Next available" shortcut).
    if (delta > 0 && bk.step === 0) { while (next < 3 && !validate(next)) next++; }
    bk.step = Math.max(0, Math.min(STEPS - 1, next));
    renderBooking();
    requestAnimationFrame(() => { const h = $(".step-title", el.step); if (h) h.focus({ preventScroll: true }); });
  }

  /* ---- submit ---- */
  function makeRef() {
    const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let r = "";
    const rnd = window.crypto && crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(5)) : Array.from({ length: 5 }, () => Math.floor(Math.random() * 256));
    for (let i = 0; i < 5; i++) r += a[rnd[i] % a.length];
    return "MAG-" + r;
  }

  function bookingMessage(ref) {
    const d = bk.data;
    const lines = [
      t("bk.wa.intro"),
      "",
      `${t("bk.wa.ref")}: ${ref}`,
      `${t("bk.sum.treatment")}: ${svcName(d.service)}`,
      `${t("bk.sum.branch")}: ${brName(d.branch)}`,
      `${t("bk.sum.date")}: ${dateLabel(d.date)} – ${timeLabel(d.time)}`,
      `${t("bk.sum.name")}: ${d.name.trim()}`,
      `${t("bk.sum.phone")}: ${normPhone(d.phone)}`,
      `${t("bk.wa.first")}: ${d.visit === "return" ? t("bk.wa.no") : t("bk.wa.yes")}`,
      `${t("bk.sum.pay")}: ${payName(d.pay)}`
    ];
    if (d.email.trim()) lines.push(`${t("bk.wa.email")}: ${d.email.trim()}`);
    if (d.notes.trim()) lines.push(`${t("bk.wa.notes")}: ${d.notes.trim()}`);
    return lines.join("\n");
  }

  async function submit() {
    const ref = makeRef();
    const d = { ...bk.data };
    const message = bookingMessage(ref);
    const record = {
      ref, createdAt: new Date().toISOString(), lang,
      service: d.service, serviceName: svcName(d.service),
      branch: d.branch, branchName: brName(d.branch),
      date: d.date, time: d.time, name: d.name.trim(), phone: normPhone(d.phone), email: d.email.trim(),
      firstVisit: d.visit !== "return", notes: d.notes.trim(), payment: d.pay
    };
    let waWindow = null;
    if (!CONFIG.bookingEndpoint) {
      waWindow = window.open(waUrl(message), "_blank", "noopener");
    }
    let sent = false;
    if (CONFIG.bookingEndpoint) {
      el.next.disabled = true;
      try {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(CONFIG.bookingEndpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(record), signal: ctrl.signal });
        clearTimeout(to);
        sent = res.ok;
      } catch (e) { sent = false; }
      el.next.disabled = false;
    }
    const all = store.get("mag_bookings") || [];
    all.unshift(record);
    store.set("mag_bookings", all.slice(0, 10));
    bk.result = { ref, message, record, sent, waOpened: !!waWindow };
    try { sessionStorage.removeItem("mag_draft"); } catch (e) { /* ignore */ }
    renderBooking();
  }

  function renderSuccess() {
    const r = bk.result;
    el.foot.hidden = true;
    const rows = [
      ["bk.sum.treatment", r.record.serviceName],
      ["bk.sum.branch", r.record.branchName],
      ["bk.sum.date", `${dateLabel(r.record.date)} · ${timeLabel(r.record.time)}`],
      ["bk.sum.pay", payName(r.record.payment)]
    ].map(([k, v]) => `<div class="sum__row"><dt>${esc(t(k))}</dt><dd>${esc(v)}</dd></div>`).join("");
    const viaWa = !CONFIG.bookingEndpoint || !r.sent;
    const title = viaWa ? (lang === "ar" ? "خطوة أخيرة" : "One last tap") : t("bk.ok.t");
    const text = viaWa
      ? (lang === "ar"
        ? `يا ${r.record.name}، فتحنالك واتساب ببيانات الحجز — اضغط إرسال بس. وبعدها الفريق هيأكد ميعادك ويبعتلك العنوان بالتفصيل.`
        : `${r.record.name}, we've opened WhatsApp with your booking details — just press send. The team then confirms your appointment and shares the exact address.`)
      : fmt(t("bk.ok.p"), { name: r.record.name });
    const waLabel = viaWa ? (lang === "ar" ? "افتح واتساب تاني" : "Open WhatsApp again") : t("bk.ok.wa");
    el.step.className = "booking__step";
    el.step.innerHTML = `<div class="success">
      <svg class="success__icon" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="40"/><path d="M27 43l10 10 20-22"/></svg>
      <h3 class="step-title" tabindex="-1">${esc(title)}</h3>
      <p>${esc(text)}</p>
      <span class="success__ref">${esc(t("bk.ok.ref"))}: ${esc(r.ref)}</span>
      <dl class="success__card">${rows}</dl>
      <div class="success__actions">
        <a class="btn btn--gold" href="${esc(waUrl(r.message))}" target="_blank" rel="noopener">${esc(waLabel)}</a>
        <button type="button" class="btn btn--line" data-ics>${esc(t("bk.ok.cal"))}</button>
        <button type="button" class="btn btn--line" data-close>${esc(t("bk.ok.done"))}</button>
      </div></div>`;
    $("[data-ics]", el.step).addEventListener("click", () => downloadIcs(r.record));
    $("[data-close]", el.step).addEventListener("click", () => finishBooking());
    requestAnimationFrame(() => { const h = $(".step-title", el.step); if (h) h.focus({ preventScroll: true }); });
  }

  function resetAfterBooking() {
    bk.result = null;
    bk.data = { service: "", branch: "", date: "", time: "", name: bk.data.name, phone: bk.data.phone, email: bk.data.email, visit: "first", notes: "", consent: false, pay: "" };
  }
  function finishBooking() { closeBooking(); }

  function downloadIcs(rec) {
    const [y, m, d] = rec.date.split("-");
    const [hh, mm] = rec.time.split(":").map(Number);
    const endMin = hh * 60 + mm + CONFIG.slotMinutes;
    const start = `${y}${m}${d}T${pad(hh)}${pad(mm)}00`;
    const end = `${y}${m}${d}T${pad(Math.floor(endMin / 60))}${pad(endMin % 60)}00`;
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const escI = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Dr MAG//Booking//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${rec.ref}@drmag`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Africa/Cairo:${start}`,
      `DTEND;TZID=Africa/Cairo:${end}`,
      `SUMMARY:${escI(t("bk.ics.title") + " – " + rec.serviceName)}`,
      `LOCATION:${escI("Dr. MAG – " + rec.branchName + ", " + CONFIG.branches[rec.branch].maps)}`,
      `DESCRIPTION:${escI(t("bk.ics.desc") + "\n" + t("bk.ok.ref") + ": " + rec.ref + "\n" + CONFIG.phone)}`,
      "BEGIN:VALARM", "TRIGGER:-PT3H", "ACTION:DISPLAY", "DESCRIPTION:Dr. MAG", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${rec.ref}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ---- global booking events ---- */
  function setupBooking() {
    loadDraft();
    document.addEventListener("click", (e) => {
      const trigger = e.target.closest("[data-book]");
      if (trigger) {
        e.preventDefault();
        openBooking({ service: trigger.dataset.bookService, branch: trigger.dataset.bookBranch, date: trigger.dataset.bookDate, time: trigger.dataset.bookTime });
        return;
      }
      if (bk.isOpen && e.target.closest("#booking [data-close]") && !e.target.closest(".success")) closeBooking();
      const cp = e.target.closest("[data-copy]");
      if (cp) copyText(cp.dataset.copy);
      const prog = e.target.closest(".booking__progress li.is-done");
      if (prog && !bk.result) {
        const idx = Array.from(el.progress.children).indexOf(prog);
        if (idx > -1 && idx < bk.step) { bk.dir = -1; bk.step = idx; renderBooking(); }
      }
    });
    el.next.addEventListener("click", () => go(1));
    el.back.addEventListener("click", () => go(-1));
    el.form.addEventListener("submit", (e) => { e.preventDefault(); go(1); });
    el.form.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "checkbox" && e.target.type !== "radio") { e.preventDefault(); go(1); }
    });
    document.addEventListener("keydown", (e) => {
      if (!bk.isOpen) return;
      if (e.key === "Escape") { e.preventDefault(); closeBooking(); return; }
      if (e.key === "Tab") {
        const f = $$('button:not([disabled]), [href], input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])', el.panel)
          .filter((x) => x.offsetParent !== null && !x.closest("[hidden]"));
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        else if (!el.panel.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
    });
    window.addEventListener("popstate", () => { if (bk.isOpen) closeBooking(true); });
    if (location.hash === "#booking") {
      history.replaceState(null, "", location.pathname + location.search);
      setTimeout(() => openBooking(), html.classList.contains("no-intro") ? 50 : 1900);
    }
  }

  /* ---------------------------------------------------------
     Init
     --------------------------------------------------------- */
  function init() {
    setupMarquee();
    applyLang(detectLang());
    startIntro();
    setupReveal();
    setupCounters();
    setupTreatments();
    setupMagnetic();
    setupCompare();
    setupFaq();
    setupActiveNav();
    setupBooking();

    $("[data-lang-toggle]").addEventListener("click", () => applyLang(lang === "ar" ? "en" : "ar"));
    burger.addEventListener("click", () => setMenu(menu.hidden));
    $$("a", menu).forEach((a) => a.addEventListener("click", () => setMenu(false)));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { setMenu(false); burger.focus(); } });
    window.addEventListener("resize", () => { if (window.innerWidth > 1100 && !menu.hidden) setMenu(false); });
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    setInterval(renderNextSlot, 60000); // keep the "next available" slot current while the page is open
    $$("[data-year]").forEach((y) => { y.textContent = new Date().getFullYear(); });
    const tag = $("#preview-tag");
    if (tag) {
      try { if (sessionStorage.getItem("mag_preview_x")) tag.hidden = true; } catch (e) {}
      $(".preview-tag__x", tag).addEventListener("click", () => {
        tag.hidden = true;
        try { sessionStorage.setItem("mag_preview_x", "1"); } catch (e) {}
      });
    }
    window.__magBooted = true; // tells the <head> safety net that the script ran fine
  }

  init();
})();
