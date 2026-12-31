#!/usr/bin/env python3
"""Tiny local web server for the H3 site. Run: python server.py"""
import json, http.server, socketserver, mimetypes, os, re, subprocess, sys, time, threading, urllib.request, webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "dashboard"))
import api as dash
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "site")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")

SHOP = "https://www.h3collection.ro"
_cache = {}


def product_json(handle):
    """Fetch /products/{handle}.js from the shop (cached 60 s) so the browser can read live stock without CORS."""
    hit = _cache.get(handle)
    if hit and time.time() - hit[0] < 60:
        return hit[1]
    req = urllib.request.Request(f"{SHOP}/products/{handle}.js", headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        data = r.read()
    _cache[handle] = (time.time(), data)
    return data


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()
    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_POST(self):  # dashboard actions (this server only listens on your own computer)
        from urllib.parse import urlparse, parse_qs
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        try:
            if u.path == "/dashboard/api/categories":
                d = json.loads(raw); return self._json({"categories": dash.set_categories(d["handle"], d["categories"])})
            if u.path == "/dashboard/api/menu":
                d = json.loads(raw); return self._json(dash.set_menu(d["key"], d.get("handle")))
            if u.path == "/dashboard/api/featured":
                d = json.loads(raw); return self._json({"featured": dash.set_featured(d["handle"], d["featured"])})
            if u.path == "/dashboard/api/add-model":
                d = json.loads(raw); dash.add_model(d["handle"], d.get("color"), d.get("label")); return self._json({"ok": True})
            if u.path == "/dashboard/api/remove-model":
                d = json.loads(raw); dash.remove_model(d["handle"], d["index"]); return self._json({"ok": True})
            if u.path == "/dashboard/api/video":
                return self._json({"src": dash.upload_video(q["handle"], q.get("kind", "video"), raw, q.get("name", ""))})
            if u.path == "/dashboard/api/remove-video":
                d = json.loads(raw); dash.remove_video(d["handle"]); return self._json({"ok": True})
            if u.path == "/dashboard/api/image":
                return self._json({"src": dash.upload(q["handle"], q["model"], q.get("view", ""), raw)})
        except Exception as e:
            return self._json({"error": str(e)}, 400)
        self.send_error(404)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ("/dashboard", "/dashboard/"):
            body = open(os.path.join(HERE, "dashboard", "index.html"), "rb").read()
            self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body))); self.end_headers(); return self.wfile.write(body)
        if path == "/dashboard/api/menu":
            return self._json(dash.get_menu())
        if path == "/dashboard/api/products":
            return self._json(dash.products())
        m = re.fullmatch(r"/api/product/([a-z0-9-]+)", self.path.split("?")[0])
        if not m:
            return super().do_GET()
        try:
            body = product_json(m[1])
        except Exception:
            return self.send_error(502, "shop unreachable")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        pass  # quiet

# On Windows SO_REUSEADDR lets a second server share the port, so an old window can keep serving the old site.
socketserver.TCPServer.allow_reuse_address = os.name != "nt"


def bake_links():
    """Fetch Shopify variant ids once (and daily) so the cart works even where the browser cannot read the shop."""
    root = os.path.dirname(os.path.abspath(__file__))
    csv_path = os.path.join(root, "data", "checkout_links.csv")
    if os.path.exists(csv_path) and time.time() - os.path.getmtime(csv_path) < 12 * 3600:
        return
    def run():
        try:
            subprocess.run([sys.executable, os.path.join(root, "tools", "enrich_checkout.py")], timeout=300, stderr=subprocess.DEVNULL)
            subprocess.run([sys.executable, os.path.join(root, "tools", "apply_links.py")], timeout=60, stdout=subprocess.DEVNULL)
        except Exception:
            pass  # offline: the page still reads the shop live
    threading.Thread(target=run, daemon=True).start()


def open_server():
    for port in range(PORT, PORT + 10):
        try:
            return socketserver.ThreadingTCPServer(("127.0.0.1", port), Handler), port
        except OSError:
            print(f"  port {port} is busy (an older copy may still be running) - trying the next one")
    sys.exit("No free port found. Close the other H3 server windows and try again.")


httpd, port = open_server()
with httpd:
    url = f"http://localhost:{port}/"
    print(f"\n  H3 site running at {url}\n  Dashboard:        {url}dashboard/\n  Press Ctrl+C to stop.\n")
    bake_links()
    threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
