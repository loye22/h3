/* Header behaviour in the original design: category filter, search, cart panel, mobile menu, sound toggle. */
import { $, $$, esc, fold, reduceMotion } from "./util.js";
import { cart, money } from "./shop.js";
import { hold } from "./fly.js";
import { t } from "./i18n.js";

export const CATEGORIES = [
  { id: "jachete", label: "Jachete" },
  { id: "camasi", label: "Cămăși" },
  { id: "pantaloni", label: "Pantaloni" },
  { id: "compleuri", label: "Compleuri" },
];
const labelOf = (id) => t(CATEGORIES.find((c) => c.id === id)?.label);
const labelsOf = (id) => { const l = CATEGORIES.find((c) => c.id === id)?.label; return `${l} ${t(l)}`; }; // search finds a category by its Romanian or its translated name
const art = (p) => p.models[0]?.front || p.photo?.src || p.image || "";

export function initChrome({ products, onCategory, openProduct, sound, menu = {} }) {
  let cat = "all";
  /* the pieces with a 3D model; the ones marked "Featured" in the dashboard come first (the rail always opens on the first one) */
  const in3d = (id) => products.filter((p) => p.models.length && (id === "all" || p.categories.includes(id))).sort((a, b) => !!b.featured - !!a.featured);

  /* ---------- overlays (same markup/classes as the original) ---------- */
  function mount(cls, html, { leaving = false, onClose } = {}) {
    const el = document.createElement("div");
    el.className = `sh-overlay ${cls}`;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.innerHTML = html;
    ($(".h3") || document.body).append(el); // inside .h3: the theme variables live there
    document.documentElement.style.overflow = "hidden";
    const close = () => {
      if (el.dataset.closing) return;
      el.dataset.closing = "1";
      onClose?.();
      const done = () => { el.remove(); if (!$(".sh-overlay")) document.documentElement.style.overflow = ""; };
      if (leaving && !reduceMotion) { el.classList.add("sh-leaving"); setTimeout(done, 260); } else done();
    };
    el.addEventListener("pointerdown", (e) => { if (e.target === el) close(); });
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } });
    return { el, close };
  }

  /* ---------- categories ---------- */
  function markCategory() {
    $$("[data-cat]").forEach((b) => (b.dataset.cat === cat ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  }
  function setCategory(id, { scroll = true } = {}) {
    cat = id;
    markCategory();
    onCategory(id);
    if (scroll) $("#colectie").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }
  $$("[data-cat]").forEach((b) => b.addEventListener("click", () => {
    // in the numbered index a second click on the active category goes back to everything
    setCategory(b.closest(".dl-index") && b.dataset.cat === cat ? "all" : b.dataset.cat);
  }));
  markCategory();

  /* ---------- cart badge ---------- */
  const badge = $(".sh-count"), bagBtn = $(".sh-bag-btn");
  let shown = cart.count;
  const paintCount = () => {
    if (hold.n) return;   // the add-to-cart bag is still flying: the number changes when it lands
    const n = cart.count;
    badge.textContent = n;
    bagBtn.setAttribute("aria-label", n ? t("Coșul tău, {n}", { n }) : t("Coșul tău"));
    badge.classList.toggle("sh-count-on", n > 0);
    if (n > shown) { badge.classList.remove("sh-count-on"); void badge.offsetWidth; badge.classList.add("sh-count-on"); } // pop
    shown = n;
  };
  cart.subscribe(paintCount);
  hold.release = paintCount;
  paintCount();

  /* ---------- cart panel ---------- */
  function openBag() {
    if ($(".sh-bag")) return;
    let undo = null, timer = 0, unsub = () => {};
    const { el, close } = mount("sh-bag", `<aside class="sh-bag-panel"></aside>`, { leaving: true, onClose: () => { unsub(); clearTimeout(timer); } });
    const panel = $(".sh-bag-panel", el);

    const paint = () => {
      const rows = cart.lines;
      const lines = rows.map((l) => `<li>
        <button type="button" class="sh-line-art" data-open="${esc(l.handle)}" aria-label="${esc(l.title)}">${l.img ? `<img src="${esc(l.img)}" alt="">` : ""}</button>
        <div class="sh-line-text"><b>${esc(l.title)}</b><small>${esc(l.size)} · ${esc(l.color)}${l.price ? ` · ${money(l.price)}` : ""}</small>
          <div class="sh-qty" role="group" aria-label="${t("Cantitate")}">
            <button type="button" data-q="${esc(l.id)}" data-d="-1" aria-label="−1"${l.qty <= 1 ? " disabled" : ""}>−</button><output aria-live="polite">${l.qty}</output>
            <button type="button" data-q="${esc(l.id)}" data-d="1" aria-label="+1"${l.qty >= 9 ? " disabled" : ""}>+</button></div></div>
        <div class="sh-line-end"><button type="button" class="sh-link" data-rm="${esc(l.id)}">${t("Scoate")}</button></div></li>`).join("");
      const first = products.find((p) => p.models.length);
      panel.innerHTML = `<header><h2>${t("Coșul tău")} ${cart.count ? `<span>(${cart.count})</span>` : ""}</h2><button type="button" class="sh-x" aria-label="${t("Închide")}">×</button></header>` +
        (rows.length
          ? `<ul class="sh-lines">${lines}</ul><footer class="sh-bag-foot">
              <p class="sh-total"><span>${t("Produse")}</span><b>${cart.count}</b></p>
              ${cart.total ? `<p class="sh-total"><span>${t("Subtotal")}</span><b>${money(cart.total)}</b></p>` : ""}
              <p class="sh-note">${t(cart.total ? "Transportul se vede la finalizare." : "Prețul și transportul se văd la finalizare.")}</p>
              <a class="sh-btn sh-btn-gold" href="${esc(cart.link(true))}" target="_blank" rel="noopener">${t("Finalizează comanda")}</a>
              <a class="sh-link" href="${esc(cart.link(false))}" target="_blank" rel="noopener">${t("Vezi coșul în magazin")}</a>
              <p class="sh-secure">${t("◈ Plată securizată prin Shopify")}</p></footer>`
          : `<div class="sh-bag-empty"><div class="sh-bag-hanger" aria-hidden="true">${first ? `<img src="${esc(first.models[0].side || first.models[0].front)}" alt="">` : ""}</div>
              <h3>${t("Coșul tău e gol")}</h3><p>${t("Alege o piesă de pe raion și adaug-o aici.")}</p><button type="button" class="sh-btn" data-back>${t("Înapoi la raion")}</button></div>`) +
        (undo ? `<div class="sh-toast sh-toast-in" role="status">${esc(t("Scos din coș: {title}", { title: undo.title }))}<button type="button" data-undo>${t("Anulează")}</button></div>` : "");
    };

    panel.addEventListener("click", (e) => {
      const t = e.target.closest("button");
      if (!t) return;
      if (t.classList.contains("sh-x") || t.hasAttribute("data-back")) return close();
      if (t.dataset.q) cart.setQty(t.dataset.q, cart.lines.find((l) => l.id === t.dataset.q).qty + +t.dataset.d);
      if (t.dataset.rm) {
        const title = cart.lines.find((l) => l.id === t.dataset.rm).title;
        const restore = cart.remove(t.dataset.rm);
        undo = { title, restore };
        clearTimeout(timer);
        timer = setTimeout(() => { undo = null; paint(); }, 5000);
        paint();
      }
      if (t.hasAttribute("data-undo")) { undo.restore(); undo = null; }
      if (t.dataset.open) { close(); openProduct(t.dataset.open); }
    });
    unsub = cart.subscribe(paint);
    paint();
    $(".sh-x", panel).focus();
  }

  /* ---------- search ---------- */
  /* Words people type for each section, in every language of the site (all folded: no accents, lower case). */
  const SYNONYMS = {
    jachete: "jacheta jachete jaqueta jaquette jacket jackets blazer sacou kabat kabatok jakna yake yaketa",
    camasi: "camasa camasi chemise shirt shirts ing ingek riza rizi",
    pantaloni: "pantalon pantaloni pantalons pants trousers nadrag nadragok",
    compleuri: "compleu compleuri complet ensemble ensembles set sets suit suits two-piece szett szettek egyuttes komplekt komplekti kostyum",
  };
  const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
  const hay = (p) => words([p.title, p.code, p.handle, p.sizes.join(" "), p.colors.map((c) => c.label).join(" "), p.categories.map((id) => `${labelsOf(id)} ${SYNONYMS[id] || ""}`).join(" ")].join(" "));
  const near = (a, b) => { // one typo allowed (insert, delete, replace, swap) for words of 4+ letters
    if (a === b) return true;
    if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    return s.slice(i) === l.slice(i + 1);
  };
  /** how well one typed word fits a product: 0 = no, higher = better (exact word > beginning of a word > singular/plural > typo) */
  const fit = (tok, ws) => {
    let best = 0;
    for (const w of ws) {
      if (w === tok || (tok.length <= 3 && w === "h" + tok)) return 4; // "55" finds H55
      if (w.startsWith(tok)) best = Math.max(best, 3);
      else if (tok.length >= 4 && (tok.startsWith(w) && tok.length - w.length <= 2)) best = Math.max(best, 2.5); // pantalon / pantaloni
      else if (tok.length >= 5 && w.slice(0, 5) === tok.slice(0, 5)) best = Math.max(best, 2);                  // jacheta / jachete
      else if (near(tok, w)) best = Math.max(best, 1);
    }
    return best;
  };
  const deal = (p) => { const v = p.variants.filter((x) => x.price); return v.length ? v.reduce((a, b) => (b.price < a.price ? b : a)) : null; }; // the cheapest variant: price + old price
  const cheapest = (p) => deal(p)?.price ?? null;
  const dealHtml = (p) => { const d = deal(p); if (!d) return ""; const off = d.compare > d.price ? Math.round((1 - d.price / d.compare) * 100) : 0; return `<b>${money(d.price)}</b>${off >= 1 ? ` <s>${money(d.compare)}</s><i class="pd-off">-${off}%</i>` : ""}`; };
  function searchProducts(q) {
    const toks = words(q);
    if (!toks.length) return products;
    return products.map((p) => {
      const ws = hay(p), fits = toks.map((t) => fit(t, ws));
      if (fits.some((f) => !f)) return null;                    // every typed word must match something
      const code = fold(p.code), codeHit = toks.some((t) => t === code || "h" + t === code); // "55" finds H55
      return { p, score: fits.reduce((a, b) => a + b, 0) + (codeHit ? 5 : 0) + (p.models.length ? 0.5 : 0) };
    }).filter(Boolean).sort((a, b) => b.score - a.score).map((x) => x.p);
  }
  function openSearch() {
    if ($(".sh-search")) return;
    const chips = ["Pantaloni", "Compleu", "Jachetă", "Cămașă", "Negru"];
    const { el, close } = mount("sh-search", `<div class="sh-search-box">
      <div class="sh-search-field"><span aria-hidden="true">⌕</span>
        <input value="" placeholder="${t("Caută: jachetă, negru, L…")}" aria-label="${t("Caută")}" role="combobox" aria-expanded="true" aria-controls="sh-hits" autocomplete="off" spellcheck="false">
        <button type="button" aria-label="${t("Închide")}">Esc</button></div>
      <div class="sh-chips">${chips.map((c) => `<button type="button" data-q="${c}">${t(c)}</button>`).join("")}</div>
      <div class="sh-results"></div></div>`);
    const input = $("input", el), box = $(".sh-results", el);
    let hits = products, sel = 0;

    const paint = () => {
      const q = input.value.trim();
      if (q && !hits.length) {
        box.innerHTML = `<p class="sh-none">${esc(t("Nimic pentru «{q}». Încearcă: ", { q }))}<button type="button" data-clear>${t("Toată colecția")}</button></p>`;
        return;
      }
      box.innerHTML = `<ul id="sh-hits" role="listbox" class="sh-hits">${hits.map((p, i) => `<li id="sh-hit-${i}" role="option" aria-selected="${i === sel}" data-i="${i}">
        <span class="sh-hit-art">${art(p) ? `<img src="${esc(art(p))}" alt="" loading="lazy">` : ""}</span>
        <span class="sh-hit-text"><b>${esc(p.title)}</b><small>${esc([p.code, ...p.categories.map(labelOf)].join(" · "))}</small></span>
        <span class="sh-hit-price">${dealHtml(p)}${p.models.length ? "<em>3D</em>" : ""}</span></li>`).join("")}</ul>`;
    };
    const run = () => {
      hits = searchProducts(input.value);
      sel = 0; paint();
    };
    const choose = (i) => {
      const p = hits[i];
      if (!p) return;
      close();
      if (p.models.length) openProduct(p.handle); else window.open(p.url, "_blank", "noopener"); // no 3D files: the shop page
    };
    input.addEventListener("input", run);
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button"), li = e.target.closest("li[data-i]");
      if (li) return choose(+li.dataset.i);
      if (b?.hasAttribute("data-clear")) { input.value = ""; run(); input.focus(); }
      else if (b?.closest(".sh-chips")) { input.value = b.dataset.q || b.textContent; run(); input.focus(); }
      else if (b?.closest(".sh-search-field")) close();
    });
    el.addEventListener("pointerover", (e) => { const li = e.target.closest("li[data-i]"); if (li && +li.dataset.i !== sel) { sel = +li.dataset.i; $$("li", box).forEach((x, i) => x.setAttribute("aria-selected", String(i === sel))); } });
    el.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
      e.preventDefault();
      if (e.key === "Enter") return choose(sel);
      sel = Math.max(0, Math.min(hits.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1)));
      $$("li", box).forEach((x, i) => x.setAttribute("aria-selected", String(i === sel)));
      $$("li", box)[sel]?.scrollIntoView({ block: "nearest" });
    });
    paint();
    input.focus();
  }

  /* ---------- mobile menu ---------- */
  function openMenu() {
    const { el, close } = mount("sh-menu", `<div class="sh-menu-top"><span>${t("Meniu")}</span><button type="button" class="sh-x" aria-label="${t("Închide")}">×</button></div>
      <button type="button" class="sh-menu-search"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.6" cy="8.6" r="5.6"></circle><path d="m12.8 12.8 4.4 4.4"></path></svg>${t("Caută: jachetă, negru, L…")}</button>
      <ul>${[{ id: "all", label: "Toată colecția" }, ...CATEGORIES].map((c, i) => {
        const first = products.find((p) => p.handle === menu[c.id] && p.models.length) || in3d(c.id)[0]; // the picture chosen in the dashboard, else the first piece
        return `<li style="--i:${i}"><button type="button" data-go="${c.id}"><span class="sh-menu-word">${t(c.label)}</span><small>${in3d(c.id).length}</small>${first ? `<span class="sh-menu-art" aria-hidden="true"><img src="${esc(art(first))}" alt=""></span>` : ""}</button></li>`;
      }).join("")}</ul>
      <button type="button" class="sh-menu-bag">${t("Coșul tău")} ${cart.count ? `(${cart.count})` : ""}</button>`);
    $(".sh-x", el).focus();
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.classList.contains("sh-x")) close();
      else if (b.dataset.go) { close(); setCategory(b.dataset.go); }
      else if (b.classList.contains("sh-menu-search")) { close(); openSearch(); }
      else if (b.classList.contains("sh-menu-bag")) { close(); openBag(); }
    });
  }

  $(".sh-search-btn").addEventListener("click", openSearch);
  $(".sh-bag-btn").addEventListener("click", openBag);
  $(".sh-menu-btn").addEventListener("click", openMenu);

  /* ---------- sound toggle ---------- */
  const toggle = $(".dl-sound");
  const paintSound = () => {
    toggle.setAttribute("aria-pressed", String(sound.enabled));
    toggle.setAttribute("aria-label", t(sound.enabled ? "Oprește sunetul" : "Pornește sunetul"));
  };
  toggle.addEventListener("click", () => { sound.toggle(); paintSound(); });
  paintSound();
  for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, () => sound.unlock(), { once: true });

  return { openBag, setCategory, in3d };
}
