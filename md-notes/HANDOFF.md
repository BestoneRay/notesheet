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
- `js/canvas/canvas.js` — 心智圖（自由拖拉節點、連線、節點形狀/縮放、節點內 Markdown）。**已解耦成獨立 `.canvas` 文件**，在左側清單獨立顯示、可開啟 AI 產生的 canvas。
- `js/core/storage/images.js` — 貼圖存成 `images/` 獨立檔（非 base64）。

### 已無人使用但保留的檔案（別刪，當備份）
- `js/editor/live-editor.js`、`js/render/block-render.js`、`js/editor/blocks.js` — 舊的自製編輯核心，已被 Milkdown 取代但留檔。
- `js/editor/heading-fold.js`、`js/editor/table-tools.js` — 標題收合／自訂表格工具列，因造成閃爍已從 `main.js` 移除 import 停用，依禁刪原則留檔（詳見第七節）。

### vendor（全部離線）
turndown, turndown-plugin-gfm, markdown-it, dompurify, katex, highlight, mermaid, **milkdown**, **marked**（canvas 節點內 Markdown 渲染）, **html-to-image**（截圖成 PNG）。約 5.7MB。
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

> 最後更新：2026-07-19（本段涵蓋最近多批對話的成果；舊的 16 點清單多已完成，改列現況）

### 已完成並交付（多數待/已在使用者瀏覽器驗證）

**編輯器與工具列**
- 智慧貼上救回公式/表格（專案核心）、YAML 標籤編輯、貼圖存 `images/`、矩陣等複雜 LaTeX、mermaid/SVG 用 ` ```code ` + renderPreview 渲染、切換整篇原始碼（Ctrl+E）、每 10 分自動存檔、記住上次開啟文件、分界線可拖拉。
- 工具列 8 顆按鈕改成**內嵌 SVG 圖示**（`toolbar.js` 的 `ICONS{}`，用 currentColor 跟主題，hover 顯示名稱/快捷鍵 tooltip）。

**截圖成圖片**（`note:screenshot`，用 `vendor/html-to-image.js`）
- 只截**內容本體**（內層 `.ProseMirror`、去外框）、且截**整篇**（暫時解除高度/捲動限制，toPng 用 scrollWidth/Height），四周留白一致。

**心智圖畫布（canvas）— 已從筆記解耦成獨立文件**
- `.canvas` 是**獨立文件**，顯示在左側清單（◈ 圖示），點一下即開；也能開啟別處（AI）產生的 Obsidian 格式 `.canvas`（`setData` 相容，已驗證）。
- 新增畫布：工具列「心智圖」/ 左側「＋畫布」/ 資料夾「⋯→新增畫布」。
- 節點：左上「◇」切換形狀（方/圓角/橢圓/菱形）、右下角拖曳縮放、節點內文字支援 **Markdown**（`vendor/marked.umd.js`，非編輯時渲染、點進去顯示原始碼）。
- 開檔依副檔名路由（`openDocument`）：`.md`→編輯器、`.canvas`→畫布；存檔各自路由；切換前先 `flushCanvasSave` 防快速切換覆蓋錯檔。

**側邊欄**
- 資料夾/筆記增刪改、軟刪除到 `.trash`、複選刪除（Ctrl+點選+Delete）。
- **拖曳排序**：同一層內拖曳可自訂順序，存 localStorage（key `md-notes:treeOrder`），**不動 `.md`**。

**備份**：刪除與存檔覆蓋前的舊版都在 vault 的 `.trash`（點開頭隱藏資料夾；Windows「檢視→隱藏項目」/ Mac ⌘⇧. 顯示）。

### ⚠️ 已知問題 / 待處理（接手重點）

1. **表格已做成 Excel 式（2026-07-20，待瀏覽器驗證）**：使用者取消前批「先不管」，要求做成像 Excel。做法＝在現有 Milkdown/prosemirror-tables 引擎上補 UI（**沒有重建 vendor、沒有再疊會閃爍的浮動工具列**）：
   - `js/editor/table-commands.js`：自己對活的 View 下交易做增/刪列欄、刪表格、清空、欄位對齊、移動游標（Enter/Tab 到底自動加列）。座標計算純函數已 Node 測 18/18。**沒 import 打包檔**（它無 DOM 會崩）。
   - `js/editor/table-ui.js`：**右鍵選單**（增刪列欄/對齊/清空/刪表格）＋**Enter/Tab 鍵盤**＋**Excel/TSV 貼上**（表格外貼→補成矩形的乾淨 Markdown；表格內貼→引擎填格）。★選單「用時才出現、任何互動就消失」，鍵盤只在「表格內文字游標」capture 攔截且 `e.isComposing` 放行（保護中文 IME）——避開前兩次踩雷（追蹤選取的浮動工具列 vs 注入 DOM+observer）。
   - `milkdown-editor.js` 加 `withView/insertMarkdown/runTableCommand`，`tableUI.init({run,query})` 只掛一次。
   - ⚠️ 引擎層「Shift 拖曳/點選框選、調欄寬、Delete 清空選取」本就有（prosemirror-tables 的 tableEditing），我們沒動它，靠瀏覽器確認仍運作。
   - ⚠️ **交易/UI 只能在真實瀏覽器驗**（jsdom 無法完整跑 Milkdown）。若某個增/刪列欄壞了，回報操作 + Console 紅字。仍不要再疊浮動工具列（`table-tools.js` 保留為孤立檔未載入）。
2. **標題收合（Obsidian 式）— 已停用**：上批用「注入折疊三角形 DOM + MutationObserver」做，但 ProseMirror 會刷掉外來 DOM、observer 又補回 →「加了刪、刪了加」無限迴圈 → 編輯器狂閃、連帶讓截圖失敗（抓到變動中畫面）。**已從 main.js 移除 import 停用**。若還要做，**必須改成正規 ProseMirror plugin**（widget decoration 畫折疊鈕 + decoration 隱藏折疊範圍），**絕不可再用注入 DOM 法**，且是獨立較大工作、只能瀏覽器驗。
3. **兩個孤立檔（依「禁刪」原則保留，未載入）**：`js/editor/heading-fold.js`、`js/editor/table-tools.js` — 上批做的兩功能，已從 `main.js` 移除 import（runtime 不執行＝停用），但依使用者禁刪原則**未實體刪除**。要完全刪除需另外走刪除確認流程。

### 其他待辦
- 更完整的新手上手 / 功能目錄（使用者想靠這個自己學，尤其心智圖）。目前「說明」面板（`help.js`）已涵蓋各功能。
- 工具列擴充、Excel/Obsidian 值得移入的功能（使用者要 AI 多想）。
- SVG 手寫渲染若要再加，沿用 ` ```svg ` + renderPreview 的做法，不要對抗 ProseMirror。

---

## 八、工作方式提醒

- 交付物是 `/mnt/user-data/outputs/md-notes.zip`（整個專案打包，排除 `node_modules`）。
- 容器工作目錄慣例 `/home/claude/md-notes`。
- 能在容器（Node/jsdom）驗證的（純函數、打包、MIME type）就先驗；UI 互動只能靠使用者瀏覽器。
- 每次交付附「驗收清單」，讓使用者知道要點哪裡、壞了怎麼回報。
- 專案內有 `docs/` 資料夾（00_OVERVIEW 到 40_DECISIONS、TEST_LOG）記錄歷史，可參考。
