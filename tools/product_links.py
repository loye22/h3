#!/usr/bin/env python3
"""List the direct link of every product (and of each colour) for ads and campaigns.

Usage:
  python tools/product_links.py                                  -> product-links.csv with https://new.h3collection.ro links
  python tools/product_links.py --base https://www.h3collection.ro
  python tools/product_links.py --utm "utm_source=facebook&utm_medium=paid_social&utm_campaign=winter"

A link opens the site with that product already open:   <site>/?produs=<handle>[&culoare=<colour>][&utm_...]
"""
import argparse, csv, json
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="https://new.h3collection.ro", help="address of the site, without a trailing slash")
    ap.add_argument("--utm", default="", help='tracking parameters added to every link, e.g. "utm_source=facebook&utm_campaign=winter"')
    ap.add_argument("--out", default=str(ROOT / "product-links.csv"))
    a = ap.parse_args()
    products = json.loads((ROOT / "site" / "data" / "products.json").read_text(encoding="utf-8"))["products"]
    base, utm = a.base.rstrip("/"), a.utm.strip("?&")

    def link(handle, color=None):
        q = f"produs={quote(handle)}" + (f"&culoare={quote(color)}" if color else "") + (f"&{utm}" if utm else "")
        return f"{base}/?{q}"

    rows = []
    for p in products:
        rows.append([p["code"], p["title"], "", link(p["handle"])])
        if len(p["colors"]) > 1:
            rows += [[p["code"], p["title"], c["label"], link(p["handle"], c["key"])] for c in p["colors"]]
    with open(a.out, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Code", "Title", "Colour", "Link"])
        w.writerows(rows)
    print(f"{len(products)} products, {len(rows)} links -> {a.out}")


if __name__ == "__main__":
    main()
