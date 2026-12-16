#!/usr/bin/env python3
"""Build site/data/products.json and optimised media.

Usage:  python tools/build.py --media path/to/H3_Imgs

Inputs : data/products.csv           (product list, one row per variant)
         data/checkout_links.csv     (optional, made by tools/enrich_checkout.py)
         --media folder              (PNG/MP4 files, one folder per product code; folders not present keep their current media)
Outputs: site/data/products.json, site/media/<CODE>/*
"""
import argparse, csv, json, re, subprocess, shutil
from collections import OrderedDict
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
SIZES = ["XS", "S", "M", "L", "XL", "2XL"]
VIEW = {"f": "front", "s": "side", "b": "back"}
COLOR_ALIAS = {"bej": "beige"}
PIECE_LABEL = {"top": "Sus", "botom": "Jos", "bottom": "Jos"}
CATEGORY_KEYWORDS = {"jachete": ("jache",), "camasi": ("camas",), "pantaloni": ("pantalon",)}
PHOTO_NAMES = ("model.png", "modoel.png", "model.webp")  # 'modoel' is a typo present in H32; H93 uses a "ChatGPT Image" file


def norm(s):
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


def label(s):
    return (s or "").replace("-", " ").strip().capitalize()


def webp(src, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as im:
        im.save(dst, "WEBP", quality=85, method=6)


def apex_of(src):
    """Empty space above the hanger hook in one picture, as a fraction of its height."""
    if not src or not (SITE / src).exists():
        return None
    with Image.open(SITE / src) as im:
        box = im.convert("RGBA").getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
    return round(box[1] / im.height, 3) if box else None


def hook_apex(models):
    """Where the hanger hook starts, as a fraction of the picture height (empty space above it).
    Product level (side picture) is used by the hanging rail; every model also gets its own `apex`
    (front picture, the one shown under 'Pe model') so each hook can touch the pole / gold line."""
    if not models:
        return None
    for m in models:
        m["apex"] = apex_of(m.get("front") or m.get("side"))
    return apex_of(models[0].get("side") or models[0].get("front"))


def scan_media(folder, code, colors, old=None):
    """Return (models, photo, video, poster) as site-relative paths.
    Anything missing from the folder (e.g. no v.mp4 in an update) is kept from `old`, the product's previous entry."""
    old = old or {}
    files = {p.name.lower(): p for p in folder.iterdir() if p.is_file()}
    out = SITE / "media" / code
    groups, ready = {}, {}
    for name, p in files.items():
        # <key>_f|s|b.png  (key = colour, piece, or the product code itself, e.g. h38_f.png -> one generic set)
        m = re.fullmatch(r"([a-z0-9]+)_([fsb])\.png", name)
        if m:
            key = "_" if m[1] == code.lower() else m[1]
            groups.setdefault(key, {})[VIEW[m[2]]] = p
        # <key>_front|side|back.webp  = already optimised, copied as it is
        m = re.fullmatch(r"([a-z]+)_(front|side|back)\.webp", name)
        if m:
            ready.setdefault(m[1], {})[m[2]] = p
    generic = {v: files[f"{v}.png"] for v in VIEW.values() if f"{v}.png" in files}
    if generic:
        groups["_"] = generic

    models = []
    for key, views in sorted(ready.items()):
        if key in groups:
            continue  # a PNG set for the same key wins
        color = COLOR_ALIAS.get(key, key)
        is_color = norm(color) in colors
        entry = {"label": None if key == "_" else (label(color) if is_color else PIECE_LABEL.get(key, label(key))),
                 "color": norm(color) if is_color else None}
        for view, src in views.items():
            dst = out / f"{key}_{view}.webp"
            dst.parent.mkdir(parents=True, exist_ok=True)
            if src.resolve() != dst.resolve():
                shutil.copy(src, dst)
            entry[view] = dst.relative_to(SITE).as_posix()
        models.append(entry)
    for key, views in sorted(groups.items()):
        color = COLOR_ALIAS.get(key, key)
        is_color = norm(color) in colors
        entry = {"label": None if key == "_" else (label(color) if is_color else PIECE_LABEL.get(key, label(key))),
                 "color": norm(color) if is_color else None}
        for view, src in views.items():
            dst = out / f"{key}_{view}.webp"
            webp(src, dst)
            entry[view] = dst.relative_to(SITE).as_posix()
        models.append(entry)

    photo = next((files[n] for n in PHOTO_NAMES if n in files), None) \
        or next((p for n, p in files.items() if n.startswith("chatgpt") and n.endswith(".png")), None)
    photo_info = None
    if photo and photo.suffix.lower() == ".webp":  # already optimised: copied as it is
        out.mkdir(parents=True, exist_ok=True)
        if photo.resolve() != (out / "model.webp").resolve():
            shutil.copy(photo, out / "model.webp")
        with Image.open(out / "model.webp") as im:
            photo_info = {"src": (out / "model.webp").relative_to(SITE).as_posix(), "w": im.width, "h": im.height}
    elif photo:  # crop to the person (transparent margins removed) so the carousel can size it exactly
        with Image.open(photo) as im:
            im = im.convert("RGBA")
            box = im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
            im = im.crop(box) if box else im
            im.thumbnail((900, 1300))
            (out).mkdir(parents=True, exist_ok=True)
            im.save(out / "model.webp", "WEBP", quality=85, method=6)
            photo_info = {"src": (out / "model.webp").relative_to(SITE).as_posix(), "w": im.width, "h": im.height}
    video, poster = files.get("v.mp4"), None
    if video:
        out.mkdir(parents=True, exist_ok=True)
        shutil.copy(video, out / "v.mp4")
        poster = out / "poster.jpg"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "1", "-i", str(video),
                        "-frames:v", "1", "-vf", "scale=360:-2", str(poster)], check=True)
    rel = lambda p: p.relative_to(SITE).as_posix()
    if not models:
        models = old.get("models") or []
    if not photo_info:
        photo_info = old.get("photo")
    if not video:
        return models, photo_info, old.get("video"), old.get("poster")
    return models, photo_info, rel(out / "v.mp4"), rel(poster)


