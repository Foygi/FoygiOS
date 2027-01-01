#!/usr/bin/env python3
"""Small local static server with SPA fallback for FoygiOS."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote
import json
import os

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", "4173"))

class FoygiHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def translate_path(self, path):
        pathname = unquote(urlsplit(path).path).lstrip("/")
        candidate = (ROOT / pathname).resolve()
        try:
            candidate.relative_to(ROOT)
        except ValueError:
            return str(ROOT / "index.html")
        if candidate.is_dir():
            candidate = candidate / "index.html"
        if not candidate.exists() or not candidate.is_file():
            return str(ROOT / "index.html")
        return str(candidate)

    def do_GET(self):
        if urlsplit(self.path).path == "/api/config":
            body = json.dumps({}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), FoygiHandler)
    print(f"FoygiOS local server: http://127.0.0.1:{PORT}")
    print("Pressione Ctrl+C para encerrar.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\\nServidor encerrado.")
    finally:
        server.server_close()
