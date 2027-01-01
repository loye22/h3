# H3 Collection – velar-h3

Storefront built on the original H3 design (CSS, logo and fonts are unchanged), driven by your product data.

## Run
- Windows: double-click `start-windows.bat`
- Mac/Linux: `start-mac-linux.command` (or `python3 server.py`)
- Opens at http://localhost:8000 (a server is needed because paths start with `/`). If that port is taken it uses the next one and prints the address.
- **Check you see this version:** the footer ends with `v2026.12.20-1`. If it doesn't, an older server window is still open: close it and start again (then Ctrl+F5).
- On start the server also fetches the Shopify variant ids in the background (needs internet) so the cart works.

## Sections
1. **Noua colecție** – hanging rail with only the closet pieces that have 3D files (drag / tap).
   Tap the centred piece (or a video card) to open the 360° viewer (drag, or Față / Lateral / Spate),
   colour, size and **Cumpără acum**.
2. **Pe model** – same carousel as the original "Ținute": tap a model to bring it to the front and see its
   piece, with colour/size and checkout. The chips underneath mark every product as having a model photo (✓) or not (–).
3. **Video** – autoplays (muted) while visible; tap a video to jump to that product.

## Header, filter, sound, cart
- **Header (as in the original):** Toată colecția / Jachete / Cămăși / Pantaloni on the left (filters the hanger rail), Caută and Coș (with item count) on the right. On phones the menu button opens the same list.
- **Which piece is in which category:** decided from the product name (`jache`, `camas`, `pantalon`). Sets contain several pieces, so
  `data/categories.json` lists them by hand (handle -> categories). Edit it, then run `python tools/build.py --media ...`.
- **Sound:** a soft wooden click each time a hanger passes while you drag, scroll sideways or use the arrow keys. The bars icon next to the filters mutes it (remembered).
- **Cart:** "Adaugă în coș" keeps the items in the browser and the Coș panel builds one Shopify link for all of them
  (`/cart/ID:QTY,ID:QTY` and `...?checkout`). "Cumpără acum" goes straight to checkout for that variant.

## Stock and variants
When a product is opened the site reads `https://www.h3collection.ro/products/{handle}.js` (id = Variant ID, option1/option2 = Size/Color,
available = stock). Match order: SKU, then Size + Color (BEJ = beige). Only `available: true` can be added to the cart; otherwise it shows **Stoc epuizat**.
If the shop blocks the browser request (CORS), `server.py` fetches it for the browser (`/api/product/{handle}`).
On plain static hosting without `server.py`, bake the same data in with `python tools/enrich_checkout.py` + `python tools/build.py`.

