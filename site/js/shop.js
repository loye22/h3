/* Variants, live stock (Shopify /products/{handle}.js) and the cart. */
import { fold } from "./util.js";

export const SHOP = "https://www.h3collection.ro";
const norm = (s) => fold(s).replace(/[^a-z0-9]+/g, "");
const COLOR_ALIAS = { bej: "beige" }; // Shopify says BEJ, the product sheet says beige
const aliases = (c) => [c, COLOR_ALIAS[c], ...Object.keys(COLOR_ALIAS).filter((k) => COLOR_ALIAS[k] === c)].filter(Boolean);

/* ---------- prices (live from the shop; Shopify's .js sends cents, products.json sends "249.00") ---------- */
const cents = (x) => { const n = typeof x === "number" ? x / 100 : parseFloat(x); return Number.isFinite(n) && n > 0 ? n : null; };
const RON = new Intl.NumberFormat("ro-RO", { style: "currency", currency: "RON", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const money = (n) => (n == null ? "" : RON.format(n).replace(/\u00a0/g, " "));

export const variantFor = (p, size, color) => p.variants.find((v) => v.size === size && v.color === color);

/* ---------- live data ---------- */
const live = new Map();

async function fetchProduct(handle) {
  // 1) straight from the shop, 2) through server.py's same-origin proxy (no CORS), 3) give up: static data stays
  for (const url of [`${SHOP}/products/${handle}.js`, `/api/product/${handle}`]) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
      if (r.ok) return await r.json();
    } catch { /* blocked, offline or timed out: try the next source */ }
  }
  return null;
}

/** id -> Variant ID, option1/option2 -> Size/Color (order read from the option names), available -> stock. */
function mergeLive(p, js) {
  const abs = (u) => (String(u).startsWith("//") ? "https:" + u : u);
  p.shopImages = (js.images || []).map((x) => abs(typeof x === "string" ? x : x.src)).filter(Boolean);   // every picture of the product in the shop
  const vm = (js.media || []).find((m) => m.media_type === "video");                                    // a video uploaded to Shopify, if any
  const vsrc = vm && (vm.sources || []).filter((x) => /mp4/i.test(x.format || x.mime_type || "")).sort((a, b) => (b.height || 0) - (a.height || 0)).find((x) => (x.height || 0) <= 1080) || vm?.sources?.[0];
  p.shopVideo = vsrc ? { src: abs(vsrc.url), poster: vm.preview_image?.src ? abs(vm.preview_image.src) : "" } : null;
  const names = (js.options || []).map((o) => norm(typeof o === "string" ? o : o.name));
  const sizeAt = Math.max(0, names.findIndex((n) => /^(size|marime|marimea)$/.test(n)));
  const opt = (v, i) => norm(v[`option${i + 1}`]);
  const bySku = new Map(js.variants.filter((v) => v.sku).map((v) => [norm(v.sku), v]));
  const byOpts = new Map(js.variants.map((v) => [`${opt(v, sizeAt)}|${opt(v, 1 - sizeAt)}`, v]));
  for (const v of p.variants) {
    const color = norm(v.color), size = norm(v.size);
    const m = bySku.get(norm(v.sku)) || aliases(color).map((c) => byOpts.get(`${size}|${c}`)).find(Boolean);
    if (!m) continue;
    v.id = String(m.id);
    v.available = !!m.available;
    v.price = cents(m.price); v.compare = cents(m.compare_at_price); // RON, from the live shop data
    v.cart = tagged(`${SHOP}/cart/${m.id}:1`);
    v.checkout = tagged(`${SHOP}/cart/${m.id}:1?checkout`);
  }
}

/** Resolves true when live data was merged into p.variants (cached per product). */
export function loadLive(p) {
  if (!live.has(p.handle)) {
    live.set(p.handle, fetchProduct(p.handle).then((js) => { if (js?.variants) mergeLive(p, js); return !!js?.variants; }));
  }
  return live.get(p.handle);
}

/** { price, compare, from } for the current choice: the exact variant, or the cheapest one of that colour ("from"). null while prices are unknown. */
export function priceFor(p, size, color) {
  const v = size && variantFor(p, size, color);
  if (v?.price) return { price: v.price, compare: v.compare > v.price ? v.compare : null, from: false };
  const pool = p.variants.filter((x) => x.price && (!color || x.color === color));
  const list = pool.length ? pool : p.variants.filter((x) => x.price);
  if (!list.length) return null;
  const lo = list.reduce((a, b) => (b.price < a.price ? b : a));
  return { price: lo.price, compare: lo.compare > lo.price ? lo.compare : null, from: new Set(list.map((x) => x.price)).size > 1 };
}

/** What the buy area should show for the current choice. */
export function buyState(p, size, color) {
  const all = p.sizes.map((z) => variantFor(p, z, color));
  if (all.length && all.every((v) => v?.available === false)) return { kind: "out" };
  if (!size) return { kind: "pick" };
  const v = variantFor(p, size, color);
  if (v?.available === false) return { kind: "out", variant: v };
  if (v?.id && v.available === true) return { kind: "ready", variant: v };
  return { kind: "store", variant: v }; // stock not known yet: send the shopper to the product page
}

/* ---------- order tag: every link to Shopify says the order came from this site ----------
   In Shopify: the order shows "Site: new.h3collection.ro" under additional details, and (when the visitor has no other campaign tag)
   Analytics > Marketing shows the source "h3-new". */
const SITE_TAG = "new.h3collection.ro";
function tagged(url) {
  const add = [`attributes[Site]=${SITE_TAG}`];
  if (!/[?&]utm_source=/.test(location.search)) add.push("utm_source=h3-new", "utm_medium=site");   // keep a Facebook ad / e-mail tag if the visitor came with one
  return url + (url.includes("?") ? "&" : "?") + add.join("&");
}

/* ---------- cart (kept in the browser; checkout happens on Shopify via a cart permalink) ---------- */
const KEY = "h3-cart-v1";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
let lines = read();
const listeners = new Set();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* private mode */ } listeners.forEach((f) => f()); };

export const cart = {
  get lines() { return lines; },
  get total() { return lines.every((l) => l.price) ? lines.reduce((n, l) => n + l.price * l.qty, 0) : null; },
  get count() { return lines.reduce((n, l) => n + l.qty, 0); },
  subscribe: (f) => (listeners.add(f), () => listeners.delete(f)),
  add(p, v, img) {
    const line = lines.find((l) => l.id === v.id);
    if (line) line.qty = Math.min(9, line.qty + 1);
    else lines.push({ id: v.id, handle: p.handle, title: p.title, size: v.size, color: v.color, qty: 1, img, price: v.price || null });
    save();
  },
  setQty(id, qty) { const l = lines.find((x) => x.id === id); if (l) { l.qty = Math.max(1, Math.min(9, qty)); save(); } },
  remove(id) {
    const at = lines.findIndex((l) => l.id === id);
    if (at < 0) return () => {};
    const [line] = lines.splice(at, 1);
    save();
    return () => { lines.splice(Math.min(at, lines.length), 0, line); save(); }; // undo
  },
  /** one permalink for the whole cart: /cart/ID:QTY,ID:QTY[?checkout] */
  link(checkout = false) { return tagged(`${SHOP}/cart/${lines.map((l) => `${l.id}:${l.qty}`).join(",")}${checkout ? "?checkout" : ""}`); },
};
