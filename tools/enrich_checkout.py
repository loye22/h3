#!/usr/bin/env python3
"""Create data/checkout_links.csv (Variant ID, Available, Cart Link, Checkout Link).

Usage:  python tools/enrich_checkout.py
Reads data/products.csv, calls https://www.h3collection.ro/products/{handle}.js per
product and matches variants by SKU first, then by Size + Color (case-insensitive).
Products that fail to load are skipped. Standard library only.
"""
import csv, json, os, re, sys, time, urllib.request
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOP = "https://www.h3collection.ro"
COLUMNS = ["Handle", "Title", "Size", "Color", "SKU", "Variant ID", "Available", "Cart Link", "Checkout Link"]
SIZE_NAMES = {"size", "marime", "marimea"}


def norm(s):
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def fetch(handle):
    req = urllib.request.Request(f"{SHOP}/products/{handle}.js", headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.load(r)
        except Exception as e:
            if attempt:
                print(f"  skipped {handle}: {e}", file=sys.stderr)
            time.sleep(1)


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

    out_path = ROOT / "data" / "checkout_links.csv"
    tmp_path = out_path.with_suffix(".tmp")
    written = missed = 0
    with tmp_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(COLUMNS)
        for n, (handle, rs) in enumerate(grouped.items(), 1):
            print(f"[{n}/{len(grouped)}] {handle}", file=sys.stderr)
            product = fetch(handle)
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
                            f"{SHOP}/cart/{vid}:1", f"{SHOP}/cart/{vid}:1?checkout"])
                written += 1
    if written:
        os.replace(tmp_path, out_path)  # never leave a half-written / empty file behind
    else:
        tmp_path.unlink(missing_ok=True)
    print(f"Wrote {written} rows to {out_path} ({missed} variants unmatched)", file=sys.stderr)


if __name__ == "__main__":
    main()
