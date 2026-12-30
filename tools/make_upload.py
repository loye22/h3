#!/usr/bin/env python3
"""Make h3-upload.zip: the finished site, ready to upload to cPanel.

Usage:  python tools/make_upload.py
1. fetches the Shopify variant ids + stock and bakes them into the site (needs internet; skipped if offline)
2. zips everything inside site/ (index.html at the top level, plus .htaccess) -> h3-upload.zip
"""
import subprocess, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
OUT = ROOT / "h3-upload.zip"

FAST = "--fast" in sys.argv   # python tools/make_upload.py --fast  -> only make the zip (no Shopify)
print("1/2  Fetching Shopify variant ids and stock ..." if not FAST else "1/2  Skipped (--fast)")
try:
    if FAST: raise SystemExit
    subprocess.run([sys.executable, str(ROOT / "tools" / "enrich_checkout.py")], check=True, timeout=600)
    subprocess.run([sys.executable, str(ROOT / "tools" / "apply_links.py")], check=True, timeout=60)
except SystemExit:
    pass
except Exception as e:
    print(f"     !! could not reach Shopify ({e}). The zip is still made, but the cart will rely on live data only.")
links = ROOT / "data" / "checkout_links.csv"
if links.exists() and len(links.read_text(encoding="utf-8-sig").splitlines()) < 2:
    links.unlink()  # an empty result (offline) must not be kept
if not links.exists() and not FAST:
    print("     Shopify did not answer. Copying the ids from the site that is already online instead ...")
    try:
        subprocess.run([sys.executable, str(ROOT / "tools" / "links_from_live.py")], check=True, timeout=120)
        subprocess.run([sys.executable, str(ROOT / "tools" / "apply_links.py")], check=True, timeout=60)
    except Exception as e:
        print(f"     !! could not copy them either ({e}).")
        print("        Do not upload this zip over a working site: the cart ids would be lost.")
    print("        Still blocked (429)? Open https://www.h3collection.ro/products.json?limit=250 in your browser,")
    print("        save the page as data/shopify_products.json, then run this command again.")

print("2/2  Zipping the site ...")
files = sorted(p for p in SITE.rglob("*") if p.is_file() and "__pycache__" not in p.parts)
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for p in files:
        z.write(p, p.relative_to(SITE).as_posix())
print(f"Done: {OUT}  ({OUT.stat().st_size / 1e6:.1f} MB, {len(files)} files)")
print("Upload it to the new.h3collection.ro folder in cPanel and Extract it there.")