## Folder layout
```
data/      products.csv (source), categories.json (sets -> categories), checkout_links.csv (generated)
tools/     build.py (CSV + media -> site), enrich_checkout.py (Shopify variant links)
site/      index.html, css/, fonts/, assets/, media/ (generated), data/products.json (generated)
site/js/   app.js (entry, product view, Pe model, video), rail.js (hanger rail), chrome.js (header, search, cart panel, menu),
           shop.js (variants, live stock, cart), sound.js, util.js
server.py  local server (+ stock proxy)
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

## Put it online (cPanel, subdomain new.h3collection.ro)
1. `python tools/make_upload.py` (needs internet) -> creates `h3-upload.zip` with the finished site.
2. cPanel -> Domains/Subdomains -> create `new` (document root `new.h3collection.ro`).
3. cPanel -> File Manager -> open that folder -> Upload `h3-upload.zip` -> Extract. Delete the zip afterwards.
4. cPanel -> SSL/TLS Status -> Run AutoSSL. Open https://new.h3collection.ro
To update later: change the data/media, run the build, then repeat steps 1 and 3.

**Shopify says 429 (too many requests)?** `enrich_checkout.py` now asks for all products in ONE request and waits/retries when Shopify says slow down.
If it still fails: open https://www.h3collection.ro/products.json?limit=250 in the browser, save it as `data/shopify_products.json`, and run `python tools/make_upload.py` again (no internet needed; delete that file later to get fresh stock).

## Adding images per colour (names the build understands)
Put them in a folder named after the product code (H34, H95, ...). The colour word is matched to the CSV colours (bej = beige, black = negru, ...).
- 3D views: `black_f.png` / `black_s.png` / `black_b.png`, or `bej_front.png` / `_side` / `_back`, or `h34_gri_f.webp`, one set per colour
- Model photo per colour: `model_black.webp`, `model_bej.png`, ... (`model.png` = the same photo for every colour)
- Video: `v.mp4` and optionally `poster.jpg`
Then: `python tools/build.py --media <folder with only the changed product folders>`. Products you do not include keep what they have.
In "Pe model" and on the product page, choosing a colour now switches the 3D piece AND the model photo.

**Keeping the cart ids when Shopify says 429:** `python tools/make_upload.py` now copies the ids from your live site (https://new.h3collection.ro) when Shopify refuses.

## What is in this version (v2026.12.20-1)
* **Add to cart**: a paper bag slides in, the piece drops into it and the bag flies to the cart (`site/js/fly.js`, `site/assets/bag.webp`).
* **Languages**: Romanian, Hungarian, Bulgarian (`site/js/i18n.js`, `site/js/lang/hu.js`, `bg.js`). Chosen by `?lang=hu`, the footer links RO / HU / BG,
  the visitor's time zone (Budapest / Sofia / Bucharest) or browser language, else Romanian. To change a translation, edit the line in `lang/hu.js` or `bg.js`.
* **Home page settings are data**: which colours hang separately on the top rail (`RAIL_COLORS`) and which look is first in "Pe model" (`LOOK_FIRST`)
  are set at the top of `tools/build.py` and end up in `site/data/products.json`. After changing them run `python tools/build.py --media <empty or changed folder>`.
* Everything from before: two-row "Restul colecției", per-colour 3D sets and model photos, hooks on the pole, `make_upload.py` for cPanel,
  429-safe Shopify sync (`tools/enrich_checkout.py`, `tools/links_from_live.py`).
* There is also a Django version of the same site, with a dashboard for adding and editing products and a bulk import: `h3-django.zip`.
  Its front-end files are identical to this one's.

## Update v2026.12.20-1
* **Phones**: the hangers are a little bigger, the piece in the middle turns to the front by itself, and the rail comes to rest with one piece exactly
  in the middle (`site/js/rail.js`; only on touch screens: on a computer the hover behaviour is unchanged).
* **A link for every product** (for ads): opening a product puts it in the address, e.g.
  `https://new.h3collection.ro/?produs=jacheta-h55` or with a colour `...&culoare=carouri-negre`. Opening that link goes straight to the product.
  Tracking parameters (`utm_...`, `fbclid`, `lang`) are kept. The back button closes the product.
  `python tools/product_links.py --base https://new.h3collection.ro --utm "utm_source=facebook&utm_medium=paid_social&utm_campaign=NAME"`
  writes `product-links.csv` with the link of every product and colour.

## Update v2026.12.30-2
* **Phones, more zoom**: the piece in focus is about 28% bigger than before (hanger width `clamp(260px, 82vw, 340px)`, was 250 px on a 390 px screen).
  Its two neighbours hang in profile (90°) close enough to stay fully on screen, so people see there is more on each side (`nearStep()` in `site/js/rail.js`).
  To zoom more or less, change the numbers in `hangerWidth()` at the top of `rail.js`.

## Update v2026.12.30-2: cookie banner (GDPR / ePrivacy / Legea 506/2004)
* Banner on the first visit: **Accept all / Reject all / Settings**, all three identical in size and style. Settings dialog with categories
  (Strict necessary, Statistics, Marketing): off by default, nothing optional loads before a choice. Choice kept 12 months, then asked again.
  Changing or withdrawing is always possible: footer link "Setări cookie-uri". Withdrawing a consent removes the tool's cookies and reloads the page.
* Cookie policy page at `/cookies/` in Romanian, Hungarian and Bulgarian, with the table of what is stored. The banner and the page follow the site language.
* **Before going live, fill in `site/js/consent-config.js`**: company name, CUI, registration number, address and privacy e-mail (until then the policy shows
  yellow "to complete" marks), and check `privacyUrl`.
* Today the site sets **no cookies** and loads nothing from third parties; it only keeps cart, language, sound and the consent choice in the browser's local storage.
  To run Facebook ads, put your Pixel ID in `metaPixelId` (and `ga4Id` for Google Analytics): they then load only after the visitor accepts that category.

