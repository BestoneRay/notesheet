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
| 10 | 表格 Excel 式操作＝自己對 View 下交易，不重建 vendor 取官方指令 | prosemirror-tables 官方指令沒從打包檔匯出；要用得重跑 esbuild 打包（裝 73MB、相依版本可能漂移），風險是打壞已驗證功能（mermaid/貼圖/公式），違反「改一個 bug 不冒十個」。表格單純（無合併格），自己算座標可控、影響範圍只在新檔＋milkdown-editor | 合併格/複雜表格若要做會比較費工；交易邏輯無法在容器測（只能瀏覽器驗） |
| 11 | 表格 UI＝右鍵選單（用時才出現）＋capture 鍵盤，不用浮動工具列/DOM 注入 | 前兩次踩雷：追蹤 selectionchange 的浮動工具列會跟內建把手打架閃爍；MutationObserver 注入 DOM 進 ProseMirror 會無限迴圈。右鍵選單不常駐、不追蹤、不注入，最安全 | 沒有「常駐可見」的表格工具列（要靠右鍵發現） |

#### 待決

| # | 議題 | 卡在哪 |
|---|---|---|
| A | ~~`%%math%%` 的成因~~ ✅ 已定案 | 使用者確認：來源複製功能全選會壞、只選表格才對，是來源的 bug。策略改為「不用他們的複製結果，自己從 text/html 轉」。katex.js 已實作並驗證 |
| B | ~~合併儲存格（colspan/rowspan）怎麼降級~~ ✅ 已定案 | 定案：**不支援合併格**（也不支援公式、儲存格顏色）。理由：GFM 表格表達不出來，而磁碟 `.md` 必須乾淨標準可攜（餵 AI）。已明確告知使用者，若非要不可才另議（可能得犧牲乾淨 .md）。貼上含合併格的 HTML 表格＝忽略合併、只取文字 |
| C | 視覺設計方向 | ← 現在輪到這個。功能已跑起來，css/ 是下一步，屆時決定配色與排版 |
| D | 備份檔輪替策略 | `writer.js` 的 `.trash/` 只增不刪。要保留幾份、由誰清 |
