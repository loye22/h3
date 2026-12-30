#!/usr/bin/env python3
"""Create data/checkout_links.csv (Variant ID, Available, Cart Link, Checkout Link).

Usage:  python tools/enrich_checkout.py
Reads data/products.csv and matches variants by SKU first, then by Size + Color (case-insensitive).
Shopify data comes from (first one that works):
  1. data/shopify_products.json   - if you saved https://www.h3collection.ro/products.json?limit=250 there (no internet needed)
  2. ONE request to /products.json?limit=250 (all products at once, so Shopify's "429 too many requests" limit is not hit)
  3. /products/{handle}.js per missing product, slowly (1.5 s apart) and retrying after a 429
Products that still fail to load are skipped. Standard library only.
"""
import csv, json, os, re, sys, time, urllib.error, urllib.request
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOP = os.environ.get("H3_SHOP", "https://www.h3collection.ro")
COLUMNS = ["Handle", "Title", "Size", "Color", "SKU", "Variant ID", "Available", "Cart Link", "Checkout Link", "Price", "Compare At Price"]
SIZE_NAMES = {"size", "marime", "marimea"}


def norm(s):
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def get_json(url, tries=3):
    """GET + parse JSON. On 429 (too many requests) wait as long as Shopify asks (Retry-After), or 10/20/40 s ..."""
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"})
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            wait = int(e.headers.get("Retry-After") or 0) if e.code == 429 else 0
            wait = min(90, wait or 5 * 2 ** attempt)
            print(f"  HTTP {e.code} for {url.split('/', 3)[-1]} - waiting {wait}s (try {attempt}/{tries})", file=sys.stderr)
        except Exception as e:
            wait = 3 * attempt
            print(f"  {e} - waiting {wait}s (try {attempt}/{tries})", file=sys.stderr)
        if attempt < tries:
            time.sleep(wait)
    return None


def load_catalog():
    """handle -> product for the whole shop, from a saved file or from /products.json (250 per request)."""
    saved = ROOT / "data" / "shopify_products.json"
    if saved.exists():
        age_h = (time.time() - saved.stat().st_mtime) / 3600
        print(f"Using {saved.name} ({age_h:.0f} h old; delete it to fetch fresh data)", file=sys.stderr)
        return {p["handle"]: p for p in json.loads(saved.read_text(encoding="utf-8")).get("products", [])}
    catalog = {}
    for page in range(1, 6):
        data = get_json(f"{SHOP}/products.json?limit=250&page={page}")
        items = (data or {}).get("products", [])
        catalog.update({p["handle"]: p for p in items})
        if len(items) < 250:
            break
        time.sleep(1.5)
    print(f"Catalog: {len(catalog)} products in {page} request(s)", file=sys.stderr)
    return catalog


def fetch(handle):
    time.sleep(1.5)  # one product at a time, gently
    return get_json(f"{SHOP}/products/{handle}.js")


def index_variants(product):
    # option1/option2 order differs between products (Size,Color or Color,Size): read it from the option names.
    names = [norm(o["name"] if isinstance(o, dict) else o) for o in product.get("options", [])]
    size_i = next((i for i, n in enumerate(names) if n in SIZE_NAMES), 0)
    by_sku, by_opts = {}, {}
    for v in product["variants"]:
        opts = [v.get("option1"), v.get("option2")]
        by_sku[norm(v.get("sku"))] = v
        by_opts[(norm(opts[size_i]), norm(opts[1 - size_i]))] = v
    return by_sku, by_opts


def main():
    with (ROOT / "data" / "products.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    grouped = OrderedDict()
    for r in rows:
        grouped.setdefault(r["Handle"], []).append(r)

    catalog = load_catalog()
    out_path = ROOT / "data" / "checkout_links.csv"
    tmp_path = out_path.with_suffix(".tmp")
    written = missed = fails = 0
    with tmp_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(COLUMNS)
        for n, (handle, rs) in enumerate(grouped.items(), 1):
            print(f"[{n}/{len(grouped)}] {handle}", file=sys.stderr)
            product = catalog.get(handle)
            if not product and fails < 2:  # Shopify keeps refusing: stop asking instead of waiting for every product
                product = fetch(handle)
                fails += 0 if product else 1
            if not product:
                continue
            by_sku, by_opts = index_variants(product)
            for r in rs:
                v = by_sku.get(norm(r["SKU"])) or by_opts.get((norm(r["Size"]), norm(r["Color"])))
                if not v:
                    missed += 1
                    continue
                vid = v["id"]
                w.writerow([handle, r["Title"], r["Size"], r["Color"], r["SKU"], vid,
                            str(bool(v.get("available"))).lower(),
                            f"{SHOP}/cart/{vid}:1", f"{SHOP}/cart/{vid}:1?checkout",
                            v.get("price") or "", v.get("compare_at_price") or ""])
                written += 1
    if written:
        os.replace(tmp_path, out_path)  # never leave a half-written / empty file behind
    else:
        tmp_path.unlink(missing_ok=True)
    if fails >= 2:
        print("Shopify is refusing requests (429 = too many requests). Wait 15-30 minutes, or use the browser method in the README.", file=sys.stderr)
    print(f"Wrote {written} rows to {out_path} ({missed} variants unmatched)", file=sys.stderr)


if __name__ == "__main__":
    main()
