#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
vendor.py — 從 npm 官方 registry 取得前端函式庫，放進 ./vendor/

用途
----
這個專案跑在「連不到 CDN 的內網」，所以執行時完全不對外連線。
所有函式庫都在「有網路的機器上」用這支腳本抓下來，隨專案一起打包帶進內網。

用法
----
    python tools/vendor.py              # 用 PINNED 版本（可重現，建議）
    python tools/vendor.py --latest     # 查 registry 最新版並改用它
    python tools/vendor.py --check      # 只驗證現有 vendor/，不下載

輸出
----
    vendor/                 實際被 index.html 載入的檔案
    vendor/MANIFEST.json    版本與來源網址紀錄（給 40_DECISIONS.md 引用）

安全性
------
- 只連 registry.npmjs.org。
- 只解出 SPECS 白名單內的路徑，不整包解壓（避免 tar path traversal）。
- 下載後驗證 ESM 檔沒有殘留外部 bare import；有的話代表該檔不自足，會報 NG。
- 不刪除 vendor/ 以外的任何東西。重跑會覆寫 vendor/ 內的同名檔，其他不動。
"""

from __future__ import annotations

import argparse
import io
import json
import re
import sys
import tarfile
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

REGISTRY = "https://registry.npmjs.org"
ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "vendor"

# ---------------------------------------------------------------------------
# 白名單：要抓哪些套件、從 tarball 的哪個路徑、放到 vendor/ 的哪裡
#
#   exact : [(tarball 內路徑, vendor 內相對路徑), ...]
#   glob  : [(tarball 內 glob, vendor 內目標資料夾), ...]
#   esm   : 需要驗證「無外部 bare import」的 vendor 內相對路徑
# ---------------------------------------------------------------------------
SPECS = [
    {
        "pkg": "turndown",
        "version": "7.2.4",
        "why": "HTML -> Markdown 主引擎",
        "exact": [("package/lib/turndown.browser.es.js", "turndown.js")],
        "esm": ["turndown.js"],
    },
    {
        "pkg": "turndown-plugin-gfm",
        "version": "1.0.2",
        "why": "Turndown 的 GFM 外掛，負責表格 / 刪除線 / 任務清單",
        "exact": [
            ("package/lib/turndown-plugin-gfm.browser.es.js", "turndown-plugin-gfm.js")
        ],
        "esm": ["turndown-plugin-gfm.js"],
    },
    {
        "pkg": "markdown-it",
        "version": "14.3.0",
        "why": "Markdown -> HTML 渲染。只有 UMD 版，用 markdown-it.mjs shim 包成 ESM",
        "exact": [("package/dist/markdown-it.min.js", "markdown-it.min.js")],
        "esm": [],  # UMD，不驗 ESM
    },
    {
        "pkg": "dompurify",
        "version": "3.4.12",
        "why": "淨化貼上的外部 HTML。貼外部內容一定要有，不可省",
        "exact": [("package/dist/purify.es.mjs", "dompurify.js")],
        "esm": ["dompurify.js"],
    },
    {
        "pkg": "katex",
        "version": "0.18.0",
        "why": "公式渲染 + copy-tex（讓自家筆記複製時吐回 LaTeX）",
        "exact": [
            ("package/dist/katex.mjs", "katex/katex.mjs"),
            ("package/dist/katex.min.css", "katex/katex.min.css"),
            # ★ auto-render / copy-tex 內部用相對路徑 import '../katex.mjs'。
            #   npm 原本結構是 dist/contrib/auto-render.mjs -> ../katex.mjs = dist/katex.mjs。
            #   所以這裡必須保留 contrib/ 這層，讓 ../katex.mjs 正確指到 katex/katex.mjs，
            #   否則會變成找 katex.mjs（少一層）而 404。import map 管不到檔案內部的相對 import。
            ("package/dist/contrib/auto-render.mjs", "katex/contrib/auto-render.mjs"),
            ("package/dist/contrib/copy-tex.mjs", "katex/contrib/copy-tex.mjs"),
        ],
        # 字型 60 個檔。漏抓的話公式會整排變成方框，而且很難聯想到原因。
        "glob": [("package/dist/fonts/*", "katex/fonts")],
        "esm": ["katex/katex.mjs"],
    },
    {
        # 注意：不要用 npm 上的 "highlight.js" 套件。它的 es/ 只是給 Node 用的
        # 雙包裝轉接殼（es/common.js 會 import ../lib/common.js，那是 CommonJS），
        # 瀏覽器吃不下。官方另外出的 @highlightjs/cdn-assets 才是真正打包好的
        # 瀏覽器 ESM，單檔自足、常用語言全內建。
        "pkg": "@highlightjs/cdn-assets",
        "version": "11.11.1",
        "why": "程式碼區塊高亮。單檔自足瀏覽器 ESM，內建常用語言",
        "exact": [
            ("package/es/highlight.min.js", "highlight.js"),
            ("package/styles/github.min.css", "highlight-github.min.css"),
            ("package/styles/github-dark.min.css", "highlight-github-dark.min.css"),
        ],
        "esm": ["highlight.js"],
    },
    {
        # ★ mermaid 的 dist 用 388 個動態載入分塊（14MB），離線內網會缺塊。
        #   但它有一個自足的 IIFE 單檔 mermaid.min.js（2.7MB），最後掛到
        #   globalThis["mermaid"]，不靠分塊、不靠外部依賴。用 shim 包成 ESM 即可，
        #   手法與 markdown-it 相同。
        "pkg": "mermaid",
        "version": "11.16.0",
        "why": "文字生圖（流程圖、心智圖、時序圖等）。用自足 IIFE 版避開動態分塊",
        "exact": [("package/dist/mermaid.min.js", "mermaid.min.js")],
        "esm": [],  # IIFE，不驗 ESM
    },
]

# markdown-it 只出 UMD。它的 global 分支寫的是
#   (t = "undefined" != typeof globalThis ? globalThis : t || self).markdownit = e()
# 所以在 module scope 被 import 時仍會掛到 globalThis，這兩行 shim 就能用。
MARKDOWN_IT_SHIM = """// 由 tools/vendor.py 產生 — 請勿手改
// markdown-it 官方只提供 UMD 版。它的 UMD wrapper 在沒有 exports / define 時
// 會退回 globalThis，所以在 module scope import 它之後，globalThis.markdownit 就存在。
import "./markdown-it.min.js";

