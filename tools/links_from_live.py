#!/usr/bin/env python3
"""Copy the Shopify variant ids + stock from your ALREADY PUBLISHED site (no Shopify request, so no 429).

Usage:  python tools/links_from_live.py [https://new.h3collection.ro/data/products.json | path/to/products.json]
Writes data/checkout_links.csv (same format as enrich_checkout.py); then run tools/apply_links.py
(make_upload.py does both for you when Shopify refuses).
"""
import csv, json, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT = "https://new.h3collection.ro/data/products.json"
COLUMNS = ["Handle", "Title", "Size", "Color", "SKU", "Variant ID", "Available", "Cart Link", "Checkout Link"]


def load(src):
    if src.startswith("http"):
        req = urllib.request.Request(src, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    return json.loads(Path(src).read_text(encoding="utf-8"))


def main(src=DEFAULT):
    data = load(src)
    rows = []
    for p in data["products"]:
        for v in p["variants"]:
            if v.get("id"):
                rows.append([p["handle"], p["title"], v["size"], v["color"], v["sku"], v["id"],
                             "true" if v.get("available") else "false", v.get("cart") or "", v.get("checkout") or ""])
    if not rows:
        raise SystemExit(f"No variant ids found in {src} - was the live site published with ids?")
    out = ROOT / "data" / "checkout_links.csv"
    with out.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f); w.writerow(COLUMNS); w.writerows(rows)
    print(f"Copied {len(rows)} variant ids from {src}")


if __name__ == "__main__":
    main(*sys.argv[1:2])
