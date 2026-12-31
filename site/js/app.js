/* H3 Collection – storefront entry: loads products.json and wires the sections together. */
import { $, esc, reduceMotion, pad, wrapN, cdn } from "./util.js";
import { variantFor, loadLive, buyState, cart, priceFor, money } from "./shop.js";
import { createRail } from "./rail.js";
import { initChrome } from "./chrome.js";
import { sound } from "./sound.js";
import { flyToCart, preloadBag } from "./fly.js";
import { t } from "./i18n.js";

(() => {
  "use strict";
  const wrap360 = (a) => ((a + 180) % 360 + 360) % 360 - 180;
  const FACE = [0, 90, 180, 270];

  let products = [], rail = null, chrome = null;
  const landing = new URL(location.href).searchParams;   // the link this visit started with (the page set-up below closes any open product)

  let menu = {};   // which piece's picture each mobile-menu filter shows (dashboard > "Mobile menu pictures")
  fetch("/data/products.json")
    .then((r) => r.json())
    .then(async (d) => {
      menu = d.menu || await fetch("/data/menu.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      products = d.products.map((p) => ({ ...p, models: p.models.filter((m) => m.front || m.side).sort((a, b) => (a.label === "Sus" ? -1 : 0) - (b.label === "Sus" ? -1 : 0)) }));
      const foot = $(".sh-foot").cloneNode(true);
      foot.addEventListener("click", (e) => { if (e.target.closest("a[href^='#']")) closeProduct(); });
      overlay().append(foot);
      initStorefront();
      initLooks();
      initRest();
      preloadBag();
      initVideos();
      document.querySelectorAll("[data-row]").forEach((b) => b.addEventListener("click", () => {
        const row = document.getElementById(b.dataset.row);
        row.scrollBy({ left: row.clientWidth * 0.7 * b.dataset.dir, behavior: "smooth" });
      }));
      addEventListener("popstate", () => openFromUrl("popstate"));
      openFromUrl("load", landing);   // someone arrived on a product link: open it
    })
    .catch(() => { $("#stage").insertAdjacentHTML("beforeend", `<p style='padding:40px'>${t("Nu am putut încărca produsele.")}</p>`); });

  /* ---- buy area: "Stoc epuizat" unless the variant is available; each variant has its own cart/checkout link ---- */
  /** the model photo that belongs to a colour (falls back to the product's main photo) */
  const photoFor = (p, color) => p.photos?.find((x) => x.color === color) || p.photo;
  const shopImage = (p, color) => p.colors.find((c) => c.key === color)?.image || p.image;
  const imageFor = (p, color) => (p.models.find((m) => m.color === color) || p.models[0])?.front || cdn(shopImage(p, color), 240);
  /** the box and the picture of the piece that is on screen now (the 3D view that shows most), for the bag animation */
  function flySource(el, kind) {
    const stage = kind === "pd" ? $("#pd-view") : $(".lk-art", el.closest(".lk-sheet"));
    const shown = [...(stage?.querySelectorAll("img") || [])]
      .map((i) => ({ i, o: parseFloat(getComputedStyle(i).opacity), r: i.getBoundingClientRect() }))
      .filter((x) => x.o > 0.4 && x.r.width > 40)
      .sort((a, b) => b.o - a.o || b.r.width * b.r.height - a.r.width * a.r.height)[0];
    return [stage, shown?.i];
  }
  /** "249 RON" (struck-through old price, "de la" when sizes differ in price); empty until the live prices arrive */
  function priceHtml(p, st) {
    const x = priceFor(p, st.size, st.color);
    if (!x) return "";
    const off = x.compare ? Math.round((1 - x.price / x.compare) * 100) : 0;
    return `${x.from ? `<small>${t("de la")}</small> ` : ""}<b>${money(x.price)}</b>${x.compare ? ` <s>${money(x.compare)}</s>` : ""}${off >= 1 ? ` <i class="pd-off">-${off}%</i>` : ""}`;
  }
  function paintActions(el, p, st, kind) {
    const main = kind === "pd" ? "pd-buy" : "lk-all";
    const text = (t, extra = "") => (kind === "pd" ? t : `<span>${t}</span><b>${esc(extra)}</b>`);
    const s = buyState(p, st.size, st.color);
    if (s.kind === "out" || s.kind === "pick") {
      el.innerHTML = `<span class="${main}" aria-disabled="true">${text(t(s.kind === "out" ? "Stoc epuizat" : "Alege mărimea"))}</span>`;
    } else if (s.kind === "ready") { // available: adds to the cart and opens it; Shopify checkout starts from the cart panel
      el.innerHTML = `<button type="button" class="${main}" data-add>${text(t("Adaugă în coș"), st.size)}</button>`;
    } else { // stock/variant not known (no live data yet): the product page is the safe fallback
      el.innerHTML = `<a class="${main}" href="${esc(p.url)}" target="_blank" rel="noopener">${text(t("Vezi în magazin"))}</a>`;
    }
    el.onclick = (e) => {
      if (!e.target.closest("[data-add]")) return;
      const [stage, img] = flySource(el, kind);
      const landed = flyToCart(img, stage);          // starts the bag animation (and holds the cart badge until it lands)
      cart.add(p, s.variant, imageFor(p, st.color)); // the cart is updated right away
      landed.then(() => chrome.openBag());           // the cart panel opens once the bag has arrived
    };
  }

  function initStorefront() {
    rail = createRail($("#stage"), { onOpen: goToProduct, sound });
    chrome = initChrome({ products, onCategory: showCategory, openProduct: goToProduct, sound, menu });
    showCategory("all");
    $("#stage").addEventListener("click", (e) => { if (e.target.closest("[data-cat-all]")) chrome.setCategory("all"); });
    $(".pd-close").addEventListener("click", closeProduct);
    addEventListener("keydown", (e) => { if (e.key === "Escape" && !$(".sh-overlay")) closeProduct(); });
  }
  /** pieces that hang on the rail once per colour (p.railColors, set in the dashboard); every other piece hangs once */
  const railEntries = (list) => list.flatMap((p) => {
    const colors = p.railColors;
    if (!colors?.length) return [p];
    const picks = colors.map((c) => p.models.find((m) => m.color === c)).filter(Boolean);
    if (picks.length < 2) return [p];
    return picks.map((m) => ({ ...p, models: [m], apex: m.apexSide ?? p.apex, railColor: m.color, title: `${p.title}, ${m.label}` }));
  });
  function showCategory(id) {
    closeProduct();
    rail.setList(railEntries(chrome.in3d(id)), `<p>${t("Nu avem încă piese 3D în această categorie.")}</p><button type="button" data-cat-all>${t("Toată colecția")}</button>`);
  }

  const radios = (box, list, current, onPick) => {
    box.innerHTML = list.map((o) => `<button type="button" role="radio" aria-checked="${o.key === current}" data-k="${esc(o.key)}"${o.off ? " disabled" : ""}>${esc(o.label)}</button>`).join("");
    box.onclick = (e) => { const b = e.target.closest("button"); if (b && !b.disabled) onPick(b.dataset.k); };
  };
  const overlay = () => $("#detaliu");
  /* ---- every product has its own link: ?produs=<handle> (and &culoare=<colour>), e.g. for ads. Other parameters
     (utm_*, fbclid, lang) are kept. Opening a product adds a history entry, so the back button closes it. ---- */
  const pageTitle = document.title;
  function productUrl(handle, color) {
    const u = new URL(location.href);
    u.searchParams.delete("produs"); u.searchParams.delete("culoare");
    if (handle) u.searchParams.set("produs", handle);
    if (handle && color) u.searchParams.set("culoare", color);
    return u;
  }
  const hasProductInUrl = () => new URL(location.href).searchParams.has("produs");
  /** the page address says which product is open: open it (also used by the back / forward buttons) */
  function openFromUrl(via, q = new URL(location.href).searchParams) {
    const handle = q.get("produs");
    if (handle && products.some((x) => x.handle === handle)) goToProduct(handle, q.get("culoare") || undefined, via);
    else closeProduct("popstate");
  }

  function closeProduct(via) {
    overlay().hidden = true; document.body.style.overflow = ""; document.body.classList.remove("pd-open");
    $("#pd-vid video")?.pause();
    document.title = pageTitle;
    if (via !== "popstate" && hasProductInUrl()) {   // closed with the X / Esc: take the product out of the address
      if (history.state?.pushed) history.back();     // we added that entry ourselves: go back to the page we came from
      else history.replaceState(null, "", productUrl(null));   // the visitor arrived on the product link directly
    }
  }
  function goToProduct(handle, color, via) {
    const p = products.find((x) => x.handle === handle);
    if (!p) return;
    renderDetail(p, color);
    overlay().hidden = false; overlay().scrollTop = 0;
    document.body.style.overflow = "hidden";
    document.body.classList.add("pd-open");
    document.title = `${p.title} · H3 Collection`;
    const url = productUrl(handle, color && p.colors.some((c) => c.key === color) ? color : null);
    if (via === "popstate") return;
    if (via === "load") history.replaceState({ produs: handle }, "", url);
    else if (hasProductInUrl()) history.replaceState({ produs: handle, pushed: history.state?.pushed }, "", url);  // product -> another product
    else history.pushState({ produs: handle, pushed: true }, "", url);
  }

  /* ---- product detail: 360° viewer + variant picker + checkout ---- */
  function renderDetail(p, startColor) {
    const host = $("#pd");
    const colorModels = p.models.some((m) => m.color);
    const stacked = p.models.length > 1 && !colorModels; // top + bottom sets are shown one above the other
    const pieceChips = false;
    const flat = !p.models.length; // no 3D files: the Shopify picture of the chosen colour is shown instead
    const st = { model: 0, color: p.models[0]?.color || p.colors[0]?.key, size: null };
    if (startColor && p.colors.some((c) => c.key === startColor)) { // opened from a colour's hanger: start on that colour
      st.color = startColor;
      const mi = p.models.findIndex((m) => m.color === startColor);
      if (mi >= 0) st.model = mi;
    }

    host.innerHTML = `
      <div class="pd-media">
        <div class="pd-thumbs" id="pd-thumbs" role="tablist"></div>
        <div class="pd-stage"><div class="pd-view" id="pd-view"></div><div class="pd-turn" id="pd-turn"></div><div class="pd-vid" id="pd-vid" hidden></div><span class="pd-360" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20.5 4v4.5H16"/></svg><b>360°</b></span></div>
      </div>
      <div class="pd-info">
        <p class="pd-code">${esc(p.code)}</p><h2>${esc(p.title)}</h2><p class="pd-price" id="pd-price"></p>
        <div class="pd-flags">
          <span class="pd-flag ${flat ? "" : "on"}">${t("Model 3D")}</span>
          <span class="pd-flag ${p.photo ? "on" : ""}">${t("Poză pe model")}</span>
          <span class="pd-flag ${p.video ? "on" : ""}">${t("Video")}</span>
        </div>
        ${pieceChips ? `<div class="pd-group"><span>${t("Piesă")}</span><div class="lk-sizes" id="pd-pieces" role="radiogroup"></div></div>` : ""}
        ${p.colors.length > 1 ? `<div class="pd-group"><span>${t("Culoare")}</span><div class="lk-sizes" id="pd-colors" role="radiogroup"></div></div>` : ""}
        <div class="pd-group"><span>${t("Mărime")}</span><div class="lk-sizes" id="pd-sizes" role="radiogroup"></div></div>
        <div class="pd-actions" id="pd-actions"></div>
        <a class="pd-link" href="${esc(p.url)}" target="_blank" rel="noopener">${t("Vezi produsul în magazin →")}</a>
      </div>`;
    const viewer = createViewer($("#pd-view"), $("#pd-turn"));
    const vid = $("#pd-vid");
    /* what the stage can show: the 360° view, pictures of the real piece, the video */
    const base = (u) => String(u || "").split("?")[0].replace(/^https?:/, "");
    const reals = () => {   // the model photo from the dashboard, else the shop picture of this colour; then the other shop pictures
      const mp = photoFor(p, st.color);
      const list = [mp ? { src: mp.src, thumb: mp.src, label: t("Pe model"), model: true } : { src: cdn(shopImage(p, st.color), 1100), thumb: cdn(shopImage(p, st.color), 200), label: t("Foto") }];
      const seen = new Set([base(mp ? "" : shopImage(p, st.color))]);
      (p.shopImages || []).forEach((u) => { if (!seen.has(base(u))) { seen.add(base(u)); list.push({ src: cdn(u, 1100), thumb: cdn(u, 200), label: String(list.length + 1) }); } });
      return list;
    };
    const videoOf = () => (p.video ? { src: p.video, poster: p.poster } : p.shopVideo || null);
    st.tab = flat ? "p0" : "3d";
    const drawThumbs = () => {
      const R = reals(), V = videoOf();
      $("#pd-thumbs").innerHTML =
        (flat ? "" : `<button type="button" class="pd-thumb" data-tab="3d" role="tab" aria-selected="${st.tab === "3d"}"><img src="${esc(p.models[0]?.front || p.models[0]?.side || "")}" alt=""><span>360°</span></button>`) +
        R.map((x, i) => `<button type="button" class="pd-thumb" data-tab="p${i}" role="tab" aria-selected="${st.tab === "p" + i}"><img src="${esc(x.thumb)}" alt="" loading="lazy"><span>${esc(x.label)}</span></button>`).join("") +
        (V ? `<button type="button" class="pd-thumb is-video" data-tab="video" role="tab" aria-selected="${st.tab === "video"}" aria-label="${t("Video")}">${V.poster ? `<img src="${esc(V.poster)}" alt="">` : `<video src="${esc(V.src)}#t=0.1" muted playsinline preload="metadata"></video>`}<span>${t("Video")}</span></button>` : "");
      const on = $("#pd-thumbs [aria-selected=true]"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    const setTab = (tab) => {
      st.tab = tab;
      $(".pd-stage").dataset.tab = tab === "3d" ? "3d" : "other";   // the 360° badge only shows on the turnable view
      const video = tab === "video";
      $("#pd-view").hidden = $("#pd-turn").hidden = video;
      vid.hidden = !video;
      if (!video) { vid.querySelector("video")?.pause(); vid.innerHTML = ""; }
      if (video) {
        const V = videoOf();
        vid.innerHTML = `<video src="${esc(V.src)}" ${V.poster ? `poster="${esc(V.poster)}"` : ""} muted loop playsinline controls autoplay></video>`;
        vid.querySelector("video").play().catch(() => {});
      } else if (tab === "3d") { stacked ? viewer.setStack(p.models) : viewer.set(p.models[st.model]); }
      else { const x = reals()[+tab.slice(1)] || reals()[0]; viewer.photo(x.src, !x.model); }
      drawThumbs();
    };
    const show3d = (m) => { if (m) st.model = Math.max(0, p.models.indexOf(m)); setTab(flat ? "p0" : "3d"); };
    $("#pd-thumbs").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (b) setTab(b.dataset.tab); };
    const draw = () => {
      if ($("#pd-colors")) radios($("#pd-colors"), p.colors, st.color, (k) => {
        st.color = k; st.size = null;
        if (hasProductInUrl()) history.replaceState(history.state, "", productUrl(p.handle, k)); // the link keeps the chosen colour
        const mi = p.models.findIndex((m) => m.color === k);
        const changed = mi >= 0 && mi !== st.model;
        if (mi >= 0) st.model = mi;
        if (st.tab === "video") { drawThumbs(); draw(); return; }   // watching the video: a colour change does not interrupt it
        if (st.tab.startsWith("p") || flat) setTab("p0");            // the picture of the new colour
        else if (changed) setTab("3d");
        else drawThumbs();
        draw();
      });
      if ($("#pd-pieces")) radios($("#pd-pieces"), p.models.map((m, i) => ({ key: String(i), label: m.label })), String(st.model), (k) => {
        st.model = +k; show3d(p.models[st.model]); draw();
      });
      radios($("#pd-sizes"), p.sizes.map((s) => ({ key: s, label: s, off: variantFor(p, s, st.color)?.available === false })), st.size, (k) => { st.size = k; draw(); });
      $("#pd-price").innerHTML = priceHtml(p, st);
      paintActions($("#pd-actions"), p, st, "pd");
    };
    show3d(p.models[st.model]);
    host.dataset.handle = p.handle;
    draw();
    renderExtra(p);
    loadLive(p).then(() => { if (host.dataset.handle === p.handle) { draw(); drawThumbs(); } }); // live stock from Shopify, when reachable
  }

  /* the video lives in the product gallery now (thumbnail next to 360° and "Pe model"); this only clears the old block */
  function renderExtra() { $("#pd-extra").innerHTML = ""; }

  function createViewer(box, turnBar) {
    let imgs = [], angle = 0, tween = null, drag = null, raf = 0;
    const draw = () => {
      const a = ((angle % 360) + 360) % 360, b = Math.floor(a / 90) % 4, c = (b + 1) % 4, d = (a - 90 * b) / 90;
      imgs.forEach((img) => {
        const g = +img.dataset.g;
        img.style.opacity = g === b ? Math.min(1, (1 - d) * 2) : g === c ? Math.min(1, 2 * d) : 0;
        img.style.transform = `rotateY(${(0.45 * wrap360(a - FACE[g])).toFixed(2)}deg)${g === 3 ? " scaleX(-1)" : ""}`;
      });
      const face = Math.round(a / 90) % 4;
      turnBar.querySelectorAll(".pd-seg button").forEach((btn, i) => btn.setAttribute("aria-pressed", String((face === 3 ? 1 : face) === i)));
    };
    const loop = () => {
      raf = 0;
      if (tween) {
        const k = Math.min(1, (performance.now() - tween.t) / tween.dur);
        angle = tween.from + (tween.to - tween.from) * (1 - Math.pow(1 - k, 3));
        if (k >= 1) tween = null;
      }
      draw();
      if (tween) raf = requestAnimationFrame(loop);
    };
    const go = (to) => { tween = { from: angle, to: angle + wrap360(to - angle), t: performance.now(), dur: reduceMotion ? 1 : 380 }; if (!raf) raf = requestAnimationFrame(loop); };
    box.onpointerdown = (e) => { if (!imgs.length) return; drag = { x: e.clientX }; tween = null; box.setPointerCapture(e.pointerId); };
    box.onpointermove = (e) => { if (!drag) return; angle -= (e.clientX - drag.x) * 0.6; drag.x = e.clientX; draw(); };
    box.onpointerup = box.onpointercancel = () => { if (drag) { drag = null; go(90 * Math.round(angle / 90)); } };
    const faces = (m) => {
      const front = m.front || m.side, side = m.side || front, back = m.back || front;
      return [front, side, back, side].map((s, g) => `<img src="${esc(s)}" data-g="${g}" alt="" draggable="false">`).join("");
    };
    const bar = () => {
      turnBar.innerHTML = `<button type="button" class="pd-arrow" data-d="-1" aria-label="${t("Înapoi")}">‹</button><span class="pd-seg">${["Față", "Profil", "Spate"].map((w) => `<button type="button" aria-pressed="false">${t(w)}</button>`).join("")}</span><button type="button" class="pd-arrow" data-d="1" aria-label="${t("Înainte")}">›</button>`;
      [...turnBar.querySelectorAll(".pd-seg button")].forEach((btn, i) => (btn.onclick = () => go(FACE[i])));
      turnBar.querySelectorAll(".pd-arrow").forEach((btn) => (btn.onclick = () => go(90 * Math.round(angle / 90) + 90 * +btn.dataset.d)));   // one quarter turn to either side
      draw();
    };
    return {
      photo(src, flat = false) {
        box.classList.remove("is-stack");
        imgs = []; turnBar.innerHTML = "";
        box.innerHTML = `<img${flat ? ' class="pd-flat"' : ""} src="${esc(src)}" alt="" draggable="false">`;
      },
      setStack(models) {
        box.classList.add("is-stack");
        box.innerHTML = models.map((m) => `<div class="pd-piece">${faces(m)}</div>`).join("");
        imgs = [...box.querySelectorAll("img")];
        bar();
      },
      set(m) {
        box.classList.remove("is-stack");
        box.innerHTML = faces(m);
        imgs = [...box.children];
        bar();
      }
    };
  }

  /* ================= Section 2: "Pe model" – same carousel as the original "Ținute" ================= */
  function initLooks() {
    const rank = (p) => p.lookOrder ?? Infinity; // p.lookOrder (dashboard: "Show first in Pe model") goes first; the rest keep their normal order
    const looks = products.filter((p) => p.photo).sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1));
    const n = looks.length;
    $("#lk-note").textContent = t("{n} din {total} piese au poză pe model. Atinge un model ca să-l vezi în față, împreună cu piesa lui. Restul colecției e mai jos.", { n, total: products.length });
    if (!n) { $("#pe-model").hidden = true; return; }

    const fan = $("#lk-fan"), wheel = $("#lk-wheel"), count = $("#lk-count");
    const sel = Object.fromEntries(looks.map((p) => [p.handle, { color: p.models[0].color || p.colors[0]?.key, size: null }]));
    fan.innerHTML = looks.map((p, i) =>
      `<button type="button" class="lk-model" style="--ar:${p.photo.w} / ${p.photo.h}" data-i="${i}" aria-label="${esc(t("Vezi modelul: {title}", { title: p.title }))}">` +
      `<img src="${esc(p.photo.src)}" alt="${esc(p.title)}" draggable="false" decoding="async"></button>`).join("");
    const buttons = [...fan.children];

    // the index lists every product and says whether it has a model photo
    $("#lk-index").innerHTML = products.map((p) => {
      const i = looks.indexOf(p);
      return `<button type="button" class="${i >= 0 ? "on" : ""}" ${i >= 0 ? `data-i="${i}"` : `data-rest="${esc(p.handle)}"`} aria-label="${esc(p.title)}: ${t(i >= 0 ? "are poză pe model" : "nu are poză pe model, vezi-l în Restul colecției")}">${esc(p.code)}</button>`;
    }).join("");
    const chips = [...$("#lk-index").children];

    let cur = 0;
    const setPositions = () => {
      buttons.forEach((b, i) => {
        const d = wrapN(i - cur, n), pos = d === 0 || Math.abs(d) === 1 ? String(d) : "far";
        b.dataset.pos = pos;
        b.tabIndex = d === 0 || pos === "far" ? -1 : 0;
        b.setAttribute("aria-hidden", String(d === 0 || pos === "far"));
      });
      count.innerHTML = `<b>${pad(cur + 1)}</b> / ${pad(n)}`;
      chips.forEach((c) => c.classList.toggle("cur", c.dataset.i !== undefined && +c.dataset.i === cur));
    };

    const renderSheet = (dir) => {
      const p = looks[cur], s = sel[p.handle];
      const pieces = p.models.some((m) => m.color) ? [p.models.find((m) => m.color === s.color) || p.models[0]] : p.models;
      const cols = pieces.length === 1 ? ["3 / span 2"] : pieces.length === 2 ? ["2 / span 2", "4 / span 2"] : ["1 / span 2", "3 / span 2", "5 / span 2"];
      const sheet = document.createElement("div");
      sheet.className = "lk-sheet lk-in lk-drop";
      sheet.style.setProperty("--dir", dir);
      sheet.innerHTML = `
        <div class="lk-title"><p class="lk-eyebrow">${t("În această ținută")}</p><h3>${esc(p.title)}</h3><p class="lk-price"></p></div>
        <ul class="lk-items">${pieces.map((m, k) =>
          `<li class="lk-picked" style="--k:${k};grid-column:${cols[k]}"><button type="button" class="lk-art" aria-label="${esc(t("Vezi în 3D: {title}", { title: p.title }))}">` +
          `<img class="dl-art" src="${esc(m.front || m.side)}" style="--ap:${m.apex ?? 0.07}" alt="" draggable="false" decoding="async"></button></li>`).join("")}</ul>
        <div class="lk-buy">
          ${p.colors.length > 1 ? `<div class="lk-group"><span>${t("Culoare")}</span><div class="lk-sizes" data-role="color" role="radiogroup"></div></div>` : ""}
          <div class="lk-group"><span>${t("Mărime")}</span><div class="lk-sizes lk-sizes-big" data-role="size" role="radiogroup"></div></div>
          <div class="lk-actions"></div>
          <button type="button" class="lk-see">${t("Vezi în 3D →")}</button>
        </div>`;
      wheel.replaceChildren(sheet);
      const refresh = () => {
        const cb = $('[data-role="color"]', sheet);
        if (cb) radios(cb, p.colors, s.color, (k) => {
          s.color = k; s.size = null;
          const m = p.models.find((x) => x.color === k);
          if (m) { const img = $(".lk-art img", sheet); img.src = m.front || m.side; img.style.setProperty("--ap", m.apex ?? 0.07); }
          const ph = photoFor(p, k), mb = buttons[cur];   // the model wearing this colour
          if (mb && ph) { mb.style.setProperty("--ar", `${ph.w} / ${ph.h}`); const mi = $("img", mb); if (mi.getAttribute("src") !== ph.src) { mi.classList.add("lk-swap"); mi.src = ph.src; mi.decode?.().catch(() => {}).finally(() => mi.classList.remove("lk-swap")); } }
          refresh();
        });
        radios($('[data-role="size"]', sheet), p.sizes.map((z) => ({ key: z, label: z, off: variantFor(p, z, s.color)?.available === false })), s.size, (k) => { s.size = k; refresh(); });
        $(".lk-price", sheet).innerHTML = priceHtml(p, s);
        paintActions($(".lk-actions", sheet), p, s, "lk");
      };
      refresh();
      (p.photos || []).forEach((x) => { const im = new Image(); im.src = x.src; });
      loadLive(p).then(() => { if (sheet.isConnected) refresh(); });
      $(".lk-art", sheet).onclick = () => goToProduct(p.handle);
      $(".lk-see", sheet).onclick = () => goToProduct(p.handle);
    };

    const show = (i, dir = 1) => {
      cur = ((i % n) + n) % n; setPositions(); renderSheet(dir);
      const p = looks[cur], ph = photoFor(p, sel[p.handle].color), mb = buttons[cur];
      if (ph && mb && $("img", mb).getAttribute("src") !== ph.src) { mb.style.setProperty("--ar", `${ph.w} / ${ph.h}`); $("img", mb).src = ph.src; }
    };
    let swiped = false, sx = null;
    fan.addEventListener("click", (e) => {
      const b = e.target.closest(".lk-model");
      if (swiped) { swiped = false; return; }
      if (b && +b.dataset.i !== cur) show(+b.dataset.i, wrapN(+b.dataset.i - cur, n) > 0 ? 1 : -1);
    });
    fan.addEventListener("pointerdown", (e) => { sx = e.clientX; swiped = false; });
    fan.addEventListener("pointerup", (e) => {
      if (sx === null) return;
      const dx = e.clientX - sx; sx = null;
      if (Math.abs(dx) > 50) { swiped = true; show(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); }
    });
    $("#lk-prev").onclick = () => show(cur - 1, -1);
    $("#lk-next").onclick = () => show(cur + 1, 1);
    $("#lk-index").addEventListener("click", (e) => {
      const c = e.target.closest("button[data-i]");
      if (c && +c.dataset.i !== cur) show(+c.dataset.i, wrapN(+c.dataset.i - cur, n) > 0 ? 1 : -1);
    });
    show(0);
  }

  /* ============ "Restul colecției": every product without a model photo, with the picture picked in Shopify ============ */
  function initRest() {
    const rest = products.filter((p) => !p.photo);
    const box = $("#rest"), rowA = $("#rs-row"), rowB = $("#rs-row-b");
    if (!rest.length) { box.hidden = true; return; }
    $("#rs-note").textContent = t("{n} piese, cu poza aleasă în magazin. Trage sau derulează: cele două rânduri se mișcă în sensuri opuse. Atinge o piesă ca să alegi culoarea și mărimea.", { n: rest.length });
    const card = (p) => {
      const n = p.colors.length, sizes = p.sizes.length ? `${p.sizes[0]}–${p.sizes[p.sizes.length - 1]}` : "";
      const img = p.colors[0]?.image || p.image;
      return `<button type="button" role="listitem" class="rs-card" data-handle="${esc(p.handle)}" aria-label="${esc(t("Vezi produsul: {title}", { title: p.title }))}">` +
        `<span class="rs-img">${img ? `<img src="${esc(cdn(img, 640))}" alt="${esc(p.title)}" loading="lazy" decoding="async" draggable="false">` : ""}</span>` +
        `<span class="rs-meta"><small>${esc(p.code)}</small><b>${esc(p.title)}</b>` +
        `<span>${n} ${t(n === 1 ? "culoare" : "culori")}${sizes ? ` · ${esc(sizes)}` : ""}</span></span></button>`;
    };
    const two = rest.length > 3; // too few pieces for two rows: keep one
    rowA.innerHTML = rest.filter((_, i) => !two || i % 2 === 0).map(card).join("");
    rowB.innerHTML = two ? rest.filter((_, i) => i % 2 === 1).map(card).join("") : "";
    rowB.hidden = !two;
    const rows = two ? [rowA, rowB] : [rowA];
    box.addEventListener("error", (e) => { if (e.target.tagName === "IMG" && e.target.closest(".rs-img")) e.target.closest(".rs-img").classList.add("is-empty"); }, true);
    box.addEventListener("click", (e) => { const c = e.target.closest(".rs-card"); if (c) goToProduct(c.dataset.handle); });

    /* ---- two rows that move in opposite directions: row 1 goes left, row 2 goes right ---- */
    const maxOf = (r) => Math.max(0, r.scrollWidth - r.clientWidth);
    const other = (r) => (r === rowA ? rowB : rowA);
    const mirror = (r) => { const m = maxOf(r); return (1 - (m ? r.scrollLeft / m : 0)) * maxOf(other(r)); }; // dragged 30% along -> the other is 30% from its far end
    let goal = null, raf = 0;
    const lockUntil = new Map(); // row -> time until which its scroll events are our own doing (not the user's)
    const follow = () => {
      raf = 0;
      if (!goal) return;
      const r = goal.row, d = goal.left - r.scrollLeft;
      lockUntil.set(r, performance.now() + 140);      // the scroll events we cause ourselves are ignored
      if (reduceMotion || Math.abs(d) < 0.8) { r.scrollLeft = goal.left; goal = null; return; }
      r.scrollLeft += d * 0.16;                       // ease towards the mirrored position
      raf = requestAnimationFrame(follow);
    };
    const onScroll = (e) => {
      const r = e.currentTarget;
      if (performance.now() < (lockUntil.get(r) || 0) || (goal && goal.row === r)) return;
      goal = { row: other(r), left: mirror(r) };
      if (!raf) raf = requestAnimationFrame(follow);
    };
    if (two) {
      rows.forEach((r) => r.addEventListener("scroll", onScroll, { passive: true }));
      const place = () => { lockUntil.set(rowB, performance.now() + 140); rowB.scrollLeft = mirror(rowA); }; // row 2 starts at its far end
      new ResizeObserver(place).observe(rowA);
      requestAnimationFrame(place);
    }

    /* mouse drag on either row (touch and trackpads already scroll natively) */
    let drag = null;
    rows.forEach((r) => r.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      drag = { r, x: e.clientX, left: r.scrollLeft, moved: false };
    }));
    addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; drag.r.classList.add("is-drag"); }
      if (drag.moved) drag.r.scrollLeft = drag.left - dx;
    });
    addEventListener("pointerup", () => {
      if (!drag) return;
      const d = drag; drag = null; d.r.classList.remove("is-drag");
      if (d.moved) { d.r.dataset.dragged = "1"; setTimeout(() => delete d.r.dataset.dragged, 0); }
    });
    box.addEventListener("click", (e) => { if (e.target.closest(".rs-row")?.dataset.dragged) { e.stopPropagation(); e.preventDefault(); } }, true); // a drag is not a tap

    // the chips under "Pe model" lead here for products that have no model photo
    $("#lk-index").addEventListener("click", (e) => {
      const c = e.target.closest("button[data-rest]");
      const el = c && [...box.querySelectorAll(".rs-card")].find((x) => x.dataset.handle === c.dataset.rest);
      if (!el) return;
      const row = el.parentElement;
      box.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      const left = el.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft - parseFloat(getComputedStyle(row).paddingLeft);
      row.scrollTo({ left, behavior: reduceMotion ? "auto" : "smooth" });
      el.classList.add("is-hit"); setTimeout(() => el.classList.remove("is-hit"), 1600);
    });
  }

  /* ================= Section 3: videos autoplay (muted, only while visible); tap opens the product ================= */
  function initVideos() {
    const list = products.filter((p) => p.video);
    const row = $("#videos");
    if (!list.length) { $("#video").hidden = true; return; }
    row.innerHTML = list.map((p) =>
      `<button type="button" class="sh-worn-card is-video" data-handle="${esc(p.handle)}" aria-label="${esc(t("Vezi produsul: {title}", { title: p.title }))}">` +
      `<video src="${esc(p.video)}" poster="${esc(p.poster)}" muted loop playsinline preload="metadata" aria-hidden="true"></video>` +
      `<span class="sh-worn-text"><b>${esc(p.title)}</b><span>${t("Vezi produsul →")}</span></span></button>`).join("");
    const vids = [...row.querySelectorAll("video")];
    vids.forEach((v) => { v.muted = true; v.setAttribute("webkit-playsinline", ""); });
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) e.target.play().catch(() => {}); else e.target.pause();
    }), { threshold: 0.35 });
    vids.forEach((v) => io.observe(v));
    row.addEventListener("click", (e) => {
      const card = e.target.closest(".is-video");
      if (card) goToProduct(card.dataset.handle);
    });
  }
})();
