## 10 · 架構

#### 核心規則：Markdown 是唯一真相，資料流嚴格單向

```
剪貼簿 text/html
       │
       ▼
clipboard/ 轉換層          抽 LaTeX + Turndown
       │
       ▼
Markdown（唯一真相）  ◄──────►  磁碟 .md 檔
   core/state.js                File System Access API
       │
       ▼
render/ 渲染層             markdown-it → DOMPurify → KaTeX
       │
       ▼
檢視畫面（唯讀）
```

**注意沒有任何箭頭從「檢視畫面」指回去。這是刻意的。**

永遠不從渲染後的 DOM 反推回 Markdown。筆記軟體 90% 的鬼 bug 都來自雙向同步：你在預覽改一個字，反推回 Markdown 時格式漂移一點，再渲染又漂移一點，滾雪球。

這條規則直接決定了**不做所見即所得**。

#### 五條防 bug 硬規則

這一段比選哪個套件重要得多。目標是「改一個 bug 不會冒出很多個 bug」。

| # | 規則 | 為什麼 |
|---|---|---|
| 1 | Markdown 是唯一真相，資料流單向 | 見上。這是最大的一條 |
| 2 | 轉換層全部是純函數 | `htmlToMarkdown(html) → string`，不碰 DOM、不讀全域狀態、不寫檔案。可以在 console 直接餵字串測 |
| 3 | 一個規則一個檔案 | `rules/katex.js` 只管公式、`rules/table.js` 只管表格。改公式規則**在物理上不可能**弄壞表格 |
| 4 | 模組間只透過 bus 溝通 | `ui/toolbar.js` 不 import `storage`，只發 `bus.emit('note:save')`。少一條 import 就少一條 bug 傳染路徑 |
| 5 | 狀態只有 `state.js` 一份 | 其他模組不持有副本，只讀不改，改一律透過 action |

#### 模組責任

每個檔案開頭都有責任契約標頭，包含「**不做**」欄位——那才是隔離真正靠的東西。以下只列骨幹。

```
js/
├── main.js              唯一組裝點。只有 import 跟接線，零業務邏輯
├── core/
│   ├── bus.js           事件匯流排。全專案唯一零依賴的模組
│   ├── state.js         唯一真相。一個字串 + 一個 dirty flag，就這樣
│   └── storage/
│       ├── vault.js     資料夾 handle 的取得與續存（IndexedDB）
│       ├── reader.js    讀。這個檔案裡不該出現 createWritable
│       └── writer.js    原子寫入。★ 全專案風險最高的檔案
├── clipboard/           ★ 痛點所在，也是全專案唯一「別人做不出來」的部分
│   ├── paste-handler.js 攔事件、取 flavor、決定給誰。不做轉換
│   ├── html-to-md.js    Turndown 組裝。純函數，最該寫測試的地方
│   └── rules/
│       ├── index.js     匯總 + 定義套用順序
│       ├── katex.js     抓 <annotation encoding="application/x-tex">
│       ├── mathjax.js   v2/v3 結構不同，動手前先用 clip-dump 看清楚
│       ├── table.js     補 gfm plugin 的缺口（換行、跳脫、合併儲存格）
│       └── code.js      圍欄 + 語言標記還原
├── render/
│   ├── markdown.js      markdown-it。純函數
│   ├── math.js          KaTeX auto-render + copy-tex
│   ├── highlight.js     程式碼高亮
│   └── sanitize.js      DOMPurify。不可省
└── ui/
    ├── mode-switch.js   檢視 ⇄ 編輯（Ctrl+E）。貼上只在編輯模式發生
    ├── sidebar.js       筆記清單。只發事件
    └── toolbar.js       工具列。只發事件
```

#### 渲染順序不能換

```
markdown-it  →  DOMPurify  →  塞進 DOM  →  KaTeX auto-render
```

KaTeX 產生的 DOM **不可以**再過 DOMPurify，會被拆爛。反過來，貼上的外部 HTML **一定要**先過 DOMPurify，那是別人網站的內容。

#### 規則順序不能換

Turndown 是「第一個 filter 命中的 rule 獲勝」。數學規則必須排在 table / code 之前，否則公式若出現在表格儲存格裡會被表格規則先吃掉。