export default globalThis.markdownit;
"""

# mermaid 的自足版是 esbuild IIFE，最後一行讀 globalThis.__esbuild_esm_mermaid_nm，
# 那依賴「頂層 var 掛到 globalThis」的傳統 script 行為。用 import 進 module 作用域會崩。
# 因此 mermaid.min.js 改由 index.html 的傳統 <script> 先載入（掛好 globalThis.mermaid），
# 這個 shim 只負責把它轉成 ESM default 匯出，不自己 import。
MERMAID_SHIM = """// 由 tools/vendor.py 產生 — 請勿手改
// mermaid.min.js 由 index.html 的傳統 <script> 先載入（那是它 esbuild IIFE 預期的環境，
// 會正確掛上 globalThis.mermaid）。這裡「不」import 它 —— 用 import 會進 module 作用域，
// 導致其頂層 var 不掛 globalThis、最後一行讀 undefined 而崩。此處只做轉出。
if (!globalThis.mermaid) {
  console.error("mermaid 尚未載入。請確認 index.html 有 <script src=\\"./vendor/mermaid.min.js\\"> 且在 module 之前。");
}
export default globalThis.mermaid;
"""

BARE_IMPORT = re.compile(
    r"""^\s*(?:import|export)\b[^'"]*?from\s*['"]([^'"./][^'"]*)['"]""",
    re.MULTILINE,
)


def log(tag: str, msg: str) -> None:
    print(f"[{tag:^6}] {msg}")


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "md-notes-vendor/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def resolve_latest(pkg: str) -> str:
    meta = json.loads(fetch(f"{REGISTRY}/{pkg}/latest"))
    return meta["version"]


def tarball_url(pkg: str, version: str) -> str:
    # scoped 套件 (@scope/name) 的 tarball 路徑只用 name 段
    short = pkg.split("/")[-1]
    return f"{REGISTRY}/{pkg}/-/{short}-{version}.tgz"


def extract(spec: dict, version: str) -> list[tuple[str, str]]:
    """下載並解出白名單檔案。回傳 [(vendor 相對路徑, 來源 tarball 路徑)]"""
    url = tarball_url(spec["pkg"], version)
    log("GET", url)
    raw = fetch(url)

    written: list[tuple[str, str]] = []
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as tf:
        names = tf.getnames()

        for src, dest in spec.get("exact", []):
            if src not in names:
                log("NG", f"{spec['pkg']}: tarball 內找不到 {src}")
                continue
            data = tf.extractfile(src).read()
            out = VENDOR / dest
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(data)
            written.append((dest, src))

        for pattern, dest_dir in spec.get("glob", []):
            import fnmatch

            hits = [n for n in names if fnmatch.fnmatch(n, pattern)]
            if not hits:
                log("NG", f"{spec['pkg']}: glob 沒抓到任何檔案 -> {pattern}")
                continue
            for n in hits:
                m = tf.getmember(n)
                if not m.isfile():
                    continue
                rel = f"{dest_dir}/{Path(n).name}"
                out = VENDOR / rel
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_bytes(tf.extractfile(n).read())
                written.append((rel, n))
            log("OK", f"{spec['pkg']}: glob {pattern} -> {len(hits)} 個檔案")

    return written