def load_categories():
    """data/categories.json maps handle -> categories; it overrides the keyword guess (sets contain several pieces)."""
    path = ROOT / "data" / "categories.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def categories_for(handle, title, overrides):
    if handle in overrides:
        return overrides[handle]
    text = f"{handle} {title}".lower()
    return [c for c, keys in CATEGORY_KEYWORDS.items() if any(k in text for k in keys)]


def load_links():
    path = ROOT / "data" / "checkout_links.csv"
    by_sku = {}
    if path.exists():
        with path.open(encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                by_sku[r["SKU"].strip().lower()] = r
    return by_sku


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--media", required=True, type=Path, help="folder with H112/, H38/, ...")
    media_root = ap.parse_args().media

    with (ROOT / "data" / "products.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    links = load_links()
    overrides = load_categories()
    old_path = SITE / "data" / "products.json"
    old = {p["handle"]: p for p in json.loads(old_path.read_text(encoding="utf-8"))["products"]} if old_path.exists() else {}
    folders = {d.name.lower(): d for d in media_root.iterdir() if d.is_dir()}

    grouped = OrderedDict()
    for r in rows:
        grouped.setdefault(r["Handle"], []).append(r)

    products = []
    for handle, rs in grouped.items():
        title = rs[0]["Title"].strip()
        code = (re.search(r"\bH\d+\b", title.upper()) or [handle])[0]
        colors = list(OrderedDict.fromkeys(r["Color"].strip().lower() for r in rs))
        first_img = next((r["Image Src"].strip() for r in rs if r["Image Src"].strip()), None)
        cimg = {}  # colour -> Shopify picture (Variant Image, else the product's first image)
        for r in rs:
            c = r["Color"].strip().lower()
            cimg[c] = cimg.get(c) or r["Variant Image"].strip() or first_img
        sizes = [s for s in SIZES if s.lower() in {r["Size"].strip().lower() for r in rs}]

        variants = []
        for r in rs:
            link = links.get(r["SKU"].strip().lower(), {})
            variants.append({
                "size": r["Size"].strip().upper(), "color": r["Color"].strip().lower(),
                "sku": r["SKU"].strip(), "id": link.get("Variant ID") or None,
                "available": (link.get("Available", "").lower() == "true") if link else None,
                "checkout": link.get("Checkout Link") or None,
                "cart": link.get("Cart Link") or None,
            })

        # products with no folder in --media keep their current media, so an update only needs the changed folders
        prev = old.get(handle, {})
        models, photo, video, poster = prev.get("models", []), prev.get("photo"), prev.get("video"), prev.get("poster")
        folder = folders.get(code.lower())
        if folder:
            models, photo, video, poster = scan_media(folder, code, {norm(c) for c in colors}, prev)

        products.append({
            "handle": handle, "title": title, "code": code,
            "categories": categories_for(handle, title, overrides),
            "url": f"https://www.h3collection.ro/products/{handle}",
            "sizes": sizes, "colors": [{"key": c, "label": label(c), "image": cimg.get(c)} for c in colors],
            "variants": variants, "models": models, "photo": photo, "video": video,
            "poster": poster, "apex": hook_apex(models), "image": next((r["Image Src"] for r in rs if r["Image Src"]), None),
        })

    products.sort(key=lambda p: not p["models"])  # 3D products first, CSV order kept inside groups
    (SITE / "data").mkdir(exist_ok=True)
    (SITE / "data" / "products.json").write_text(
        json.dumps({"products": products}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(products)} products | {sum(bool(p['models']) for p in products)} with 3D | "
          f"{sum(bool(p['photo']) for p in products)} with model photo | "
          f"{sum(bool(p['video']) for p in products)} with video | "
          f"{sum(bool(v['id']) for p in products for v in p['variants'])} variants linked")


if __name__ == "__main__":
    main()
