// Cookie consent (GDPR + ePrivacy / Legea 506/2004 art. 4(5)).
//  - Nothing optional runs before the visitor chooses. "Accept all", "Reject all" and "Settings" look the same.
//  - Statistics and Marketing are off by default and only load after consent (Meta Pixel / Google Analytics, if an ID is set).
//  - The choice can be changed at any time: footer link "Setări cookie-uri" (any element with data-cookie-settings).
import { CONSENT } from "./consent-config.js";
import { t } from "./i18n.js";

const KEY = "h3-consent";
const MONTH = 30.44 * 864e5;
const CATS = ["statistics", "marketing"];
const loaded = new Set();

/* ------------------------------------------------------------ what is stored, and by whom */
const OWN = "H3 Collection";
const FOREVER = "Până când le ștergi";
const NECESSARY = [
  ["h3-cart-v1", OWN, "Ține minte produsele din coșul tău.", FOREVER],
  ["h3-consent", OWN, "Ține minte alegerea ta privind cookie-urile.", "12 luni"],
  ["h3-lang", OWN, "Ține minte limba aleasă de tine (doar dacă apeși RO / HU / BG).", FOREVER],
  ["h3-sound", OWN, "Ține minte dacă ai oprit sunetul (doar dacă apeși butonul de sunet).", FOREVER],
];
const id = (v, re) => (re.test(String(v || "")) ? String(v) : "");
const PROVIDERS = {
  statistics: [{ name: "Google Analytics 4", company: "Google Ireland Limited", id: id(CONSENT.ga4Id, /^G-[A-Z0-9]{4,}$/), load: loadGA,
    rows: [["_ga", "Google Ireland Limited", "Recunoaște un vizitator ca să numere vizitele și produsele vizualizate.", "2 ani"],
           ["_ga_*", "Google Ireland Limited", "Reține starea sesiunii de statistici.", "2 ani"]] }],
  marketing: [{ name: "Meta Pixel", company: "Meta Platforms Ireland Limited", id: id(CONSENT.metaPixelId, /^\d{5,20}$/), load: loadMeta,
    rows: [["_fbp", "Meta Platforms Ireland Limited", "Măsoară reclamele și arată reclame relevante pe Facebook și Instagram.", "90 de zile"],
           ["_fbc", "Meta Platforms Ireland Limited", "Leagă o vizită de reclama pe care ai apăsat.", "90 de zile"]] }],
};
const active = (cat) => PROVIDERS[cat].filter((p) => p.id);

/** rows of the cookie table for the banner and the policy page: [category, name, provider, purpose, duration] */
export function cookieRows() {
  return [
    ...NECESSARY.map((r) => ["necessary", ...r]),
    ...CATS.flatMap((c) => active(c).flatMap((p) => p.rows.map((r) => [c, ...r]))),
  ];
}

/* ------------------------------------------------------------ the saved choice */
let record = read();
function read() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY));
    if (r && r.v === CONSENT.version && Date.now() - r.ts < CONSENT.months * MONTH) return r;
  } catch { /* nothing saved, or storage blocked */ }
  return null;
}
function write(choice) {
  record = { v: CONSENT.version, ts: Date.now(), statistics: !!choice.statistics, marketing: !!choice.marketing };
  try { localStorage.setItem(KEY, JSON.stringify(record)); } catch { /* private mode: asked again next visit */ }
}

/** Save a choice. Taking back a consent removes the tool's cookies and reloads the page, so nothing keeps running. */
function commit(choice) {
  const before = record;
  write(choice);
  const withdrawn = CATS.some((c) => before?.[c] && !record[c]);
  if (withdrawn) { wipeCookies(); location.reload(); return; }
  apply();
  closeAll();
}

function apply() {
  CATS.forEach((c) => {
    if (!record?.[c]) return;
    active(c).forEach((p) => { if (!loaded.has(p.name)) { loaded.add(p.name); p.load(p.id); } });
  });
  document.dispatchEvent(new CustomEvent("h3:consent", { detail: record }));
}

