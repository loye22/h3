// "Add to cart": a paper bag slides in, the piece drops into it, and the bag flies up to the cart button.
// Pure presentation: the cart itself is updated by the caller, at once. The cart badge waits for the bag (see `hold`).

const BAG = { src: "assets/bag.webp", ratio: 600 / 919 };
// the open top of the bag as a share of the picture (measured on the artwork): the piece is drawn only above this edge
// line, so once it sinks below it, it is hidden by the front of the bag, i.e. it is "inside".
const ABOVE_FRONT_EDGE = [[-400, -400], [500, -400], [500, 15], [97.3, 15], [81.7, 20.2], [2.2, 14.4], [-400, 14.4]];
const CLIP = `polygon(${ABOVE_FRONT_EDGE.map(([x, y]) => `${x}% ${y}%`).join(",")})`;
const MOUTH = { x: 0.42, y: 0.17 };   // centre of the opening, as a share of the bag's width / height

const reduced = matchMedia("(prefers-reduced-motion: reduce)");

/** The cart badge asks `hold.n` before it repaints, so the number pops when the bag lands, not when the button is pressed. */
export const hold = { n: 0, release: null };

let preloaded;
export function preloadBag() {
  if (!preloaded) { preloaded = new Image(); preloaded.src = BAG.src; }
  return preloaded.decode ? preloaded.decode().catch(() => {}) : Promise.resolve();
}

const go = (node, frames, options) => node.animate(frames, { fill: "both", ...options }).finished;

/**
 * Play the animation for the picture `img` (the piece shown right now). `stage` is the box that holds it.
 * Resolves when the bag has landed in the cart button (or at once when there is nothing to animate).
 */
export function flyToCart(img, stage) {
  const button = document.querySelector(".sh-bag-btn");
  if (!img || !button || reduced.matches || hold.n > 0) return Promise.resolve(false); // already flying: just add silently
  hold.n++;
  return play(img, stage || img.parentElement, button)
    .catch(() => {})
    .finally(() => { hold.n--; if (!hold.n) hold.release?.(); })
    .then(() => true);
}

async function play(img, stage, button) {
  await preloadBag();
  const P = img.getBoundingClientRect(), S = stage.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  if (!P.width || !P.height) return;

  // ---- where the bag stands: in the free space between the piece and the text column when it is wide enough,
  //      otherwise on the lower part of the piece's own picture. Never on top of the sizes / buttons.
  const W = Math.round(Math.min(Math.max(S.width * 0.46, 150), 230, vw * 0.5)), H = Math.round(W / BAG.ratio);
  const text = document.querySelector(".pd-info, .lk-side");
  const gapEnd = text && text.getBoundingClientRect().left > S.right ? text.getBoundingClientRect().left : vw - 16;
  const gap = gapEnd - S.right;
  const left = gap >= W + 36 ? S.right + (gap - W) / 2 : S.left + (S.width - W) * 0.62;
  const top = Math.max(84, Math.min(S.bottom - H - 18, vh - H - 24));

  // ---- build it
  const host = document.querySelector(".h3") || document.body;
  const root = Object.assign(document.createElement("div"), { className: "fly" });
  root.style.cssText = `left:${left}px;top:${top}px;width:${W}px;height:${H}px`;
  root.innerHTML = `<i class="fly-shadow"></i><img class="fly-bag" src="${BAG.src}" alt="" draggable="false"><div class="fly-clip"><img class="fly-item" alt="" draggable="false"></div>`;
  const [shadow, bag, clip] = [".fly-shadow", ".fly-bag", ".fly-clip"].map((s) => root.querySelector(s));
  const item = clip.firstElementChild;
  item.src = img.currentSrc || img.src;
  item.style.cssText = `left:${P.left - left}px;top:${P.top - top}px;width:${P.width}px;height:${P.height}px`;
  if (img.dataset.g === "3") item.style.scale = "-1 1";   // the mirrored side view of the 3D viewer
  host.appendChild(root);
  const original = { visibility: img.style.visibility };
  img.style.visibility = "hidden";                        // the piece leaves its hanger
  const restore = () => { if (img.style.visibility === "hidden") { img.style.visibility = original.visibility; img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520, easing: "ease-out" }); } };

  try {
    // ---- 1. the bag slides in while the piece lifts and floats above its opening
    const s = (W * 1.02) / P.width;                                    // the piece shrinks to fit the bag
    const c0 = { x: P.left - left + P.width / 2, y: P.top - top + P.height / 2 };
    const hover = { x: W * MOUTH.x - c0.x, y: H * MOUTH.y - 16 - (P.height * s) / 2 - c0.y };
    const at = (k, x, y, sc) => `translate(${x * k}px, ${y * k}px) scale(${1 - (1 - sc) * k})`;
    await Promise.all([
      go(root, [{ opacity: 0, transform: "translateY(34px) scale(.86)" }, { opacity: 1, transform: "none" }], { duration: 460, easing: "cubic-bezier(.2,.85,.25,1)" }),
      go(shadow, [{ opacity: 0, transform: "scaleX(.5)" }, { opacity: 1, transform: "none" }], { duration: 460 }),
      go(item, [
        { transform: "translate(0,0) scale(1)", offset: 0 },
        { transform: `${at(.3, hover.x, hover.y, s)} translateY(-34px)`, offset: .32, easing: "ease-out" },
        { transform: at(1, hover.x, hover.y, s), offset: 1 },
      ], { duration: 780, delay: 110, easing: "cubic-bezier(.45,.05,.25,1)" }),
    ]);

    // ---- 2. it drops in: from here on only the part above the bag's front edge is drawn
    clip.style.clipPath = CLIP;
    const down = hover.y + P.height * s + H * 0.12;
    await go(item, [{ transform: at(1, hover.x, hover.y, s) }, { transform: `translate(${hover.x}px, ${down}px) scale(${s * 0.94})` }], { duration: 440, easing: "cubic-bezier(.55,0,.85,.45)" });
    go(bag, [{ transform: "scale(1,1)" }, { transform: "scale(1.045,.94)", offset: .4 }, { transform: "scale(.99,1.02)", offset: .72 }, { transform: "scale(1,1)" }], { duration: 380, easing: "ease-out" });
    await new Promise((r) => setTimeout(r, 170));

    // ---- 3. the bag flies up to the cart button, shrinking, and is gone
    const B = button.getBoundingClientRect();
    const dx = B.left + B.width / 2 - (left + W / 2), dy = B.top + B.height / 2 - (top + H / 2);
    restore();                                                          // the piece is back on its hanger
    go(shadow, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 });
    await go(root, [
      { transform: "translate(0,0) rotate(0deg) scale(1)", opacity: 1, offset: 0 },
      { transform: `translate(${dx * 0.1}px, -64px) rotate(-7deg) scale(.96)`, opacity: 1, offset: .28, easing: "ease-in-out" },
      { transform: `translate(${dx * 0.62}px, ${dy * 0.62 - 38}px) rotate(5deg) scale(.5)`, opacity: 1, offset: .72 },
      { transform: `translate(${dx}px, ${dy}px) rotate(9deg) scale(.1)`, opacity: 0, offset: 1 },
    ], { duration: 860, easing: "cubic-bezier(.5,0,.3,1)" });

    button.classList.remove("is-bump"); void button.offsetWidth; button.classList.add("is-bump");
  } finally {
    restore();
    root.remove();
  }
}
