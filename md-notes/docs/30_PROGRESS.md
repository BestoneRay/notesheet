## 30 · 進度

更新日期：2026-07-18

#### 現況

**第一版功能全部寫完（A1 區塊級即時預覽 + 5 大內容類型 + canvas + 快捷鍵 + tooltip）。**
純函數與渲染引擎已在容器內驗證；UI 互動只能到瀏覽器驗（見驗收清單）。

| 區塊 | 狀態 |
|---|---|
| `vendor/`（含 mermaid）| ✅ 驗證，5.6 MB |
| `js/clipboard/**` | ✅ 公式救回，Node 驗 |
| `js/editor/blocks.js` | ✅ 無損往返，Node 驗 11/11 |
| `js/editor/live-editor.js` | 🔸 寫完，瀏覽器待驗 |
| `js/render/**`（+mermaid, block-render）| ✅ 引擎 Node 驗 |
| `js/canvas/canvas.js` | 🔸 寫完，瀏覽器待驗 |
| `js/ui/**`（+tooltip, shortcuts）| 🔸 寫完，瀏覽器待驗 |
| `css/**` | ✅ 寫完（暖灰+靛藍，含深色模式）|

#### 這一版的架構（A1）

Markdown 切成區塊序列，每塊兩態：渲染態（預設）↔ 原始碼態（游標點進去）。
- 守住「Markdown 唯一真相、單向」：`blocks.js` 的 `joinBlocks(parseBlocks(md)) === md` 有測試守著
- 「切換原始碼」按鈕 = 把作用中區塊切成原始碼態（用來改 SVG/mermaid）
- canvas 存成獨立 `.canvas` JSON（Obsidian 相容），與 `.md` 分開 → 資料乾淨可攜、可餵 AI

#### Node 驗證（PASS 7/7 本批 + 累計）

- 區塊無損往返（地基性質）
- clipboard 公式救回（迴歸，沒被弄壞）
- render 管線 + XSS 防護（迴歸）
- mermaid 流程圖 / 心智圖語法解析
- ```mermaid 區塊辨識

#### ★ 瀏覽器驗收清單（你回來後照這個點）

**基本**
1. `start.bat` → `localhost:8765` → F12 Console 應無紅字
2. `tests/run.html` → PASS 7

**編輯體驗（A1 核心）**
3. 選資料夾、開一則 .md，內容應以「渲染態區塊」顯示
4. 點某段文字 → 該塊變原始碼 textarea；打字後點別處 → 立刻重新渲染
5. 打 `# 標題` 離開該塊 → 變大標題樣式（即時轉換）
6. Ctrl+E 或「切換原始碼」按鈕 → 作用中區塊切原始碼/渲染

