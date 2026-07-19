# 專案交接文件 — 離線 Markdown 筆記軟體

> 這份文件是為了讓「新的對話框」能立刻接手這個專案。
> 請新對話的 AI 先完整讀這份，再開始工作。
> 使用者叫 Robbit，全程請用**繁體中文**回覆。

---

## 一、這是什麼專案

**一個離線、個人用的 Markdown 筆記軟體**（類 Obsidian），純前端 + 本機檔案儲存。

- **使用者的最終目的**：整理筆記資料，這些資料未來要**餵給 AI 做訓練與推理**。
  → 所以磁碟上的 `.md` 檔必須**乾淨、標準、可攜**（這是很多技術決策的根源）。
- **執行環境**：公司內網，**可能連不到 CDN** → 所有函式庫都必須**離線 vendor**（打包進專案，執行時完全不連外）。
- **儲存方式**：用瀏覽器的 File System Access API 存本機 `.md` 檔（需 localhost 或 https，不能 file://）。

---

## 二、使用者的核心原則（務必遵守）

1. **「改一個 bug 不要冒出十個」** — 這是最高原則。使用者受夠了牽一髮動全身的爛架構。
2. **一次改到好，不要來回改浪費 token** — 動手前先想清楚、先問清楚變數。
3. **程式碼依功能分檔**，不可全部塞在單一檔案。
4. **禁刪原則**：存檔採「每次覆寫先備份到 `.trash/`」，**永不刪除**檔案。
5. **使用者是非同步操作**：他會拿去自己的電腦試，壞了回報「哪個功能 + Console 紅字」，你再針對性修。
6. **UI/瀏覽器問題在容器裡測不到** — 只能靠使用者 F12 回報。這類第一次上瀏覽器幾乎都有雷，逐項清。

---

## 三、目前的技術架構（重要：編輯核心已換成 Milkdown）

### 編輯器核心 = Milkdown Crepe（第三方，非自製）
- **為什麼**：原本是自製的區塊編輯器（`live-editor.js`），但一直出現「點標題後正文不能編輯」這類焦點/狀態 bug，正是使用者最怕的。經搜尋比較後換成 **Milkdown**（建於 ProseMirror，焦點/狀態管理由引擎處理，根治這類 bug）。
- **Milkdown Crepe 內建**（使用者清單上很多功能免費得到）：浮動工具列、斜線選單(`/`)、**表格 Excel 式編輯**、CodeMirror 程式碼區塊、圖片區塊、KaTeX 公式。
- **離線 vendor 做法**：Crepe 有 117 個相依套件（73MB），用 esbuild **打包成單一 2.7MB 的 `.mjs`**（+68KB CSS）放進 `vendor/milkdown/`。
  - 打包腳本：`tools/build-milkdown.mjs`
  - 重建方式（有網路的機器）：`cd tools && npm install @milkdown/crepe @milkdown/kit esbuild && node build-milkdown.mjs`
  - ⚠️ 這是全專案唯一的 build step（打破了原本「零 build step」原則，但只有更新 Milkdown 版本時才需重跑）。

### 保留的自製模組（都與 Milkdown 相容，已驗證）
- `js/clipboard/**` — **智慧貼上救回公式**（這是專案起點的核心價值）。從 AI 介面複製貼上時 Markdown 會流失（表格變空白、公式被拆成一字一行），這套用 text/html + 評分機制救回。`rules/katex.js` 抓 `<annotation encoding="application/x-tex">` 無損還原 LaTeX。
- `js/core/**` — `bus`(事件匯流排)、`state`(Markdown 唯一真相)、`storage/`(reader/writer/vault/images)。`writer.js` 每次覆寫先備份 `.trash/` → 寫入 → 讀回驗證 → 不符還原，**永不 removeEntry**。
- `js/editor/frontmatter.js` — YAML frontmatter 解析/生成。
- `js/editor/milkdown-editor.js` — **新的編輯器核心**，包 Milkdown Crepe，接回 state/存檔。
- `js/ui/**` — sidebar(筆記清單)、outline(大綱)、title-bar(標題框)、props-panel(標籤欄可增刪)、toolbar、tooltip、shortcuts。
- `js/canvas/canvas.js` — 心智圖（自由拖拉節點，存獨立 `.canvas` JSON）。
- `js/core/storage/images.js` — 貼圖存成 `images/` 獨立檔（非 base64）。

### 已無人使用但保留的檔案（別刪，當備份）
- `js/editor/live-editor.js`、`js/render/block-render.js`、`js/editor/blocks.js` — 舊的自製編輯核心，已被 Milkdown 取代但留檔。

### vendor（全部離線）
turndown, turndown-plugin-gfm, markdown-it, dompurify, katex, highlight, mermaid, **milkdown**。約 5.6MB。
- `tools/vendor.py` 可重抓大部分函式庫。
- mermaid 用自足 IIFE 版（`mermaid.min.js`），由 index.html 傳統 `<script>` 先載入掛 globalThis。

---

## 四、磁碟格式決策（因為要餵 AI，都要乾淨標準）

- 一般內容：標準 Markdown
- 公式：`$$...$$`（區塊）、`$...$`（行內）
- mermaid：` ```mermaid ` 程式碼區塊
- 心智圖：獨立 `.canvas` JSON 檔（Obsidian 相容）
- 圖片：存 `images/` 獨立檔，`.md` 裡只放 `![](images/xxx.png)` 連結（**不用 base64**，因為 base64 會塞幾萬字元亂碼污染文本、對 AI 訓練有害）
- **（待做）SVG**：建議用 ` ```svg ` 程式碼區塊（像 mermaid），**不要**裸 `<svg>` 塞進 .md（ProseMirror 會把它清掉）

