## 00 · 專案總覽

#### 這是什麼

一個純本機的 Markdown 筆記軟體。筆記存成磁碟上的 `.md` 檔，沒有伺服器、沒有資料庫、沒有雲端。

#### 要解決的問題

從 AI 介面（Claude / ChatGPT 等）選取內容複製，貼進一般編輯器時 Markdown 格式會流失：

| 症狀 | 真正的原因 |
|---|---|
| 表格分隔號變成空白 | 吃到 `text/plain`。渲染後的表格畫面上根本沒有 `\|`，刮不到 |
| 公式被拆成一個字一行 | KaTeX 把每個字元渲染成獨立 `<span>`，純文字化時每個 span 各自斷行 |

**問題不在編輯器，在剪貼簿。** 複製時剪貼簿裡同時放了兩份資料，走預設路徑一定吃到刮下來的那份。

解法是攔截 `paste` 事件、改讀 `text/html`，用 Turndown 回推 Markdown；公式則從 KaTeX 藏在 `<annotation encoding="application/x-tex">` 裡的原始 LaTeX 還原。

#### 邊界

| 做 | 不做 |
|---|---|
| 貼上時把渲染內容還原成 Markdown | 所見即所得編輯 |
| 檢視模式（渲染，唯讀） | 多人協作 / 同步 |
| 編輯模式（Markdown 原始碼） | 雲端儲存 |
| 存成本機 `.md` 檔 | 行動裝置 |

#### 執行環境（硬限制）

- **Chromium 限定**（Chrome / Edge）。File System Access API 在 Firefox / Safari 不存在。
- **必須跑在 `http://localhost` 或 `https`**。FSA 要求 secure context，內網 IP（`http://192.168.x.x`）上 `window.showDirectoryPicker` 直接是 undefined。
- **不能用 `file://` 開**。ES Modules 走 CORS，會被瀏覽器擋掉。

所以：不架內網伺服器，每台機器本機跑 `start.bat`。筆記本來就存在本機，資料不走網路，伺服器也不需要存在。

#### 怎麼跑起來

```
1. 雙擊 start.bat
2. 瀏覽器自動開 http://localhost:8765
3. 按「選擇資料夾」，指定放筆記的位置（授權一次，之後記住）
```

診斷工具：`http://localhost:8765/tools/clip-dump.html`
