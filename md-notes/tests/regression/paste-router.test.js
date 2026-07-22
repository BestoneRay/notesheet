/**
 * tests/regression/paste-router.test.js
 * ───────────────────────────────────────────────────────────────
 * 對應錯題：BUG-010「三個貼上攔截器的順序是隱性依賴」
 *
 * 這支測試存在的理由：
 *   以前「誰先處理貼上」取決於事件階段與註冊順序 —— 程式碼不會告訴你，
 *   而 BUG-005 就是這樣發生的（漏了捕獲階段，整個修正一次都沒執行過）。
 *   現在順序寫在 decidePasteAction() 裡，這支測試把它釘住：
 *   有人改順序而沒察覺後果時，這裡會變紅。
 *
 * 順序：image → table → markdown → pass
 */

import { test, ok, eq } from "../assert.js";
import { decidePasteAction, isUsableTableGrid } from "../../js/editor/paste-router.js";

const GRID = [["a", "b"], ["1", "2"]];
const RAW_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="9" height="9"/></svg>';

// ── 順序：圖片最優先 ────────────────────────────────
test("BUG-010 有檔案 → image（優先於所有其他判斷）", () => {
  eq(decidePasteAction({ fileCount: 1, plain: "a\tb\n1\t2", html: "<table><tr><td>a</td></tr></table>", tableGrid: GRID }), "image");
});

test("BUG-010 items 裡有 file → image", () => {
  eq(decidePasteAction({ hasFileItem: true, plain: RAW_SVG }), "image");
});

test("BUG-010 有檔案時即使是裸 SVG 也走 image", () => {
  eq(decidePasteAction({ fileCount: 1, plain: RAW_SVG }), "image");
});

// ── 順序：表格次之 ──────────────────────────────────
test("BUG-010 純表格且游標不在表格內 → table", () => {
  eq(decidePasteAction({ tableGrid: GRID, plain: "a\tb\n1\t2" }), "table");
});

test("BUG-011 游標已在表格內 → table-fill（填進既有儲存格，不另開新表格）", () => {
  eq(decidePasteAction({ tableGrid: GRID, inTable: true, plain: "a\tb\n1\t2" }), "table-fill");
});

test("BUG-011 游標不在表格內 → table（插入新表格）", () => {
  eq(decidePasteAction({ tableGrid: GRID, inTable: false, plain: "a\tb\n1\t2" }), "table");
});

test("BUG-010 表格優先於 markdown（同時成立時走 table）", () => {
  // 既是表格、純文字又含 $$（markdown 條件也成立）→ 依順序應走 table
  eq(decidePasteAction({ tableGrid: GRID, plain: "a\tb\n$$x$$\t2" }), "table");
});

// ── 順序：markdown 再次之 ───────────────────────────
test("BUG-010 裸 SVG（非表格、無檔案）→ markdown", () => {
  eq(decidePasteAction({ plain: RAW_SVG, html: "" }), "markdown");
});

test("BUG-010 HTML 缺料 → markdown", () => {
  const plain = "```mermaid\nflowchart TD\n  A --> B\n```";
  eq(decidePasteAction({ plain, html: "<div><pre></pre></div>" }), "markdown");
});

test("BUG-010 $$ 區塊公式 → markdown", () => {
  eq(decidePasteAction({ plain: "說明\n\n$$E=mc^2$$", html: "<p>說明</p>" }), "markdown");
});

// ── 其餘一律放行 ────────────────────────────────────
test("BUG-010 一般文字 → pass", () => {
  eq(decidePasteAction({ plain: "普通文字", html: "<p>普通文字</p>" }), "pass");
});

test("BUG-010 完全空的輸入 → pass（安全預設）", () => {
  eq(decidePasteAction(), "pass");
  eq(decidePasteAction({}), "pass");
});

test("BUG-010 一般程式碼區塊（HTML 完整）→ pass", () => {
  const plain = '```js\nconsole.log("hello world")\n```';
  eq(decidePasteAction({ plain, html: '<pre><code>console.log("hello world")</code></pre>' }), "pass");
});

// ── 表格格線的可用性判斷 ────────────────────────────
test("BUG-010 1×1 格線不算表格（避免把一格文字包成表格）", () => {
  ok(isUsableTableGrid([["只有一格"]]) === false);
  eq(decidePasteAction({ tableGrid: [["只有一格"]], plain: "只有一格" }), "pass");
});

test("BUG-010 空／非陣列格線不算表格", () => {
  ok(isUsableTableGrid(null) === false);
  ok(isUsableTableGrid([]) === false);
  ok(isUsableTableGrid("表格") === false);
});

test("BUG-010 一列多欄、多列一欄都算表格", () => {
  ok(isUsableTableGrid([["a", "b", "c"]]) === true);
  ok(isUsableTableGrid([["a"], ["b"]]) === true);
});
