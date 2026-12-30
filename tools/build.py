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
# Home page settings (they used to be typed into the JavaScript; the page now reads them from products.json)
RAIL_COLORS = {"H55": ["carouri-maro", "carouri-negre"]}   # colours that hang separately on the top rail
LOOK_FIRST = {"H55": 1}                                                               # order in "Pe model" (1 = first)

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
        m["apexSide"] = apex_of(m.get("side") or m.get("front"))  # the rail hangs the side view
    return apex_of(models[0].get("side") or models[0].get("front"))


# file-name words -> colour key in the CSV (first one that exists for the product wins)
COLOR_WORDS = {
    "bej": ["beige"], "black": ["black", "negru"], "gri": ["gray", "gri"],
    "blumarian": ["navy", "bleumarin"], "blumarain": ["navy", "bleumarin"], "bluemarin": ["bleumarin", "navy"],
    "carourinigri": ["carourinegre"],
}
VIEW_WORDS = {"f": "front", "front": "front", "s": "side", "side": "side", "b": "back", "back": "back"}
SMALL_WEBP = 300 * 1024  # a .webp up to this size is already optimised and is copied as it is


def resolve_color(token, colors):
    """File-name word (e.g. 'GRIDESCHIS', 'bej', 'CAROURI NEGRE') -> the product's colour key (e.g. 'gri-deschis'), or None."""
    by_norm = {norm(c): c for c in colors}
    n = norm(token)
    for cand in [n] + COLOR_WORDS.get(n, []):
        if cand in by_norm:
            return by_norm[cand]
    return None


def classify(path, code):
    """What is this file?  ('view', key, view) | ('photo', key) | None.   key '_' = not colour specific.
    3D views : <key>_f|s|b.png, <key>_front|side|back.png|webp, <code>_<key>_f.webp, model_<key>_b.webp, gri_black.png (typo for back)
    Photos   : model.png|webp, model_<colour>.png|webp"""
    if path.suffix.lower() not in (".png", ".webp"):
        return None
    stem = path.stem.lower().strip()
    model = stem.startswith("model_")
    rest = stem[6:] if model else stem
    if rest.startswith(code.lower() + "_") and "_" in rest[len(code) + 1:]:
        rest = rest[len(code) + 1:]
    m = re.fullmatch(r"(.+)_(f|s|b|front|side|back|black)", rest)
    if m and not (model and m[2] == "black"):
        view = VIEW_WORDS.get(m[2], "back")  # 'black' = typo for 'back' (gri_black.png)
        key = "_" if norm(m[1]) == code.lower() else m[1].strip()
        return ("view", key, view)
    if stem in ("model", "modoel"):
        return ("photo", "_")
    if model:
        return ("photo", rest.strip())
    return None