---

## 五、如何啟動（給使用者的說明）

使用者環境的 **`.bat` 會閃退**（原因不明，可能公司政策/防毒），所以：

- **首選：雙擊 `啟動筆記.py`**（裝了 Python 的 Windows 雙擊 .py 會直接執行）。它會自動切到正確資料夾、用正確的 MIME type 啟動伺服器、開瀏覽器。
- 備選：`start.bat`（若環境允許）、或手動 `python -m http.server 8765`（**但要先 cd 到專案資料夾**）。
- ⚠️ **不要**直接雙擊 `index.html`（file:// 模式模組會被瀏覽器擋掉，整頁空白）。
- ⚠️ 一定要透過 `http://localhost:8765` 開。

### 踩過的大坑（避免重蹈）
1. **伺服器指錯資料夾**：使用者手動打 `python -m http.server` 時 cmd 停在 `C:\Users\user`（不是專案資料夾），導致所有頁面空白。教訓：叫使用者手動打命令要提醒他先 cd，或直接用 `啟動筆記.py`（會自動 os.chdir）。
2. **Python http.server 對 .mjs 的 MIME type**：某些版本會回錯的類型導致模組載入失敗。`啟動筆記.py` 和 `tools/serve.py` 都強制指定正確 MIME type。

---

## 六、已知的技術雷（都已解，記錄避免重犯）

- **import map 管不到檔案內部的相對 import**：KaTeX 的 auto-render.mjs 內部 `import '../katex.mjs'`，所以要保留 `vendor/katex/contrib/` 目錄結構。
- **esbuild IIFE 不能當 ESM import**：mermaid 的自足版最後掛 `globalThis`，用 import 進 module 作用域會崩 → 改用傳統 `<script>` 先載入。
- **markdown-it 會破壞 `$$` 內的 LaTeX**（`&`→`&amp;`、`\\` 被吃）→ 數學要繞過 markdown-it。（這是自製時期的教訓，Milkdown 已內建處理，但值得知道。）
- **DOMPurify 預設不放行 SVG** → 要開 svg profile。
- **ProseMirror/Milkdown 會清掉不認識的 HTML 標籤（含裸 SVG）** → 這是設計，別硬塞，用程式碼區塊 + renderPreview 繞過。
- **Milkdown 這類複雜編輯器在 jsdom（容器測試環境）補不齊 DOM API** → 完整運作只能靠使用者的真實瀏覽器驗證。

---

## 七、進行到哪 + 下一步（接手重點）

### 剛完成、等使用者驗證中
1. **一鍵啟動 `啟動筆記.py`** — 剛做好，等使用者確認雙擊能開。
2. **mermaid 卡在「圖表渲染中…」的修正** — 根因：mermaid.render 需要目標暫掛真實 DOM 量測尺寸，但 Milkdown 的 renderPreview 容器當下沒進 DOM → Promise 永不完成。修法：用已掛 `document.body` 的隱藏 sandbox 容器當 `mermaid.render` 的第三參數。Node 驗證「不卡住」通過，等使用者瀏覽器確認。

### 使用者的 16 點回饋清單（原本分三批）
**注意**：換 Milkdown 後，清單裡有些功能（尤其表格 Excel 式編輯）**Milkdown 可能已內建**，接手時要先確認哪些還需要做、哪些引擎已提供。

- **第一批（真 bug，換 Milkdown 前做的，需在新編輯器重新驗證）**：#3 YAML標籤編輯、#4 貼圖、#8 SVG、#9 矩陣公式、#14 切換原始碼。
- **第二批（中型，待做）**：#1 資料夾增刪、#2 每 10 分自動存檔、#6 記住上次編輯位置、#7+#11 表格 Excel 式編輯（**Milkdown 內建了，待確認**）、#16 分界線可拖拉、#13 按鈕圖示化。
- **第三批（大型，待做）**：#12 全文截圖成圖片、#15 功能目錄（幫新手上手，**使用者想靠這個自己看怎麼用心智圖**）、#10 工具列擴充、Excel/Obsidian 功能移植（使用者要 AI 多想值得移入的功能）。
- **#5 心智圖**：使用者說先不做，等 #15 功能目錄做完他自己看。目前設計：進畫布後雙擊空白生節點、拖節點、拖右側圓點連線、滾輪縮放。
- **SVG 手寫渲染**：使用者原本堅持要（但同意先修 mermaid）。之後做時建議用 ` ```svg ` 程式碼區塊 + renderPreview（沿用 mermaid 的做法），不要對抗 ProseMirror。

---

## 八、工作方式提醒

- 交付物是 `/mnt/user-data/outputs/md-notes.zip`（整個專案打包，排除 `node_modules`）。
- 容器工作目錄慣例 `/home/claude/md-notes`。
- 能在容器（Node/jsdom）驗證的（純函數、打包、MIME type）就先驗；UI 互動只能靠使用者瀏覽器。
- 每次交付附「驗收清單」，讓使用者知道要點哪裡、壞了怎麼回報。
- 專案內有 `docs/` 資料夾（00_OVERVIEW 到 40_DECISIONS、TEST_LOG）記錄歷史，可參考。
