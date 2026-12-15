/* H3 Collection – data-driven storefront. Renders products.json into the original design's markup. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wrap360 = (a) => ((a + 180) % 360 + 360) % 360 - 180;
  const wrapN = (x, n) => ((x % n) + n + n / 2) % n - n / 2;
  const FACE = [0, 90, 180, 270];
  const pad = (n) => String(n).padStart(2, "0");

  let products = [];

  fetch("/data/products.json")
    .then((r) => r.json())
    .then((d) => {
      products = d.products.map((p) => ({ ...p, models: [...p.models].sort((a) => (a.label === "Sus" ? -1 : 1)) }));
      initRail();
      initLooks();
      initVideos();
      document.querySelectorAll("[data-row]").forEach((b) => b.addEventListener("click", () => {
        const row = document.getElementById(b.dataset.row);
        row.scrollBy({ left: row.clientWidth * 0.7 * b.dataset.dir, behavior: "smooth" });
      }));
    })
    .catch(() => { $("#stage").insertAdjacentHTML("beforeend", "<p style='padding:40px'>Nu am putut încărca produsele.</p>"); });

  /* ---- shared buy logic: exact variant checkout link when known, product page otherwise ---- */
  const variantFor = (p, size, color) => p.variants.find((v) => v.size === size && v.color === color);
  function buyInfo(p, size, color) {
    const v = size && variantFor(p, size, color);
    const out = !!v && v.available === false;
    return { href: v?.checkout || p.url, label: out ? "Stoc epuizat" : size ? "Cumpără acum" : "Alege mărimea", disabled: !size || out };
  }
  const radios = (box, list, current, onPick) => {
    box.innerHTML = list.map((o) => `<button type="button" role="radio" aria-checked="${o.key === current}" data-k="${esc(o.key)}"${o.off ? " disabled" : ""}>${esc(o.label)}</button>`).join("");
    box.onclick = (e) => { const b = e.target.closest("button"); if (b && !b.disabled) onPick(b.dataset.k); };
  };
  const overlay = () => $("#detaliu");
  function closeProduct() { overlay().hidden = true; document.body.style.overflow = ""; }
  function goToProduct(handle) {
    const p = products.find((x) => x.handle === handle);
    if (!p) return;
    renderDetail(p);
    overlay().hidden = false; overlay().scrollTop = 0;
    document.body.style.overflow = "hidden";
  }

  /* ================= Section 1: every piece hangs in profile; hover turns it to the front; click opens the product ================= */
  function initRail() {
    const stage = $("#stage");
    const list = products.filter((p) => p.models.length);
    const n = list.length;
    const K = n * Math.ceil(24 / n); // enough hangers to fill any screen
    const items = Array.from({ length: K }, (_, k) => {
      const p = list[k % n], m = p.models[0];
      const front = m.front || m.side, side = m.side || front;
      const el = document.createElement("div");
      el.className = "dl-item";
      el.setAttribute("role", "option");
      el.setAttribute("aria-label", p.title);
      el.style.setProperty("--hook", "0.05");
      el.innerHTML = `<img class="dl-art dl-hook" src="${esc(side)}" alt="" draggable="false">` +
        `<div class="dl-body"><img class="dl-art dl-card dl-cut dl-side-card" src="${esc(side)}" alt="" draggable="false">` +
        `<img class="dl-art dl-card dl-cut dl-front-card" src="${esc(front)}" alt="${esc(p.title)}" draggable="false" style="opacity:0"></div>` +
        `<span class="dl-pill" aria-hidden="true">Deschide</span>`;
      stage.appendChild(el);
      return { el, p, side, front, hook: $(".dl-hook", el), sideCard: $(".dl-side-card", el), frontCard: $(".dl-front-card", el) };
    });

    let pos = 0, drawn = NaN, vel = 0, drag = null, hover = -1, W = 330, VW = 1000, dirty = true;
    const spacing = () => W * 0.46;
    const measure = () => { W = items[0].el.offsetWidth || 330; VW = stage.clientWidth; dirty = true; };
    addEventListener("resize", measure);

    const layout = (moving) => {
      const sp = spacing();
      items.forEach((it, k) => {
        let x = wrapN(k - pos, K) * sp;
        if (hover >= 0 && k !== hover) {          // neighbours step aside for the open piece
          const dh = wrapN(k - hover, K), a = Math.abs(dh);
          if (a <= 4) x += Math.sign(dh) * W * 0.34 * (1 - (a - 1) / 4);
        }
        const out = Math.abs(x) > VW / 2 + W / 2;
        it.el.style.visibility = out ? "hidden" : "";
        it.el.style.transition = moving ? "none" : "transform .5s cubic-bezier(.2,.75,.25,1)";
        it.el.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
        it.el.style.zIndex = k === hover ? "30" : "10";
      });
    };
    const applyHover = () => {
      items.forEach((it, k) => {
        const on = k === hover;
        it.el.classList.toggle("is-hover", on);
        it.frontCard.style.opacity = on ? "1" : "0";
        it.sideCard.style.opacity = on ? "0" : "1";
        it.hook.src = on ? it.front : it.side;
      });
      stage.classList.toggle("is-hover", hover >= 0);
      dirty = true;
    };
    const setHover = (k) => { if (k !== hover) { hover = k; applyHover(); } };
    const hoverAt = (clientX) => {
      const r = stage.getBoundingClientRect(), x = clientX - r.left - r.width / 2, sp = spacing();
      if (hover >= 0 && Math.abs(x - wrapN(hover - pos, K) * sp) < W * 0.3) return hover;
      const k = Math.round(x / sp + pos);
      return ((k % K) + K) % K;
    };

    const tick = () => {
      if (!drag && vel) {
        pos += vel; vel *= 0.93;
        if (Math.abs(vel) < 0.0015) vel = 0;
      }
      if (pos !== drawn || dirty) { layout(pos !== drawn); drawn = pos; dirty = false; }
      requestAnimationFrame(tick);
    };

    stage.addEventListener("pointerdown", (e) => {
      drag = { last: e.clientX, moved: 0 }; vel = 0;
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", (e) => {
      if (drag) {
        const dx = e.clientX - drag.last;
        drag.last = e.clientX; drag.moved += Math.abs(dx);
        if (drag.moved > 6) setHover(-1);
        pos -= dx / spacing(); vel = -dx / spacing();
      } else if (e.pointerType === "mouse") setHover(hoverAt(e.clientX));
    });
    stage.addEventListener("pointerleave", (e) => { if (!drag && e.pointerType === "mouse") setHover(-1); });
    const release = (e, cancelled) => {
      if (!drag) return;
      const moved = drag.moved; drag = null;
      if (!cancelled && moved < 6) {
        const k = e.pointerType === "mouse" && hover >= 0 ? hover : hoverAt(e.clientX);
        setHover(-1);
        goToProduct(items[k].p.handle);
        return;
      }
      vel = Math.max(-0.5, Math.min(0.5, vel));
    };
    stage.addEventListener("pointerup", (e) => release(e, false));
    stage.addEventListener("pointercancel", (e) => release(e, true));
    stage.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") pos += 1;
      if (e.key === "ArrowLeft") pos -= 1;
    });
    $(".pd-close").addEventListener("click", closeProduct);
    addEventListener("keydown", (e) => { if (e.key === "Escape") closeProduct(); });

    stage.style.setProperty("--w", "clamp(200px, 17vw, 270px)");
    stage.style.setProperty("--dl-reach", "1.55");
    measure();
    stage.classList.add("dl-ready");
    requestAnimationFrame(tick);
  }

  /* ---- product detail: 360° viewer + variant picker + checkout ---- */
  function renderDetail(p) {
    const host = $("#pd");
    const colorModels = p.models.some((m) => m.color);
    const pieceChips = p.models.length > 1 && !colorModels;
    const st = { model: 0, color: p.models[0].color || p.colors[0]?.key, size: null };

    host.innerHTML = `
      <div class="pd-media">
        ${p.photo ? `<div class="pd-thumbs" role="tablist"><button type="button" class="pd-thumb" id="th-3d" role="tab" aria-selected="true"><img src="${esc(p.models[0].front || p.models[0].side)}" alt=""><span>360°</span></button><button type="button" class="pd-thumb" id="th-photo" role="tab" aria-selected="false"><img src="${esc(p.photo.src)}" alt=""><span>Pe model</span></button></div>` : ""}
        <div class="pd-stage"><div class="pd-view" id="pd-view"></div><div class="pd-turn" id="pd-turn"></div></div>
      </div>
      <div class="pd-info">
        <p class="pd-code">${esc(p.code)}</p><h2>${esc(p.title)}</h2>
        <div class="pd-flags">
          <span class="pd-flag on">Model 3D</span>
          <span class="pd-flag ${p.photo ? "on" : ""}">Poză pe model</span>
          <span class="pd-flag ${p.video ? "on" : ""}">Video</span>
        </div>
        ${pieceChips ? `<div class="pd-group"><span>Piesă</span><div class="lk-sizes" id="pd-pieces" role="radiogroup"></div></div>` : ""}
        ${p.colors.length > 1 ? `<div class="pd-group"><span>Culoare</span><div class="lk-sizes" id="pd-colors" role="radiogroup"></div></div>` : ""}
        <div class="pd-group"><span>Mărime</span><div class="lk-sizes" id="pd-sizes" role="radiogroup"></div></div>
        <a class="pd-buy" id="pd-buy" target="_blank" rel="noopener"></a>
        <a class="pd-link" href="${esc(p.url)}" target="_blank" rel="noopener">Vezi produsul în magazin →</a>
      </div>`;
    const viewer = createViewer($("#pd-view"), $("#pd-turn"));
    const th3 = $("#th-3d"), thp = $("#th-photo");
    const tabs = (photo) => { if (thp) { th3.setAttribute("aria-selected", String(!photo)); thp.setAttribute("aria-selected", String(photo)); } };
    const show3d = (m) => { viewer.set(m); tabs(false); };
    if (thp) {
      thp.onclick = () => { viewer.photo(p.photo.src); tabs(true); };
      th3.onclick = () => show3d(p.models[st.model]);
    }
    const draw = () => {
      if ($("#pd-colors")) radios($("#pd-colors"), p.colors, st.color, (k) => {
        st.color = k; st.size = null;
        const mi = p.models.findIndex((m) => m.color === k);
        if (mi >= 0 && mi !== st.model) { st.model = mi; show3d(p.models[mi]); }
        draw();
      });
      if ($("#pd-pieces")) radios($("#pd-pieces"), p.models.map((m, i) => ({ key: String(i), label: m.label })), String(st.model), (k) => {
        st.model = +k; show3d(p.models[st.model]); draw();
      });
      radios($("#pd-sizes"), p.sizes.map((s) => ({ key: s, label: s, off: variantFor(p, s, st.color)?.available === false })), st.size, (k) => { st.size = k; draw(); });
      const b = buyInfo(p, st.size, st.color), a = $("#pd-buy");
      a.textContent = b.label; a.href = b.href; a.setAttribute("aria-disabled", String(b.disabled));
    };
    viewer.set(p.models[0]);
    draw();
  }

  function createViewer(box, turnBar) {
    let imgs = [], angle = 0, tween = null, drag = null, raf = 0;
    const draw = () => {
      const a = ((angle % 360) + 360) % 360, b = Math.floor(a / 90) % 4, c = (b + 1) % 4, d = (a - 90 * b) / 90;
      imgs.forEach((img, g) => {
        img.style.opacity = g === b ? Math.min(1, (1 - d) * 2) : g === c ? Math.min(1, 2 * d) : 0;
        img.style.transform = `rotateY(${(0.45 * wrap360(a - FACE[g])).toFixed(2)}deg)${g === 3 ? " scaleX(-1)" : ""}`;
      });
      const face = Math.round(a / 90) % 4;
      turnBar.querySelectorAll("button").forEach((btn, i) => btn.setAttribute("aria-pressed", String((face === 3 ? 1 : face) === i)));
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
    return {
      photo(src) {
        imgs = []; turnBar.innerHTML = "";
        box.innerHTML = `<img src="${esc(src)}" alt="" draggable="false">`;
      },
      set(m) {
        const front = m.front || m.side, side = m.side || front, back = m.back || front;
        box.innerHTML = [front, side, back, side].map((s) => `<img src="${esc(s)}" alt="" draggable="false">`).join("");
        imgs = [...box.children];
        turnBar.innerHTML = ["Față", "Profil", "Spate"].map((t) => `<button type="button" aria-pressed="false">${t}</button>`).join("");
        [...turnBar.children].forEach((btn, i) => (btn.onclick = () => go(FACE[i])));
        draw();
      },
    };
  }

  /* ================= Section 2: "Pe model" – same carousel as the original "Ținute" ================= */
  function initLooks() {
    const looks = products.filter((p) => p.photo);
    const n = looks.length;
    $("#lk-note").textContent = `${n} din ${products.length} piese au poză pe model. Atinge un model ca să-l vezi în față, împreună cu piesa lui.`;
    if (!n) { $("#pe-model").hidden = true; return; }

    const fan = $("#lk-fan"), wheel = $("#lk-wheel"), count = $("#lk-count");
    const sel = Object.fromEntries(looks.map((p) => [p.handle, { color: p.models[0].color || p.colors[0]?.key, size: null }]));
    fan.innerHTML = looks.map((p, i) =>
      `<button type="button" class="lk-model" style="--ar:${p.photo.w} / ${p.photo.h}" data-i="${i}" aria-label="Vezi modelul: ${esc(p.title)}">` +
      `<img src="${esc(p.photo.src)}" alt="${esc(p.title)}" draggable="false" decoding="async"></button>`).join("");
    const buttons = [...fan.children];

    // the index lists every product and says whether it has a model photo
    $("#lk-index").innerHTML = products.map((p) => {
      const i = looks.indexOf(p);
      return `<button type="button" class="${i >= 0 ? "on" : ""}" ${i >= 0 ? `data-i="${i}"` : "disabled"} aria-label="${esc(p.title)}: ${i >= 0 ? "are" : "nu are"} poză pe model">${esc(p.code)}</button>`;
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
        <div class="lk-title"><p class="lk-eyebrow">În această ținută</p><h3>${esc(p.title)}</h3></div>
        <ul class="lk-items">${pieces.map((m, k) =>
          `<li class="lk-picked" style="--k:${k};grid-column:${cols[k]}"><button type="button" class="lk-art" aria-label="Vezi în 3D: ${esc(p.title)}">` +
          `<img class="dl-art" src="${esc(m.front || m.side)}" alt="" draggable="false" decoding="async"></button></li>`).join("")}</ul>
        <div class="lk-buy">
          ${p.colors.length > 1 ? `<div class="lk-group"><span>Culoare</span><div class="lk-sizes" data-role="color" role="radiogroup"></div></div>` : ""}
          <div class="lk-group"><span>Mărime</span><div class="lk-sizes lk-sizes-big" data-role="size" role="radiogroup"></div></div>
          <a class="lk-all" target="_blank" rel="noopener"><span></span><b></b></a>
          <button type="button" class="lk-see">Vezi în 3D →</button>
        </div>`;
      wheel.replaceChildren(sheet);
      const refresh = () => {
        const cb = $('[data-role="color"]', sheet);
        if (cb) radios(cb, p.colors, s.color, (k) => {
          s.color = k; s.size = null;
          const m = p.models.find((x) => x.color === k);
          if (m) { const img = $(".lk-art img", sheet); img.src = m.front || m.side; }
          refresh();
        });
        radios($('[data-role="size"]', sheet), p.sizes.map((z) => ({ key: z, label: z, off: variantFor(p, z, s.color)?.available === false })), s.size, (k) => { s.size = k; refresh(); });
        const b = buyInfo(p, s.size, s.color), a = $(".lk-all", sheet);
        $("span", a).textContent = b.label; $("b", a).textContent = s.size || "";
        a.href = b.href; a.setAttribute("aria-disabled", String(b.disabled));
      };
      refresh();
      $(".lk-art", sheet).onclick = () => goToProduct(p.handle);
      $(".lk-see", sheet).onclick = () => goToProduct(p.handle);
    };

    const show = (i, dir = 1) => { cur = ((i % n) + n) % n; setPositions(); renderSheet(dir); };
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

  /* ================= Section 3: videos autoplay (muted, only while visible); tap opens the product ================= */
  function initVideos() {
    const list = products.filter((p) => p.video);
    const row = $("#videos");
    if (!list.length) { $("#video").hidden = true; return; }
    row.innerHTML = list.map((p) =>
      `<button type="button" class="sh-worn-card is-video" data-handle="${esc(p.handle)}" aria-label="Vezi produsul: ${esc(p.title)}">` +
      `<video src="${esc(p.video)}" poster="${esc(p.poster)}" muted loop playsinline preload="metadata" aria-hidden="true"></video>` +
      `<span class="sh-worn-text"><b>${esc(p.title)}</b><span>Vezi produsul →</span></span></button>`).join("");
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
