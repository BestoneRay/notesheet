## 20 · 技術選型與取得來源

#### 一句話原則

**執行時完全不連外。** 所有函式庫都由 `tools/vendor.py` 從 npm 官方 registry 抓下來放進 `vendor/`，隨專案一起打包帶進內網。`index.html` 裡一個 CDN 網址都沒有。

> 為什麼不留 CDN 路徑當備援？因為開發環境跟部署環境一旦不一致，就會出現「我電腦跑得好好的，裝到公司整片壞掉」——那種 bug 最難查。寧可兩邊都吃 `vendor/`。

---

#### 取得方式

```bash
python tools/vendor.py            # 用 PINNED 版本（可重現，建議）
python tools/vendor.py --latest   # 查 registry 最新版並改用
python tools/vendor.py --check    # 只驗證現有 vendor/，不下載
```

只連 `registry.npmjs.org`，不經過任何 CDN。腳本會：

- 只解出白名單內的路徑（避免 tar path traversal）
- 驗證每個 ESM 檔沒有殘留外部 `import`（有的話內網會 404）
- 驗證 KaTeX 的 60 個字型檔全部到位
- 寫出 `vendor/MANIFEST.json` 記錄版本與來源網址

`vendor/` 已經抓好並附在專案裡，clone 下來就能跑，不需要重抓。

---

#### 清單

| 套件 | 版本 | vendor 內路徑 | 用途 |
|---|---|---|---|
| `turndown` | 7.2.4 | `turndown.js` | HTML → Markdown 主引擎 |
| `turndown-plugin-gfm` | 1.0.2 | `turndown-plugin-gfm.js` | 表格 / 刪除線 / 任務清單 |
| `markdown-it` | 14.3.0 | `markdown-it.min.js` + `markdown-it.mjs` | Markdown → HTML |
| `dompurify` | 3.4.12 | `dompurify.js` | 淨化貼上的外部 HTML |
| `katex` | 0.18.0 | `katex/` | 公式渲染 + 60 個字型檔 |
| `@highlightjs/cdn-assets` | 11.11.1 | `highlight.js` | 程式碼高亮 |

來源網址一律是 `https://registry.npmjs.org/<套件>/-/<套件>-<版本>.tgz`，完整紀錄見 `vendor/MANIFEST.json`。

---

#### 選型過程中實測出來的三個坑

##### 1. 不要用 npm 上的 `highlight.js` 套件

它的 `es/` 只是給 Node 用的雙包裝轉接殼——`es/common.js` 的內容實際上是：

```js
import HighlightJS from '../lib/common.js';   // 這是 CommonJS
export { HighlightJS };
```

瀏覽器吃不下。官方另外發布的 **`@highlightjs/cdn-assets`** 才是真正打包好的瀏覽器 ESM：單檔 128K、零外部 import、常用語言全內建。

##### 2. `markdown-it` 只有 UMD，但可以用兩行包成 ESM

它 dist 裡只有 `markdown-it.js` / `markdown-it.min.js`，都是 UMD。走 ESM 入口（`index.mjs`）的話會拖出 6 個 bare 相依（argparse、entities、linkify-it、mdurl、punycode.js、uc.micro），每個又有自己的相依，不值得。

但它的 UMD global 分支寫的是：

```js
(t = "undefined" != typeof globalThis ? globalThis : t || self).markdownit = e()
```

在 module scope 被 `import` 時，`exports` 和 `define` 都不存在 → 落到 global 分支 → `globalThis` 存在 → 掛上去。所以 `vendor/markdown-it.mjs` 這個 shim 就能用：

```js
import "./markdown-it.min.js";
export default globalThis.markdownit;
```

> **尚未在真實瀏覽器驗證。** 推論依據是實際讀過 min.js 的 UMD wrapper 位元組，邏輯上成立，但沒有實跑。
> 若載入失敗（`globalThis.markdownit` 是 undefined），退路是在 `index.html` 的 module script **之前**加一行
> `<script src="./vendor/markdown-it.min.js"></script>`，然後把 shim 改成只留 `export default globalThis.markdownit;`。
> classic script 一定先於 module script 執行，這條路是保證可行的。

##### 3. KaTeX 的字型漏抓 → 公式整排變方框

`katex.min.css` 用 `@font-face` 引用 **60 個** 字型檔（woff2 / woff / ttf）。只抓 CSS 不抓 `fonts/`，公式會渲染成一整排 □，而且很難聯想到原因。`vendor.py` 的 `verify_katex_fonts()` 會 parse CSS 逐一比對，缺一個就報 NG。

---

#### 刻意不採用的東西

| 沒用 | 原因 |
|---|---|
| webpack / vite / 任何 build step | import map + 原生 ESM 就夠。多一層建置就多一層「本機能跑、部署壞掉」的可能 |
| esm.sh / jsdelivr / unpkg | 內網連不到。而且 npm registry 本來就是這些 CDN 的上游，直接抓更少一層 |
| Vitest / Jest / Mocha | 都需要 Node + build step。`tests/assert.js` 手寫 20 行就夠這個規模 |
| CodeMirror | 第一版用 `<textarea>`。要行號 / 摺疊再說 |
| MathJax | KaTeX 快得多，且輸出結構可預測（原始 LaTeX 一定在 `<annotation>` 裡）。**但貼上來源若是 MathJax 站台仍要處理**，見 `js/clipboard/rules/mathjax.js` |
