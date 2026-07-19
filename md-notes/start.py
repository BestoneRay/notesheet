#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
啟動筆記.py — 雙擊即可啟動筆記軟體。

為什麼用 .py 而非 .bat：
  使用者環境的 .bat 會閃退（原因不明，可能公司政策/防毒）。
  裝了 Python 的 Windows 雙擊 .py 會直接執行，繞過 .bat 的問題。

這支腳本會：
  1. 自動切到「腳本自己所在的資料夾」（避免伺服器指錯位置）
  2. 用正確的 MIME type 啟動本地伺服器
  3. 自動開瀏覽器到 localhost:8765
  4. 保持執行（關掉這個視窗 = 停止伺服器）
"""
import os
import sys
import time
import threading
import webbrowser
import http.server
import socketserver

PORT = 8765

# ── 1. 切到腳本自己所在的資料夾（關鍵：避免指錯位置）──
script_dir = os.path.dirname(os.path.abspath(__file__))
os.chdir(script_dir)
print("=" * 50)
print("  筆記軟體 啟動中")
print("=" * 50)
print(f"資料夾: {script_dir}")

# 確認 index.html 在（確認資料夾正確）
if not os.path.exists("index.html"):
    print("\n[錯誤] 這個資料夾裡找不到 index.html！")
    print("      請確認這個 .py 檔和 index.html 在同一個資料夾。")
    input("\n按 Enter 關閉...")
    sys.exit(1)

# ── 2. 強制正確 MIME type（避免 .mjs 載入失敗）──
class Handler(http.server.SimpleHTTPRequestHandler):
    pass

Handler.extensions_map = {
    ".html": "text/html", ".htm": "text/html",
    ".js": "text/javascript", ".mjs": "text/javascript",
    ".css": "text/css", ".json": "application/json",
    ".svg": "image/svg+xml", ".png": "image/png",
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
    ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
    ".map": "application/json", "": "application/octet-stream",
}

# ── 3. 延遲一下再開瀏覽器（等伺服器起來）──
def open_browser():
    time.sleep(1)
    webbrowser.open(f"http://localhost:{PORT}")

threading.Thread(target=open_browser, daemon=True).start()

# ── 4. 啟動伺服器 ──
socketserver.TCPServer.allow_reuse_address = True
try:
    with socketserver.TCPServer(("127.0.0.1", PORT), Handler) as httpd:
        print(f"\n[成功] 伺服器已啟動：http://localhost:{PORT}")
        print("       瀏覽器會自動開啟。")
        print("       要停止：關閉這個視窗，或按 Ctrl+C")
        print("=" * 50)
        httpd.serve_forever()
except OSError as e:
    if "10048" in str(e) or "Address already in use" in str(e):
        print(f"\n[提示] 埠 {PORT} 已被使用 —— 可能筆記軟體已經開著了。")
        print(f"       直接開瀏覽器到 http://localhost:{PORT} 即可。")
        webbrowser.open(f"http://localhost:{PORT}")
    else:
        print(f"\n[錯誤] {e}")
    input("\n按 Enter 關閉...")
except KeyboardInterrupt:
    print("\n[停止] 伺服器已關閉")
