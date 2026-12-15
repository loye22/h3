#!/usr/bin/env python3
"""Add the Shopify picture of every colour to site/data/products.json (no media folder needed).

Usage:  python tools/add_shopify_images.py
Reads  : data/products.csv  (columns 'Image Src' and 'Variant Image')
Writes : site/data/products.json -> colors[].image  (picture picked for that colour)
"""
import csv, json
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JSON = ROOT / "site" / "data" / "products.json"


def colour_images(rows):
    """colour key -> Shopify image (the colour's Variant Image, else the product's first Image Src)."""
    first = next((r["Image Src"].strip() for r in rows if r["Image Src"].strip()), None)
    out = OrderedDict()
    for r in rows:
        c = r["Color"].strip().lower()
        out.setdefault(c, None)
        if not out[c] and r["Variant Image"].strip():
            out[c] = r["Variant Image"].strip()
    return {c: (img or first) for c, img in out.items()}, first


def main():
    with (ROOT / "data" / "products.csv").open(encoding="utf-8-sig", newline="") as f:
        by_handle = OrderedDict()
        for r in csv.DictReader(f):
            by_handle.setdefault(r["Handle"], []).append(r)
    data = json.loads(JSON.read_text(encoding="utf-8"))
    for p in data["products"]:
        imgs, first = colour_images(by_handle.get(p["handle"], []))
        for c in p["colors"]:
            c["image"] = imgs.get(c["key"]) or first
        p["image"] = p.get("image") or first
    JSON.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    rest = [p for p in data["products"] if not p["photo"]]
    print(f"{len(rest)} products without model photo, "
          f"{sum(bool(c.get('image')) for p in data['products'] for c in p['colors'])} colour images set")


if __name__ == "__main__":
    main()
