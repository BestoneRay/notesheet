#!/usr/bin/env python3
"""
tools/serve.py — 本地靜態伺服器，強制正確的 MIME type。

為什麼不用 python -m http.server：
  某些 Python 版本的 http.server 對 .mjs 副檔名回錯誤的 MIME type
  （text/plain 而非 text/javascript），導致瀏覽器拒絕載入 ES 模組，
  整個 app 一片空白。這支腳本強制指定正確對應，避免這個雷。
"""
import http.server
import socketserver
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765

class Handler(http.server.SimpleHTTPRequestHandler):
    pass

# 強制正確的 MIME type（覆蓋系統預設）
Handler.extensions_map = {
    ".html": "text/html",
    ".htm": "text/html",
    ".js": "text/javascript",
    ".mjs": "text/javascript",   # ← 關鍵：確保 .mjs 一定是 javascript
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".map": "application/json",
    "": "application/octet-stream",
}

socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
    print(f"[OK] Serving on http://localhost:{PORT}")
    print(f"     Press Ctrl+C to stop.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[停止] 伺服器已關閉")
