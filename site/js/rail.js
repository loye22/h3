/* The hanging rail: pieces hang in profile, hover turns one to the front, click opens it. */
import { $, esc, wrapN } from "./util.js";
import { t } from "./i18n.js";

export function createRail(stage, { onOpen, sound }) {
  let list = [], items = [], K = 0;
  let pos = 0, drawn = NaN, vel = 0, drag = null, hover = -1, W = 330, VW = 1000, dirty = true, lastSlot = 0;

  const empty = document.createElement("div");
  empty.className = "dl-empty";
  empty.hidden = true;
  stage.append(empty);
  stage.style.setProperty("--w", "clamp(200px, 17vw, 270px)");
  stage.style.setProperty("--dl-reach", "1.55");

  const spacing = () => W * 0.46;
  const measure = () => { W = items[0]?.el.offsetWidth || 330; VW = stage.clientWidth; dirty = true; };
  addEventListener("resize", measure);

  const build = (k) => {
    const p = list[k % list.length], m = p.models[0];
    const front = m.front || m.side, side = m.side || front;
    const el = document.createElement("div");
    el.className = "dl-item";
    el.setAttribute("role", "option");
    el.setAttribute("aria-label", p.title);
    el.style.setProperty("--hook", "0.05");
    el.style.setProperty("--ap", String(p.apex ?? 0.07)); // empty space above this piece's hook: lifts it so the hook meets the pole
    el.innerHTML = `<img class="dl-art dl-hook" src="${esc(side)}" alt="" draggable="false">` +
      `<div class="dl-body"><img class="dl-art dl-card dl-cut dl-side-card" src="${esc(side)}" alt="" draggable="false">` +
      `<img class="dl-art dl-card dl-cut dl-front-card" src="${esc(front)}" alt="${esc(p.title)}" draggable="false" style="opacity:0"></div>` +
      `<span class="dl-pill" aria-hidden="true">${t("Deschide")}</span>`;
    stage.append(el);
    return { el, p, side, front, hook: $(".dl-hook", el), sideCard: $(".dl-side-card", el), frontCard: $(".dl-front-card", el) };
  };

  /** Show these products (repeated to fill the screen). emptyHtml is shown when there are none. */
  function setList(next, emptyHtml = "") {
    items.forEach((it) => it.el.remove());
    list = next; hover = -1; pos = 0; vel = 0; lastSlot = 0;
    empty.hidden = list.length > 0;
    empty.innerHTML = emptyHtml;
    K = list.length ? list.length * Math.ceil(24 / list.length) : 0; // enough hangers for any screen
    items = Array.from({ length: K }, (_, k) => build(k));
    measure();
  }

  const layout = (moving) => {
    const sp = spacing();
    items.forEach((it, k) => {
      let x = wrapN(k - pos, K) * sp;
      if (hover >= 0 && k !== hover) { // neighbours step aside for the open piece
        const dh = wrapN(k - hover, K), a = Math.abs(dh);
        if (a <= 4) x += Math.sign(dh) * W * 0.34 * (1 - (a - 1) / 4);
      }
      it.el.style.visibility = Math.abs(x) > VW / 2 + W / 2 ? "hidden" : "";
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
  const setHover = (k) => { if (k !== hover) { hover = k; applyHover(); if (k >= 0) sound.tick(0.3); } };

  const hoverAt = (clientX) => {
    const r = stage.getBoundingClientRect(), x = clientX - r.left - r.width / 2, sp = spacing();
    if (hover >= 0 && Math.abs(x - wrapN(hover - pos, K) * sp) < W * 0.3) return hover;
    return ((Math.round(x / sp + pos) % K) + K) % K;
  };

  const tick = () => {
    if (K) {
      if (!drag && vel) { pos += vel; vel *= 0.93; if (Math.abs(vel) < 0.0015) vel = 0; }
      const slot = Math.floor(pos); // one soft click every time a hanger passes
      if (slot !== lastSlot) { lastSlot = slot; sound.tick(0.4 + Math.min(0.6, Math.abs(vel) * 4)); }
      if (pos !== drawn || dirty) { layout(pos !== drawn); drawn = pos; dirty = false; }
    }
    requestAnimationFrame(tick);
  };

  stage.addEventListener("pointerdown", (e) => {
    if (!K || e.target.closest(".dl-empty")) return;
    sound.unlock();
    drag = { last: e.clientX, moved: 0 }; vel = 0;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (drag) {
      const dx = e.clientX - drag.last;
      drag.last = e.clientX; drag.moved += Math.abs(dx);
      if (drag.moved > 6) setHover(-1);
      pos -= dx / spacing(); vel = -dx / spacing();
    } else if (K && e.pointerType === "mouse") setHover(hoverAt(e.clientX));
  });
  stage.addEventListener("pointerleave", (e) => { if (!drag && e.pointerType === "mouse") setHover(-1); });
  const release = (e, cancelled) => {
    if (!drag) return;
    const moved = drag.moved; drag = null;
    if (!cancelled && moved < 6) {
      const k = e.pointerType === "mouse" && hover >= 0 ? hover : hoverAt(e.clientX);
      setHover(-1);
      onOpen(items[k].p.handle, items[k].p.railColor);
      return;
    }
    vel = Math.max(-0.5, Math.min(0.5, vel));
  };
  stage.addEventListener("pointerup", (e) => release(e, false));
  stage.addEventListener("pointercancel", (e) => release(e, true));
  stage.addEventListener("keydown", (e) => {
    if (!K) return;
    sound.unlock();
    if (e.key === "ArrowRight") pos += 1;
    if (e.key === "ArrowLeft") pos -= 1;
  });
  // trackpad / shift+wheel scrolls the rail sideways; plain vertical wheel still scrolls the page
  stage.addEventListener("wheel", (e) => {
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!dx || !K) return;
    e.preventDefault();
    sound.unlock();
    pos += dx / (spacing() * 2.2);
  }, { passive: false });

  stage.classList.add("dl-ready");
  requestAnimationFrame(tick);
  return { setList };
}