**5 大內容類型**
7. 打 ` ```mermaid ` + `graph TD\n A-->B` 離開 → 出現流程圖
8. 打 `$$ ... $$` 公式 → 渲染成數學式
9. 貼上/打表格 → 渲染成表格
10. 貼 `<svg>...</svg>` → 顯示圖形；點進去可改原始碼
11. 程式碼區塊 → 有高亮

**canvas 心智圖**
12. Ctrl+M 或「心智圖」按鈕 → 切換到畫布
13. 雙擊空白 → 新增節點；拖動節點；拖節點右側圓點到另一節點 → 連線
14. 存檔後資料夾應出現 `<筆記名>.canvas`

**UI**
15. 滑鼠移到工具列按鈕 → 出現名稱 + 快捷鍵 + 簡介的 tooltip
16. 覆寫存檔後 `.trash/` 出現備份

**任何一項壞掉，把該項編號 + Console 紅字截給我，我針對性修。**

#### 瀏覽器才驗得到（Node 測不到）

live-editor 游標互動、canvas 拖拉、mermaid 完整渲染成 SVG（Node 只驗 parse）、
KaTeX auto-render、FSA/IndexedDB、tooltip hover、import map 解析。


#### 第四批修正（2026-07-18，回應瀏覽器實測）

修 3 個 bug + 加 3 個功能，Node 迴歸 9/9 PASS：

| 項目 | 類型 | 狀態 |
|---|---|---|
| 讀不到舊 Obsidian 檔內容 | bug | ✅ blocks.js 加 YAML frontmatter 處理 |
| 建檔當掉 / 打字卡頓 | bug | ✅ live-editor 改局部重繪（只換動到的區塊） |
| KaTeX 中文標點吵雜警告 | bug | ✅ strict: "ignore" |
| YAML 屬性面板（可折疊，Obsidian 風） | 新功能 | ✅ frontmatter.js + block-render |
| 標題輸入框（Notion 風，對應 YAML title） | 新功能 | ✅ ui/title-bar.js |
| 側邊大綱（按標題層級） | 新功能 | ✅ ui/outline.js |

YAML 磁碟格式標準（tags 給 AI 讀），舊檔往返無損驗證通過。

新增瀏覽器驗收項：
- 開有 YAML 的舊 Obsidian 檔 → 上方出現屬性面板、內容讀得到
- 標題框打字 → 存檔後 YAML 出現/更新 title
- 側邊大綱顯示標題、點擊捲動
- 打字不再卡頓、建檔不再當

#### 第五批：真 bug 修正（2026-07-18，回應 16 點清單第一批）

分三批處理使用者的 16 點清單。第一批＝全部真 bug。Node 迴歸 7/7 + 修正驗證 5/5 PASS：

| # | Bug | 根因 | 修法 | 驗證 |
|---|---|---|---|---|
| 3 | YAML 標籤沒法編輯 | frontmatter 只唯讀顯示 | 新增 ui/props-panel.js，標籤 chip 可增刪；版面改成 標題→標籤欄→正文 | ✅ Node |
| 4 | 無法貼圖 | 沒處理圖片貼上 | core/storage/images.js 存 images/ 獨立檔（非 base64，對 AI 訓練較好）+ 插連結 | 瀏覽器待驗 |
| 8 | SVG 無法轉換 | DOMPurify 預設不放行 svg 標籤 | sanitize 開 svg+mathml profile；html 塊繞過 markdown-it | ✅ Node 5/5 |
| 9 | 矩陣公式轉不過來 | markdown-it 把 $$ 內的 & 轉 &amp;、\\ 當 escape 吃掉 | math 塊直接交 KaTeX，繞過 markdown-it | ✅ Node 5/5 |
| 14 | 切換原始碼時好時壞 | 部分是 SVG 被吃造成假象 | 隨 8 修好，待瀏覽器確認 | 瀏覽器待驗 |

第 5（心智圖）依使用者要求跳過，排第三批（功能目錄那批）一起。

★ 修 Bug 3 時引入並修掉一個風險：live-editor 過濾 frontmatter 後，併回不能弄丟它 →
  改用 allBlocks（含 frontmatter）+ blocks（正文視圖）雙軌，commitToState 併回完整內容。已驗。

貼圖決策（使用者從 AI 訓練角度問，我建議並採用）：獨立圖檔完勝 base64 ——
.md 只放 ![](images/xxx.png)，文字檔乾淨可餵 AI；base64 會塞幾萬字元亂碼污染文本。

新增瀏覽器驗收：
- 貼矩陣公式（\begin{bmatrix}）→ 正確渲染成矩陣（不再還原成原碼）
- 貼/打 SVG → 顯示圖形
- 標籤欄：輸入 Enter 新增、點 × 刪除，存檔後 YAML tags 更新
- 貼圖 → images/ 出現圖檔、筆記出現圖片
- 切換原始碼各類型都能切

#### 待辦（第二、三批）

第二批（中型功能）：1 資料夾增刪、2 每10分自動存檔、6 記住上次位置、7+11 表格 Excel 式編輯、16 分界線可拖拉、13 按鈕圖示化
第三批（大型）：12 全文截圖、15 功能目錄（含心智圖說明）、10 工具列擴充、Excel/Obsidian 功能移植

#### 第13批：表格 Excel 式操作（2026-07-20）

使用者取消前批「表格先不管」，要求做成像 Excel（簡單增刪欄位、Shift 框選、仍可 Markdown 編輯、Excel 貼上）。
做法＝**不重建 vendor、不再疊會閃爍的浮動工具列**，在現有 Milkdown/prosemirror-tables 引擎上補 UI 層。

| 項目 | 內容 | 驗證 |
|---|---|---|
| `js/editor/table-commands.js`（新） | 對活的 View 下交易：增/刪列欄、刪表格、清空、欄位對齊、Enter/Tab 移動＋到底自動加列；貼上純函數（TSV 解析/補齊/產生 Markdown） | ✅ Node 18/18（座標計算＋TSV/補齊/Markdown） |
| `js/editor/table-ui.js`（新） | 右鍵選單＋Enter/Tab 鍵盤＋Excel 貼上攔截；用時才出現、不追蹤選取、不注入 DOM、IME 放行 | 🔸 瀏覽器待驗 |
| `milkdown-editor.js` | 加 withView/insertMarkdown/runTableCommand，掛 tableUI.init；插入表格一般化 | ✅ 語法＋匯出形狀 |
| `css/editor.css` | 右鍵選單樣式（.table-menu*） | ✅ 括號 43/43 |
| `js/ui/help.js` | 表格說明改為 Excel 式操作 | ✅ 語法 |

**設計決策（見 40_DECISIONS #10）**：自己下交易而非用官方指令，因官方指令沒從打包檔匯出、要用得重建 vendor（版本漂移風險、可能打壞已驗證功能）；表格單純（無合併格）自己算座標可控、blast radius 最小。

#### ★ 瀏覽器驗收清單（表格，回來後照這個點）

前置：`啟動筆記.py` → `localhost:8765` → 開一則筆記 → 工具列「表格」插入一個表格。

1. **右鍵選單**：在任一格上按右鍵 → 出現選單。點「在右方插入欄」→ 右邊多一欄；「在下方插入列」→ 下面多一列；「刪除此列/此欄」→ 對應消失；「刪除整個表格」→ 整表不見。**每項做完不應閃爍、其他頁面截圖仍正常**。
2. **欄位對齊**：右鍵 → 「欄位置中/置右」→ 該欄文字對齊改變。用 Ctrl+E 看原始碼，分隔列應變成 `:---:`（置中）或 `---:`（置右）。
3. **Enter/Tab**：游標在某格按 Tab → 跳右一格；Shift+Tab → 跳左；Enter → 跳下一格。游標在**最後一列**按 Enter 或 Tab → **自動新增一列**並跳過去。
4. **中文輸入不受影響**：在格子裡用注音/拼音打中文、按 Enter 選字 → 正常選字，**不會**被吃掉或亂跳格（IME 保護）。
5. **框選＋清空**：在表格內按住滑鼠拖過多格（應反白），按 Delete → 清空那些格；或右鍵「清空選取儲存格」。拖曳欄邊界 → 欄寬改變。
6. **貼 Excel**：在 Excel/Google 試算表選一片複製，回到筆記在**表格外**貼上（Ctrl+V）→ 變成乾淨表格；若各列欄數不同 → **自動補齊**成矩形。存檔看 `.md` 應是標準 GFM 表格。
7. **迴歸**：一般貼上（公式、一般文字）仍正常；貼圖仍存 images/；存檔/備份仍正常。

**任何一項壞掉，把該項編號 + Console 紅字截給我，針對性修。**
