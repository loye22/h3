export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const pad = (n) => String(n).padStart(2, "0");
/** signed distance on a ring of n slots, in (-n/2, n/2] */
export const wrapN = (x, n) => ((x % n) + n + n / 2) % n - n / 2;
export const fold = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Shopify CDN resize: the same picture at the width we need (keeps the ?v= cache key) */
export const cdn = (u, w) => (u ? `${u}${u.includes("?") ? "&" : "?"}width=${w}` : "");
