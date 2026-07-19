## TEST_LOG

#### 累計

| 項目 | 數量 |
|---|---|
| PASS | 32（Node 實跑：clipboard 15 + core/render 17）/ 7（瀏覽器待跑） |
| NG | 0 |
| 測試檔 | 1（tests/clipboard/html-to-md.test.js） |

#### 驗證方式

**已完成（容器內 Node）**：用 turndown npm 7.2.4 + jsdom 實跑 `js/clipboard/` 真檔，15 項斷言全過。這證明轉換邏輯正確。

**待跑（目標機器瀏覽器）**：
```
http://localhost:8765/tests/run.html
```
用 vendor 版 turndown 再驗一次，確認 browser build 與 node build 行為一致。預期 PASS 7 / NG 0。

#### 測試涵蓋

| 案例 | 驗什麼 |
|---|---|
| 行內公式 | `<annotation>` → `$…$`，無 glyph 殘留 |
| 區塊公式 | `.katex-display` → `$$…$$`，LaTeX 無損 |
| 表格含公式 | 規則順序（數學先於表格） |
| 程式碼區塊 | 圍欄 + 語言標記 |
| 評分函式 | 乾淨 vs 壞掉純文字分數方向 |
| decide 全選 | 選 html 繞過來源 bug |
| decide 雙爛 | degraded 標記 + 不丟資料 |

#### 已通過的建置期驗證

| 日期 | 項目 | 結果 |
|---|---|---|
| 2026-07-18 | vendor.py 抓齊 6 套件 | PASS |
| 2026-07-18 | ESM 自足性 + KaTeX 字型完整 | PASS |
| 2026-07-18 | start.bat ASCII + CRLF | PASS |
| 2026-07-18 | clipboard 轉換 15 項（Node 實跑） | PASS |
| 2026-07-18 | bus/state/render 管線 + LaTeX→KaTeX 渲染 17 項（Node 實跑） | PASS |