## Update v2026.12.30-2: the boss's list

- **Prices** now show on the product page, in "Pe model", in search and in the cart (with subtotal). They come live from Shopify; to bake them into the data run `python tools/enrich_checkout.py` then `python tools/build.py` (Django: "Sync from Shopify" in the dashboard).
- **H38 duplicate**: H38 now hangs once on the top rail (before, white and beige hung as two hangers). To split a product by colour again, set `RAIL_COLORS` in `tools/build.py` (Django: tick "Own hanger" on 2+ colours).
- **Search** rewritten: finds "55" or "H55", ignores accents, forgives one typo (pantlon), understands chemise / jaquette / pantalon, shirt / jacket, ing / kabát / nadrág, and shows the price.
- **Categories**: Django dashboard list has three tick boxes per product (Cămăși / Jachete / Pantaloni) and filters "With 3D", "No category", and one per category. Static site: edit `data/categories.json`.
- **Pictures** (H37 / H93 front showing the back, H34 negru, H112 zip): the front and back files of those pieces are identical, so they need the right picture. Django dashboard > product > "3D pictures": every colour/piece has its own Front / Side / Back boxes.

## Dashboard (local)
Run `python server.py` (or start-windows.bat) and open **http://localhost:8000/dashboard/**.
Tick Cămăși / Jachete / Pantaloni per product, filter "With 3D", and replace Front / Side / Back (and the model photo) for each model separately. Changes are saved straight into `site/data/products.json` and `site/media/`. It only works on your own computer; the `dashboard/` folder is not part of `site/`, so it is never published. After editing, upload `site/` again.

## Update v2027.01.01-1: Compleuri + Featured

- **New category "Compleuri"** (sets): menu, "Noua colecție" index, search (compleu, set, ensemble, szett, комплект...) and the dashboard. Hungarian: Szettek, Bulgarian: Комплекти. Products whose name starts with "Compleu" were put in it; change it per product in the dashboard.
- **Featured (★)**: tick it on a product (it needs a 3D model) and it is always the first piece on the 3D rail, on desktop and mobile. People can still scroll through the others. Several featured products come first, in the normal order. Use the "Featured" filter in the dashboard to see them.

- **Mobile menu pictures** (v2027.01.01-1): in the dashboard, open "Mobile menu pictures" and choose which piece's picture each filter (All, Jachete, Camasi, Pantaloni, Compleuri) shows in the phone menu. "Automatic" = the first piece.

## Update v2027.01.01-1: gallery + discounts

- **Product gallery**: when a product has a photo on a model and/or a video, small pictures appear next to the 360° view (on phones, above it): 360° / Pe model / Video. Tap one to switch; the video plays right there (and stops when you switch or close). The old separate "Video" block below the product is gone.
- **Discount**: when Shopify has a "compare at" price, the product page, "Pe model" and search show the new price, the old price struck through and a red badge like -23%.
- **Dashboard (static)**: each product has a Video box (mp4/webm) with an optional cover picture, and an × to remove it.

## Update v2027.01.01-1: real photos for every product
Every product now shows pictures of the real piece next to the 360° view: the on-model photo from the dashboard if there is one, otherwise the Shopify picture of the chosen colour ("Foto"), then the other Shopify pictures of the product (read live from the shop), then the video. Products without 3D show the photos only. On phones the thumbnails scroll sideways. A video uploaded to Shopify is used when the product has no video of its own.

## Update v2027.01.01-1: phone layout
On phones the 3D view, its controls (round arrows + pill Față / Profil / Spate) and the thumbnails fit on one screen, and the product info comes up as a rounded sheet from the bottom. The arrows turn the piece a quarter turn (also on desktop).

## Update v2027.01.01-1
- A **360° badge** (turning arrow + "360°") sits on the top right of the 3D view, on desktop and phones. It disappears when the photo or video is shown.
- **Pictures and videos are shown whole** (no cropping) on phones and desktop, on the clean page background instead of a grey card.

## Update v2027.01.01-1: order tag
Every link to Shopify checkout/cart now carries `attributes[Site]=new.h3collection.ro` (shows on the order under "Additional details") and, when the visitor has no other campaign tag, `utm_source=h3-new&utm_medium=site` (Shopify Analytics > Marketing). Orders from Facebook ads keep their own tag; only the Site attribute is added.
