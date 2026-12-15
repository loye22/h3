#!/usr/bin/env python3
"""Merge data/checkout_links.csv into site/data/products.json (no media or Pillow needed).

Usage:  python tools/apply_links.py
Run after tools/enrich_checkout.py. server.py does both automatically at start-up.
"""
import csv, json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LINKS = ROOT / "data" / "checkout_links.csv"
DATA = ROOT / "site" / "data" / "products.json"


def main():
    if not LINKS.exists() or not DATA.exists():
        return print("nothing to apply")
    with LINKS.open(encoding="utf-8-sig", newline="") as f:
        by_sku = {r["SKU"].strip().lower(): r for r in csv.DictReader(f)}
    data = json.loads(DATA.read_text(encoding="utf-8"))
    linked = 0
    for p in data["products"]:
        for v in p["variants"]:
            r = by_sku.get(v["sku"].strip().lower())
            if r:
                v.update(id=r["Variant ID"], available=r["Available"].lower() == "true",
                         cart=r["Cart Link"], checkout=r["Checkout Link"])
                linked += 1
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{linked} variants linked")


if __name__ == "__main__":
    main()