function wipeCookies() {
  const names = /^(_fbp|_fbc|_ga|_gid|_gat.*|_ga_.*)$/;
  document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((n) => names.test(n)).forEach((n) => {
    for (let h = location.hostname; h.includes("."); h = h.slice(h.indexOf(".") + 1)) {
      document.cookie = `${n}=; Max-Age=0; Path=/; Domain=.${h}`;
      document.cookie = `${n}=; Max-Age=0; Path=/; Domain=${h}`;
    }
    document.cookie = `${n}=; Max-Age=0; Path=/`;
  });
}

/* ------------------------------------------------------------ the tools (only ever called after consent) */
function addScript(src) { const s = document.createElement("script"); s.async = true; s.src = src; document.head.appendChild(s); }
function loadMeta(pixel) {
  if (window.fbq) return;
  const f = (window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); });
  if (!window._fbq) window._fbq = f;
  Object.assign(f, { push: f, loaded: true, version: "2.0", queue: [] });
  addScript("https://connect.facebook.net/en_US/fbevents.js");
  f("init", pixel); f("track", "PageView");
}
function loadGA(measurement) {
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", measurement, { anonymize_ip: true });
  addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurement)}`);
}

/* ------------------------------------------------------------ the screen */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const POLICY = "/cookies/";
let bar, modal, lastFocus;

const CAT_INFO = {
  necessary: ["Strict necesare", "Fac site-ul să funcționeze: coșul de cumpărături, alegerea ta privind cookie-urile, limba și sunetul. Nu pot fi dezactivate și nu necesită acord."],
  statistics: ["Statistici", "Ne arată cum este folosit site-ul (de exemplu ce produse sunt vizualizate), ca să îl putem îmbunătăți. Doar cu acordul tău."],
  marketing: ["Marketing", "Permit măsurarea reclamelor noastre și afișarea de reclame relevante pe Facebook și Instagram. Doar cu acordul tău."],
};

function table(cat) {
  const rows = cookieRows().filter((r) => r[0] === cat);
  if (!rows.length) return `<p class="cc-none">${esc(t("În prezent nu folosim niciun modul în această categorie."))}</p>`;
  return `<div class="cc-scroll"><table><thead><tr><th>${esc(t("Nume"))}</th><th>${esc(t("Furnizor"))}</th><th>${esc(t("Scop"))}</th><th>${esc(t("Durată"))}</th></tr></thead><tbody>${
    rows.map(([, n, who, why, how]) => `<tr><td><code>${esc(n)}</code></td><td>${esc(who)}</td><td>${esc(t(why))}</td><td>${esc(t(how))}</td></tr>`).join("")}</tbody></table></div>`;
}

const host = () => document.querySelector(".h3") || document.body;

function buildBar() {
  bar = Object.assign(document.createElement("div"), { className: "cc", id: "cc" });
  bar.setAttribute("role", "dialog"); bar.setAttribute("aria-labelledby", "cc-title"); bar.setAttribute("aria-describedby", "cc-text");
  bar.innerHTML = `<h2 id="cc-title">${esc(t("Respectăm confidențialitatea ta"))}</h2>
    <p id="cc-text">${esc(t("Folosim stocarea strict necesară ca site-ul și coșul să funcționeze. Doar cu acordul tău am putea folosi și module pentru statistici și marketing (de exemplu pentru a măsura reclamele). Poți accepta, refuza sau alege. Îți poți schimba decizia oricând din „Setări cookie-uri”, în josul paginii."))}
      <a href="${POLICY}">${esc(t("Politica de cookie-uri"))}</a></p>
    <div class="cc-btns">
      <button type="button" class="cc-btn" data-cc="accept">${esc(t("Acceptă toate"))}</button>
      <button type="button" class="cc-btn" data-cc="reject">${esc(t("Refuză toate"))}</button>
      <button type="button" class="cc-btn" data-cc="settings">${esc(t("Setări"))}</button>
    </div>`;
  host().appendChild(bar);
  requestAnimationFrame(() => bar.classList.add("is-in"));
}

function buildModal() {
  const on = (c) => (record?.[c] ? "checked" : "");
  const cat = (c, locked) => `<section class="cc-cat"><div class="cc-cat-head"><h3 id="cc-h-${c}">${esc(t(CAT_INFO[c][0]))}</h3>
      ${locked ? `<span class="cc-always">${esc(t("Mereu active"))}</span>` : `<label class="cc-switch"><input type="checkbox" data-cat="${c}" ${on(c)} aria-labelledby="cc-h-${c}"><i></i></label>`}</div>
      <p>${esc(t(CAT_INFO[c][1]))}</p>
      <details><summary>${esc(t("Detalii"))}</summary>${table(c)}</details></section>`;
  modal = Object.assign(document.createElement("div"), { className: "cc-modal", id: "cc-modal" });
  modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true"); modal.setAttribute("aria-labelledby", "cc-m-title");
  modal.innerHTML = `<div class="cc-scrim" data-cc="close"></div><div class="cc-panel" tabindex="-1">
      <h2 id="cc-m-title">${esc(t("Setări cookie-uri"))}</h2>
      <p class="cc-intro">${esc(t("Alege ce permiți. Totul în afară de „strict necesare” este oprit până decizi tu."))}
        <a href="${POLICY}">${esc(t("Politica de cookie-uri"))}</a> · <a href="${esc(CONSENT.privacyUrl)}" target="_blank" rel="noopener">${esc(t("Politica de confidențialitate"))}</a></p>
      ${cat("necessary", true)}${cat("statistics")}${cat("marketing")}
      <div class="cc-btns">
        <button type="button" class="cc-btn" data-cc="save">${esc(t("Salvează alegerile"))}</button>
        <button type="button" class="cc-btn" data-cc="accept">${esc(t("Acceptă toate"))}</button>
        <button type="button" class="cc-btn" data-cc="reject">${esc(t("Refuză toate"))}</button>
      </div>
      <button type="button" class="cc-x" data-cc="close" aria-label="${esc(t("Închide"))}">×</button></div>`;
  host().appendChild(modal);
}

const focusable = () => [...modal.querySelectorAll("button, a[href], input, summary")].filter((e) => !e.disabled && e.offsetParent !== null);

function openSettings() {
  lastFocus = document.activeElement;
  modal?.remove(); buildModal();
  document.body.classList.add("cc-open");
  requestAnimationFrame(() => { modal.classList.add("is-in"); modal.querySelector(".cc-panel").focus(); });
}
function closeModal() { modal?.remove(); modal = null; document.body.classList.remove("cc-open"); lastFocus?.focus?.(); }
function closeAll() { bar?.remove(); bar = null; closeModal(); }

document.addEventListener("click", (e) => {
  const settings = e.target.closest("[data-cookie-settings]");
  if (settings) { e.preventDefault(); openSettings(); return; }
  const b = e.target.closest("[data-cc]");
  if (!b) return;
  const act = b.dataset.cc;
  if (act === "accept") commit({ statistics: true, marketing: true });
  else if (act === "reject") commit({ statistics: false, marketing: false });
  else if (act === "save") commit({ statistics: !!modal.querySelector('[data-cat="statistics"]').checked, marketing: !!modal.querySelector('[data-cat="marketing"]').checked });
  else if (act === "settings") openSettings();
  else if (act === "close") closeModal();
});
document.addEventListener("keydown", (e) => {
  if (!modal) return;
  if (e.key === "Escape") { e.preventDefault(); closeModal(); }
  if (e.key === "Tab") { // keep the keyboard inside the dialog
    const f = focusable(), first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === modal.querySelector(".cc-panel"))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

/** the three tables of the cookie policy page (/cookies/) */
export function renderCookieTables(el) {
  el.innerHTML = ["necessary", "statistics", "marketing"].map((c) => `<h3>${esc(t(CAT_INFO[c][0]))}</h3><p>${esc(t(CAT_INFO[c][1]))}</p>${table(c)}`).join("");
}
document.querySelectorAll("a[data-privacy]").forEach((a) => { a.href = CONSENT.privacyUrl; });

/** for other scripts: window.h3Consent.has("marketing") */
window.h3Consent = { has: (c) => !!record?.[c], get: () => record, open: openSettings };

if (!CONSENT.controller.name || !CONSENT.controller.email) console.warn("[consent] Fill in CONSENT.controller (name, email ...) in js/consent-config.js before going live.");
if (record) apply(); else buildBar();
