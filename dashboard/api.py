"""Local dashboard API for the static H3 site. Edits site/data/products.json and site/media/ directly. Only used by server.py (localhost)."""
import json, os, re, secrets, tempfile
from io import BytesIO
from pathlib import Path
from PIL import Image

SITE = Path(__file__).resolve().parent.parent / "site"
DATA = SITE / "data" / "products.json"
CATS = ["jachete", "camasi", "pantaloni", "compleuri"]
VIEWS = ("front", "side", "back")


def _load():
    return json.loads(DATA.read_text(encoding="utf-8"))


def _save(d):
    fd, tmp = tempfile.mkstemp(dir=DATA.parent, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    os.replace(tmp, DATA)


def _apex(rel):
    if not rel or not (SITE / rel).exists():
        return None
    with Image.open(SITE / rel) as im:
        box = im.convert("RGBA").getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
        return round(box[1] / im.height, 3) if box else None


def _find(d, handle):
    p = next((x for x in d["products"] if x["handle"] == handle), None)
    if not p:
        raise KeyError("Unknown product")
    return p


def _drop(rel):  # delete an old picture, only inside site/media
    if rel and rel.startswith("media/"):
        try:
            (SITE / rel).unlink()
        except OSError:
            pass


def products():
    out = []
    for p in _load()["products"]:
        out.append({"handle": p["handle"], "code": p["code"], "title": p["title"], "categories": p.get("categories", []),
                    "has3d": bool(p["models"]), "featured": bool(p.get("featured")), "colors": [{"key": c["key"], "label": c["label"]} for c in p["colors"]],
                    "models": [{k: m.get(k) for k in ("label", "color", *VIEWS)} for m in p["models"]],
                    "photos": p.get("photos") or [], "video": p.get("video"), "poster": p.get("poster"), "thumb": next((m.get("front") for m in p["models"] if m.get("front")), None) or p.get("image")})
    return out


def set_categories(handle, cats):
    d = _load(); p = _find(d, handle)
    p["categories"] = [c for c in CATS if c in cats]
    _save(d)
    return p["categories"]


def upload_video(handle, kind, raw, filename=""):
    """kind 'video' (mp4/webm, saved as is) or 'poster' (the still picture shown before the video plays, saved as WebP)."""
    d = _load(); p = _find(d, handle)
    folder = SITE / "media" / p["code"]; folder.mkdir(parents=True, exist_ok=True)
    tag = secrets.token_hex(4)
    if kind == "video":
        ext = ".webm" if filename.lower().endswith(".webm") else ".mp4"
        rel = f"media/{p['code']}/video-{tag}{ext}"
        (SITE / rel).write_bytes(raw)
        _drop(p.get("video")); p["video"] = rel
    elif kind == "poster":
        im = Image.open(BytesIO(raw)).convert("RGB")
        rel = f"media/{p['code']}/poster-{tag}.jpg"
        im.save(SITE / rel, "JPEG", quality=85)
        _drop(p.get("poster")); p["poster"] = rel
    else:
        raise ValueError("Bad kind")
    _save(d)
    return rel


def remove_video(handle):
    d = _load(); p = _find(d, handle)
    for k in ("video", "poster"):
        _drop(p.get(k)); p[k] = None
    _save(d)


def upload(handle, model, view, raw):
    """model: index in p.models, or 'photo:<colour>' for a model photo. Converts to WebP, keeps the hook position up to date."""
    if view not in VIEWS and not model.startswith("photo:"):
        raise ValueError("Bad view")
    im = Image.open(BytesIO(raw)); im.load()
    im = im.convert("RGBA")
    d = _load(); p = _find(d, handle)
    folder = SITE / "media" / p["code"]; folder.mkdir(parents=True, exist_ok=True)
    tag = secrets.token_hex(4)
    if model.startswith("photo:"):
        color = model[6:]
        rel = f"media/{p['code']}/model_{re.sub(r'[^a-z0-9-]', '', color) or 'all'}-{tag}.webp"
        im.save(SITE / rel, "WEBP", quality=85, method=5)   # keep the transparent background
        photos = p.setdefault("photos", [])
        old = next((x for x in photos if x.get("color") == color), None)
        entry = {"color": color, "src": rel, "w": im.width, "h": im.height}
        if old:
            _drop(old["src"]); photos[photos.index(old)] = entry
        else:
            photos.append(entry)
        if not p.get("photo") or p["photo"].get("src") == (old or {}).get("src"):
            p["photo"] = {"src": rel, "w": im.width, "h": im.height}
    else:
        m = p["models"][int(model)]
        slot = re.sub(r"[^a-z0-9-]", "", (m.get("color") or m.get("label") or "set").lower())
        rel = f"media/{p['code']}/{slot}_{view}-{tag}.webp"
        im.save(SITE / rel, "WEBP", quality=85, method=5)
        _drop(m.get(view)); m[view] = rel
        m["apex"] = _apex(m.get("front") or m.get("side"))
        m["apexSide"] = _apex(m.get("side") or m.get("front"))
        p["apex"] = _apex(p["models"][0].get("side") or p["models"][0].get("front"))
    _save(d)
    return rel


def add_model(handle, color, label):
    """Adds an empty 3D set to any product (a colour, or a named piece of a set); the pictures are uploaded afterwards."""
    d = _load(); p = _find(d, handle)
    col = next((c for c in p["colors"] if c["key"] == color), None)
    label = (label or (col["label"] if col else "")).strip()
    if not label:
        raise ValueError("Pick a colour or write a name")
    if any((m.get("color") or None) == (col["key"] if col else None) and m.get("label") == label for m in p["models"]):
        raise ValueError("This model already exists")
    p["models"].append({"label": label, "color": col["key"] if col else None, "front": None, "side": None, "back": None, "apex": None, "apexSide": None})
    _save(d)


def remove_model(handle, index):
    d = _load(); p = _find(d, handle)
    m = p["models"].pop(int(index))
    for v in VIEWS:
        _drop(m.get(v))
    p["apex"] = _apex(p["models"][0].get("side") or p["models"][0].get("front")) if p["models"] else None
    _save(d)


def set_featured(handle, on):
    d = _load(); p = _find(d, handle)
    if on and not any(m.get("front") or m.get("side") for m in p["models"]):
        raise ValueError("Featured needs a 3D model first (add its pictures)")
    p["featured"] = bool(on)
    _save(d)
    return p["featured"]


MENU = SITE / "data" / "menu.json"
MENU_KEYS = ("all", *CATS)


def get_menu():
    try:
        return json.loads(MENU.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def set_menu(key, handle):
    """Which product's picture a mobile-menu filter shows. Empty handle = automatic (first piece)."""
    if key not in MENU_KEYS:
        raise ValueError("Unknown filter")
    m = get_menu()
    if handle:
        p = _find(_load(), handle)
        if not p["models"]:
            raise ValueError("That product has no 3D picture")
        m[key] = handle
    else:
        m.pop(key, None)
    MENU.write_text(json.dumps(m, indent=1), encoding="utf-8")
    return m