def make_photo(src, dst):
    """Model photo -> site/media. Small .webp copied as it is; the rest cropped to the person and resized."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.suffix.lower() == ".webp" and src.stat().st_size <= SMALL_WEBP:
        shutil.copy(src, dst)
        with Image.open(dst) as im:
            return {"src": dst.relative_to(SITE).as_posix(), "w": im.width, "h": im.height}
    with Image.open(src) as im:
        im = im.convert("RGBA")
        box = im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
        im = im.crop(box) if box else im
        im.thumbnail((900, 1300))
        im.save(dst, "WEBP", quality=85, method=6)
        return {"src": dst.relative_to(SITE).as_posix(), "w": im.width, "h": im.height}


def scan_media(folder, code, colors, old=None):
    """Return (models, photo, photos, video, poster) as site-relative paths.
    `colors` = the product's colour keys from the CSV, in order. A set of 3D views and a model photo can exist per colour.
    Anything missing from the folder (e.g. no v.mp4 in an update) is kept from `old`, the product's previous entry."""
    old = old or {}
    files = {p.name.lower(): p for p in folder.iterdir() if p.is_file()}
    out = SITE / "media" / code
    sets, photos_src = {}, {}
    for p in sorted(folder.iterdir()):
        if not p.is_file():
            continue
        c = classify(p, code)
        if not c:
            continue
        if c[0] == "view":
            _, key, view = c
            color = resolve_color(key, colors) if key != "_" else None
            k = "_" if key == "_" else (color or norm(key))
            cur = sets.setdefault(k, {"color": color, "views": {}})["views"]
            if view not in cur or (cur[view].suffix.lower() == ".webp" and p.suffix.lower() == ".png"):
                cur[view] = p  # a PNG wins over a .webp of the same view
        else:
            color = resolve_color(c[1], colors) if c[1] != "_" else None
            if c[1] != "_" and not color:
                print(f"  ! {code}: cannot match the colour of '{p.name}' to {colors}")
                continue
            photos_src["_" if c[1] == "_" else color] = p

    def order(item):
        k, v = item
        return (colors.index(v["color"]) if v["color"] in colors else 1000, k)

    kept = set()
    models = []
    for k, v in sorted(sets.items(), key=order):
        color = v["color"]
        entry = {"label": None if k == "_" else (label(color) if color else PIECE_LABEL.get(k, label(k))), "color": color}
        for view, src in sorted(v["views"].items()):
            dst = out / f"{k}_{view}.webp"
            dst.parent.mkdir(parents=True, exist_ok=True)
            if src.suffix.lower() == ".webp" and src.stat().st_size <= SMALL_WEBP:
                if src.resolve() != dst.resolve():
                    shutil.copy(src, dst)
            else:
                webp(src, dst)
            entry[view] = dst.relative_to(SITE).as_posix()
            kept.add(dst.name)
        models.append(entry)

    photos = []
    for k, src in photos_src.items():
        dst = out / ("model.webp" if k == "_" else f"model_{k}.webp")
        info = make_photo(src, dst)
        photos.append({"color": None if k == "_" else k, **info})
        kept.add(dst.name)
    photos.sort(key=lambda x: colors.index(x["color"]) if x["color"] in colors else -1)
    default = next((x for x in photos if x["color"] == (colors[0] if colors else None)), None) or (photos[0] if photos else None)
    photo_info = {k: default[k] for k in ("src", "w", "h")} if default else None
    if photo_info is None:  # legacy: a 'ChatGPT Image ...png' file used as the model photo
        legacy = next((p for n, p in files.items() if n.startswith("chatgpt") and n.endswith(".png")), None)
        if legacy:
            photo_info = make_photo(legacy, out / "model.webp"); kept.add("model.webp")

    video, poster = files.get("v.mp4"), None
    if video:
        out.mkdir(parents=True, exist_ok=True)
        shutil.copy(video, out / "v.mp4")
        poster = out / "poster.jpg"
        if "poster.jpg" in files:
            if files["poster.jpg"].resolve() != poster.resolve():
                shutil.copy(files["poster.jpg"], poster)
        else:
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "1", "-i", str(video),
                            "-frames:v", "1", "-vf", "scale=360:-2", str(poster)], check=True)
        kept |= {"v.mp4", "poster.jpg"}
    elif old.get("video"):
        kept |= {Path(old["video"]).name, Path(old.get("poster") or "poster.jpg").name}

    if models or photo_info:  # remove pictures of the old version that are no longer used
        for f in out.glob("*"):
            if f.is_file() and f.name not in kept and f.suffix.lower() in (".webp", ".jpg", ".png"):
                if not models and f.name.endswith(("_front.webp", "_side.webp", "_back.webp")):
                    continue
                f.unlink()

    rel = lambda p: p.relative_to(SITE).as_posix()
    if not models:
        models = old.get("models") or []
    if not photo_info:
        photo_info, photos = old.get("photo"), old.get("photos")
    if not video:
        return models, photo_info, photos, old.get("video"), old.get("poster")
    return models, photo_info, photos, rel(out / "v.mp4"), rel(poster)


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
                "price": float(link["Price"]) if link.get("Price") else None,              # RON, from enrich_checkout.py
                "compare": float(link["Compare At Price"]) if link.get("Compare At Price") else None,
            })

        # products with no folder in --media keep their current media, so an update only needs the changed folders
        prev = old.get(handle, {})
        models, photo, photos, video, poster = prev.get("models", []), prev.get("photo"), prev.get("photos"), prev.get("video"), prev.get("poster")
        folder = folders.get(code.lower())
        if folder:
            models, photo, photos, video, poster = scan_media(folder, code, colors, prev)

        products.append({
            "handle": handle, "title": title, "code": code,
            "categories": categories_for(handle, title, overrides),
            "url": f"https://www.h3collection.ro/products/{handle}",
            "sizes": sizes, "colors": [{"key": c, "label": label(c), "image": cimg.get(c)} for c in colors],
            "variants": variants, "models": models, "photo": photo, "video": video,
            **({"photos": photos} if photos and any(x.get("color") for x in photos) else {}),  # one model photo per colour
            "poster": poster, "apex": hook_apex(models),
            "railColors": RAIL_COLORS.get(code, []) if len([c for c in RAIL_COLORS.get(code, []) if c in colors]) >= 2 else [],
            "lookOrder": LOOK_FIRST.get(code), "image": next((r["Image Src"] for r in rs if r["Image Src"]), None),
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
