## 40 · 決策紀錄

| # | 決策 | 理由 | 放棄了什麼 |
|---|---|---|---|
| 1 | 儲存走 File System Access API，存本機 `.md` | 使用者指定。筆記是純文字資產，應該能用任何編輯器打開，不該被鎖在瀏覽器 localStorage 裡 | 跨瀏覽器（Chromium 限定）、行動裝置 |
| 2 | 不架內網伺服器，改本機 localhost | FSA 要求 secure context。內網 IP 上 `showDirectoryPicker` 是 undefined。而且筆記存本機，資料不走網路，伺服器沒有存在意義 | 集中管理、多人共用 |
| 3 | 所有函式庫 vendor 進專案，執行時不連外 | 目標環境連不到 CDN。且開發／部署環境一致，避免「本機能跑、部署壞掉」 | 自動更新。要升版得重跑 `vendor.py` |
| 4 | 不做所見即所得 | 雙向同步是筆記軟體最大的 bug 來源。使用者也明確選了「平常只看渲染結果」 | 編輯體驗的即時性 |
| 5 | 貼上讀 `text/html` 不讀 `text/plain` | `text/plain` 是從畫面刮下來的，表格的 `\|` 和公式的原始 LaTeX 都不在裡面 | 無。這是唯一可行解 |
| 6 | 零 build step，用 import map + 原生 ESM | 多一層建置就多一層失敗點。這個規模不需要 | tree-shaking、TypeScript |
| 7 | 測試用手寫 `tests/assert.js`，不用框架 | 所有主流測試框架都要 Node + build step | watch mode、覆蓋率報告 |
| 8 | highlight.js 用 `@highlightjs/cdn-assets` 不用 `highlight.js` | 後者的 `es/` 是 Node 雙包裝殼，內部 import CommonJS，瀏覽器吃不下 | 無 |
| 9 | 第一版編輯器用 `<textarea>` 不用 CodeMirror | 先把轉換做對。行號 / 摺疊之後再說 | 語法高亮、行號 |

#### 待決

| # | 議題 | 卡在哪 |
|---|---|---|
| A | ~~`%%math%%` 的成因~~ ✅ 已定案 | 使用者確認：來源複製功能全選會壞、只選表格才對，是來源的 bug。策略改為「不用他們的複製結果，自己從 text/html 轉」。katex.js 已實作並驗證 |
| B | 合併儲存格（colspan/rowspan）怎麼降級 | GFM 表格表達不出來。選項：攤平 / 保留 HTML `<table>` / 加註記 |
| C | 視覺設計方向 | ← 現在輪到這個。功能已跑起來，css/ 是下一步，屆時決定配色與排版 |
| D | 備份檔輪替策略 | `writer.js` 的 `.trash/` 只增不刪。要保留幾份、由誰清 |
