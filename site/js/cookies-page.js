// The cookie policy page: shows the text in the visitor's language and fills in the company details and the cookie tables.
import { lang } from "./i18n.js";
import { CONSENT } from "./consent-config.js";
import { renderCookieTables } from "./consent.js";

const TODO = { ro: "de completat", hu: "kitöltendő", bg: "за попълване" };
const c = CONSENT.controller;
document.querySelectorAll("article[lang]").forEach((a) => { a.hidden = a.lang !== lang; });
const art = document.querySelector(`article[lang="${lang}"]`) || document.querySelector('article[lang="ro"]');
art.hidden = false;
const todo = () => `<mark class="cc-todo">⚠ ${TODO[lang] || TODO.ro}</mark>`;
const fill = (key, value) => art.querySelectorAll(`[data-ctl="${key}"]`).forEach((el) => { if (value) el.textContent = value; else el.innerHTML = todo(); });
fill("name", c.name); fill("cui", c.cui); fill("regCom", c.regCom); fill("address", c.address);
art.querySelectorAll('[data-ctl="email"]').forEach((el) => {
  if (c.email) { el.textContent = ""; el.append(Object.assign(document.createElement("a"), { href: `mailto:${c.email}`, textContent: c.email })); }
  else el.innerHTML = todo();
});
art.querySelectorAll("[data-months]").forEach((el) => { el.textContent = CONSENT.months; });
art.querySelectorAll("[data-updated]").forEach((el) => { el.textContent = CONSENT.updated; });
art.querySelectorAll("a[data-privacy]").forEach((a) => { a.href = CONSENT.privacyUrl; });
renderCookieTables(art.querySelector(".cc-tables"));
document.title = art.querySelector("h1").textContent + " · H3 Collection";
