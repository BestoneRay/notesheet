/**
 * tests/regression/table-fill.test.js
 * ───────────────────────────────────────────────────────────────
 * 對應錯題：BUG-011「在既有表格中貼上資料，會在下面另開一個新表格」
 *
 * 這裡測的是「要補幾列幾欄」的規劃計算（純函式）。
 * 實際寫入儲存格需要 ProseMirror 的 doc，只能在瀏覽器驗。
 *
 * ★ 守住的核心規則：不夠就補，永遠不裁 —— 裁掉＝默默丟掉使用者的資料。
 */

import { test, ok, eq } from "../assert.js";
import { planGridFill } from "../../js/editor/table-commands.js";

test("BUG-011 剛好放得下 → 不用補", () => {
  const p = planGridFill({ rowCount: 3, colCount: 4, startRow: 0, startCol: 0, gridRows: 3, gridCols: 4 });
  eq(p.needRows, 0);
  eq(p.needCols, 0);
});

test("BUG-011【實測情境】3 欄表格貼 4 欄資料 → 補 1 欄，不可裁掉", () => {
  const p = planGridFill({ rowCount: 2, colCount: 3, startRow: 0, startCol: 0, gridRows: 6, gridCols: 4 });
  eq(p.needCols, 1);
  eq(p.needRows, 4);
});

test("BUG-011 列數不夠 → 補列", () => {
  const p = planGridFill({ rowCount: 2, colCount: 4, startRow: 0, startCol: 0, gridRows: 10, gridCols: 4 });
  eq(p.needRows, 8);
  eq(p.needCols, 0);
});

test("BUG-011 從中間的儲存格開始貼 → 起點要算進去", () => {
  const p = planGridFill({ rowCount: 5, colCount: 5, startRow: 3, startCol: 3, gridRows: 4, gridCols: 4 });
  eq(p.needRows, 2);   // 3 + 4 = 7 > 5
  eq(p.needCols, 2);
  eq(p.endRow, 7);
  eq(p.endCol, 7);
});

test("BUG-011 表格比資料大 → 不補、也不動多餘的列欄", () => {
  const p = planGridFill({ rowCount: 20, colCount: 10, startRow: 0, startCol: 0, gridRows: 2, gridCols: 2 });
  eq(p.needRows, 0);
  eq(p.needCols, 0);
});

test("BUG-011 空輸入安全處理", () => {
  const p = planGridFill();
  eq(p.needRows, 0);
  eq(p.needCols, 0);
});

test("BUG-011 永遠不回傳負數（不會反過來想去裁表格）", () => {
  const p = planGridFill({ rowCount: 50, colCount: 50, startRow: 0, startCol: 0, gridRows: 1, gridCols: 1 });
  ok(p.needRows >= 0 && p.needCols >= 0);
});
