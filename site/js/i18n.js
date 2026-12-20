// Languages: Romanian (the original text in the code), Hungarian, Bulgarian.
// The Romanian text itself is the key: t("Adaugă în coș"). A string without a translation simply stays Romanian.
// Translations live in lang/hu.js and lang/bg.js: add a line there to translate one more string.

const SUPPORTED = ["ro", "hu", "bg"];
const COUNTRY = { RO: "ro", HU: "hu", BG: "bg" };
const TIMEZONE = { "Europe/Bucharest": "ro", "Europe/Budapest": "hu", "Europe/Sofia": "bg" };
const STORE = "h3-lang";

/** Which language to show. First match wins: ?lang=hu, the visitor's own choice (footer), the country the server was told
 *  (Cloudflare's CF-IPCountry header), the time zone of the device, the browser language, else Romanian. */
function detect() {
  const asked = new URLSearchParams(location.search).get("lang");
  if (SUPPORTED.includes(asked)) return asked;
  try { const saved = localStorage.getItem(STORE); if (SUPPORTED.includes(saved)) return saved; } catch { /* storage blocked */ }
  const country = COUNTRY[document.documentElement.dataset.country];
  if (country) return country;
  const zone = TIMEZONE[Intl.DateTimeFormat().resolvedOptions().timeZone];
  if (zone) return zone;
  for (const l of navigator.languages || [navigator.language]) {
    const code = String(l || "").slice(0, 2).toLowerCase();
    if (SUPPORTED.includes(code)) return code;
  }
  return "ro";
}

export const lang = detect();
const dict = lang === "ro" ? {} : (await import(`./lang/${lang}.js`)).default;

/** t("text {n}", { n: 3 }): the text in the visitor's language, with {placeholders} filled in. */
export const t = (key, vars) => {
  const s = dict[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "") : s;
};

/** Translate what is already written in the page (texts, aria-labels, placeholders, title, description). */
function translatePage() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-current", String(b.dataset.lang === lang)));
  if (lang === "ro") return;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const key = n.nodeValue.trim();
    if (dict[key]) n.nodeValue = n.nodeValue.replace(key, dict[key]);
  }
  document.querySelectorAll("[aria-label], [placeholder], [title]").forEach((el) => {
    for (const a of ["aria-label", "placeholder", "title"]) if (dict[el.getAttribute(a)]) el.setAttribute(a, dict[el.getAttribute(a)]);
  });
  document.title = t(document.title);
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = t(meta.content);
}
translatePage();

// the language buttons in the footer: remember the choice, reload
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-lang]");
  if (!b) return;
  try { localStorage.setItem(STORE, b.dataset.lang); } catch { /* storage blocked */ }
  const url = new URL(location.href);
  url.searchParams.delete("lang");
  location.href = url.toString();
});
