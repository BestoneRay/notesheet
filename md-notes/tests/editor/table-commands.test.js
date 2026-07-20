/**
 * tests/editor/table-commands.test.js
 * ───────────────────────────────────────────────────────────────
 * table-commands 純函數測試：cell 座標計算 + TSV/補齊/Markdown。
 * 這些已在容器內用 Node 跑過 18/18 PASS；到瀏覽器再驗一次（同一份程式）。
 * ★ 交易類指令（增/刪列欄等）無法在此測（需真實 ProseMirror View），只能瀏覽器手動驗，
 *   見 docs/30_PROGRESS.md 的「表格驗收清單」。
 */

import { test, ok, report } from "../assert.js";
import {
  buildCellMap, parseTSV, looksLikeTSVGrid, padGrid, gridToMarkdown,
} from "../../js/editor/table-commands.js";

// JSON 相等（assert.js 的 eq 是嚴格 !==，陣列要這樣比）
function eqj(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), (msg || "") + " got=" + JSON.stringify(a)); }

// 只提供 buildCellMap 需要的最小節點介面
function mockCell(size) { return { nodeSize: size, type: { spec: { tableRole: "cell" } }, attrs: { alignment: "left" }, forEach() {} }; }
function mockRow(cells) {
  const inner = cells.reduce((s, c) => s + c.nodeSize, 0);
  return { nodeSize: inner + 2, forEach(cb) { let off = 0; cells.forEach((c, i) => { cb(c, off, i); off += c.nodeSize; }); } };
}
function mockTable(rows) {
  const inner = rows.reduce((s, r) => s + r.nodeSize, 0);
  return { nodeSize: inner + 2, type: { spec: { tableRole: "table" } }, forEach(cb) { let off = 0; rows.forEach((r, i) => { cb(r, off, i); off += r.nodeSize; }); } };
}

test("buildCellMap：2x2、cell size 5、tableStart=10 座標正確", () => {
  const table = mockTable([mockRow([mockCell(5), mockCell(5)]), mockRow([mockCell(5), mockCell(5)])]);
  const map = buildCellMap(table, 10);
  ok(map.rowCount === 2 && map.colCount === 2, "2x2");
  eqj([map.cells[0][0].start, map.cells[0][0].end], [12, 17], "r0c0");
  eqj([map.cells[0][1].start, map.cells[0][1].end], [17, 22], "r0c1");
  eqj([map.cells[1][0].start, map.cells[1][0].end], [24, 29], "r1c0");
  eqj([map.cells[1][1].start, map.cells[1][1].end], [29, 34], "r1c1");
  eqj([map.rows[1].start, map.rows[1].end], [23, 35], "row1");
});

test("buildCellMap：不等大小 cell 也對", () => {
  const t = mockTable([mockRow([mockCell(3), mockCell(7)])]);
  const m = buildCellMap(t, 0);
  eqj([m.cells[0][0].start, m.cells[0][0].end], [2, 5], "c0");
  eqj([m.cells[0][1].start, m.cells[0][1].end], [5, 12], "c1");
});

test("parseTSV / looksLikeTSVGrid", () => {
  eqj(parseTSV("a\tb\tc\nd\te\tf"), [["a", "b", "c"], ["d", "e", "f"]], "basic");
  eqj(parseTSV("a\tb\n"), [["a", "b"]], "drop trailing newline");
  ok(looksLikeTSVGrid("a\tb"), "有 tab → true");
  ok(!looksLikeTSVGrid("no tabs here"), "無 tab → false");
});

test("padGrid：短列補空", () => {
  eqj(padGrid([["a", "b", "c"], ["d"]]), [["a", "b", "c"], ["d", "", ""]], "pad");
});

test("gridToMarkdown：表頭+補齊+跳脫 |+換行變空白", () => {
  eqj(gridToMarkdown([["h1", "h2"], ["a", "b"]]), "| h1 | h2 |\n| --- | --- |\n| a | b |", "basic");
  eqj(gridToMarkdown([["x", "y", "z"], ["1|2", "2"]]),
    "| x | y | z |\n| --- | --- | --- |\n| 1\\|2 | 2 |  |", "pad+escape");
  eqj(gridToMarkdown([["a"], ["li\nne"]]), "| a |\n| --- |\n| li ne |", "newline->space");
});

report(document.getElementById("results"));
