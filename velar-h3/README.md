# H3 Collection – velar-h3

Storefront built on the original H3 design (CSS, logo and fonts are unchanged), driven by your product data.

## Run
- Windows: double-click `start-windows.bat`
- Mac/Linux: `start-mac-linux.command` (or `python3 server.py`)
- Opens at http://localhost:8000 (a server is needed because paths start with `/`).

## Sections
1. **Noua colecție** – hanging rail with only the closet pieces that have 3D files (drag / tap).
   Tap the centred piece (or a video card) to open the 360° viewer (drag, or Față / Lateral / Spate),
   colour, size and **Cumpără acum**.
2. **Pe model** – same carousel as the original "Ținute": tap a model to bring it to the front and see its
   piece, with colour/size and checkout. The chips underneath mark every product as having a model photo (✓) or not (–).
3. **Video** – autoplays (muted) while visible; tap a video to jump to that product.

## Folder layout
```
data/      products.csv (source of truth), checkout_links.csv (generated)
tools/     build.py (CSV + media -> site), enrich_checkout.py (Shopify variant links)
site/      index.html, css/, js/, fonts/, assets/, data/products.json, media/ (generated)
server.py  local server
```

## Update workflow
1. `python tools/enrich_checkout.py` – creates `data/checkout_links.csv`
   (Handle, Title, Size, Color, SKU, Variant ID, Available, Cart Link, Checkout Link).
   Matching is by SKU first, then Size + Color (case-insensitive); failed products are skipped.
2. `python tools/build.py --media path/to/H3_Imgs` (needs `pip install pillow` and ffmpeg) – regenerates
   `site/data/products.json` and the optimised WebP/MP4 in `site/media/`.

Until step 1 is run, "Cumpără acum" opens the product page; afterwards it opens the exact variant checkout.

## Adding media
Put a folder named after the product code (e.g. `H112/`) in the media folder:
`<color>_f|s|b.png` (front/side/back per colour), or `front|side|back.png`, or `top_*`/`botom_*` for sets,
`model.png` (human model photo; a `ChatGPT Image…png` is used if there is no model.png), `v.mp4` (video).