def verify_esm(rel: str) -> bool:
    """檢查 ESM 檔沒有殘留外部 bare import（有的話代表它不自足，內網會 404）"""
    f = VENDOR / rel
    if not f.exists():
        log("NG", f"驗證失敗，檔案不存在: {rel}")
        return False
    text = f.read_text(encoding="utf-8", errors="replace")
    bare = sorted(set(BARE_IMPORT.findall(text)))
    if bare:
        log("NG", f"{rel} 仍有外部 import: {bare}")
        return False
    log("OK", f"{rel} 自足，無外部 import")
    return True


def verify_katex_fonts() -> bool:
    """katex.min.css 裡 @font-face 引用的字型檔必須全部存在，否則公式會變方框"""
    css = VENDOR / "katex" / "katex.min.css"
    if not css.exists():
        log("NG", "katex.min.css 不存在")
        return False
    refs = set(re.findall(r"url\(fonts/([^)?#]+)", css.read_text(encoding="utf-8")))
    missing = [r for r in refs if not (VENDOR / "katex" / "fonts" / r).exists()]
    if missing:
        log("NG", f"KaTeX 缺少 {len(missing)} 個字型檔，公式會變方框: {missing[:5]}")
        return False
    log("OK", f"KaTeX 字型齊全（CSS 引用 {len(refs)} 個，全部到位）")
    return True


def run_check() -> int:
    log("CHECK", "只驗證現有 vendor/，不下載")
    ok = True
    for spec in SPECS:
        for rel in spec.get("esm", []):
            ok &= verify_esm(rel)
    ok &= verify_katex_fonts()
    print()
    log("DONE" if ok else "NG", "驗證通過" if ok else "驗證未通過，見上方 NG")
    return 0 if ok else 1


def main() -> int:
    ap = argparse.ArgumentParser(description="從 npm 官方 registry 取得前端函式庫")
    ap.add_argument("--latest", action="store_true", help="改用 registry 上的最新版")
    ap.add_argument("--check", action="store_true", help="只驗證現有 vendor/")
    args = ap.parse_args()

    if args.check:
        return run_check()

    VENDOR.mkdir(parents=True, exist_ok=True)
    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "registry": REGISTRY,
        "note": "本檔由 tools/vendor.py 產生。執行時不連外，index.html 只吃 ./vendor/。",
        "packages": [],
    }

    for spec in SPECS:
        version = resolve_latest(spec["pkg"]) if args.latest else spec["version"]
        if args.latest and version != spec["version"]:
            log("INFO", f"{spec['pkg']}: PINNED {spec['version']} -> 最新 {version}")
        log("PKG", f"{spec['pkg']}@{version} — {spec['why']}")
        written = extract(spec, version)
        manifest["packages"].append(
            {
                "name": spec["pkg"],
                "version": version,
                "why": spec["why"],
                "source": tarball_url(spec["pkg"], version),
                "homepage": f"https://www.npmjs.com/package/{spec['pkg']}",
                "files": [w[0] for w in written],
            }
        )
        print()

    (VENDOR / "markdown-it.mjs").write_text(MARKDOWN_IT_SHIM, encoding="utf-8")
    log("OK", "markdown-it.mjs shim 已產生")
    (VENDOR / "mermaid.mjs").write_text(MERMAID_SHIM, encoding="utf-8")
    log("OK", "mermaid.mjs shim 已產生")
    manifest["packages"].append(
        {
            "name": "(local shim)",
            "version": "-",
            "why": "把 markdown-it / mermaid 的 UMD/IIFE 包成 ESM，讓 import map 統一處理",
            "source": "tools/vendor.py 內的 *_SHIM",
            "files": ["markdown-it.mjs", "mermaid.mjs"],
        }
    )

    (VENDOR / "MANIFEST.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    log("OK", "vendor/MANIFEST.json 已寫出")
    print()
    return run_check()


if __name__ == "__main__":
    sys.exit(main())
