/* Cookie / storage information. The site stores only what the visitor asks for (cart, language, sound), so no consent
 * is requested (Law 506/2004, art. 4(6)). Adding analytics, ads or third-party embeds changes that: they need
 * prior consent with Accept and Refuse side by side, and this notice is NOT enough. */
import { t } from "./i18n.js";

const SEEN = "h3-notice";
const el = (html) => { const n = document.createElement("template"); n.innerHTML = html.trim(); return n.content.firstChild; };

const dialog = el(`<dialog class="ck-dialog" aria-labelledby="ck-title">
  <h2 id="ck-title">${t("Cookie-uri și stocare locală")}</h2>
  <p>${t("Acest site nu folosește cookie-uri de analiză sau publicitate. Păstrează în browserul tău doar următoarele, necesare pentru ce ceri:")}</p>
  <ul>
    <li><code>h3-cart-v1</code> ${t("produsele din coș")}</li>
    <li><code>h3-lang</code> ${t("limba aleasă")}</li>
    <li><code>h3-sound</code> ${t("sunet pornit sau oprit")}</li>
    <li><code>h3-notice</code> ${t("faptul că ai închis această informare")}</li>
  </ul>
  <p>${t("Rămân până le ștergi din setările browserului.")}</p>
  <p>${t("Pozele și stocul se încarcă de la Shopify, care primește astfel adresa ta IP. La plată treci în magazinul H3, unde se aplică politicile și setările de cookie-uri de acolo.")}</p>
  <button type="button" class="ck-btn" data-ck-close>${t("Închide")}</button>
</dialog>`);
document.body.querySelector(".h3").append(dialog);

let seen = false;
try { seen = localStorage.getItem(SEEN) === "1"; } catch { /* storage blocked */ }

const notice = seen ? null : el(`<aside class="ck-notice" aria-label="${t("Cookie-uri și stocare locală")}">
  <p>${t("Folosim doar stocarea necesară pentru coș și preferințe. Fără urmărire sau publicitate.")}</p>
  <div><button type="button" class="ck-link" data-cookie-info>${t("Detalii")}</button>
  <button type="button" class="ck-btn" data-ck-ok>${t("Am înțeles")}</button></div>
</aside>`);
if (notice) document.body.querySelector(".h3").append(notice);

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-cookie-info]")) dialog.showModal();
  if (e.target.closest("[data-ck-close]")) dialog.close();
  if (e.target.closest("[data-ck-ok]")) {
    notice.remove();
    try { localStorage.setItem(SEEN, "1"); } catch { /* storage blocked */ }
  }
});
