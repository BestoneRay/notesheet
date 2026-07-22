/**
 * tests/regression/table-row-type.test.js
 * ───────────────────────────────────────────────────────────────
 * 對應錯題：BUG-012「插入列時表格會被分開」
 *
 * 根因：Milkdown GFM 的 table_header_row 展開了 prosemirror-tables 的
 *       table_row spec，所以它也帶著 tableRole:"row"。
 *       用「找第一個 tableRole==='row'」會挑到表頭列 → 插入後出現第二個表頭列
 *       → 違反 `table_header_row table_row+` 規則 → ProseMirror 把表格拆成兩個。
 *
 * 這支測試用 mock schema 重現該情境，確保永遠挑到「內文列」。
 */

import { test, ok, eq } from "../assert.js";
import { pickBodyRowType } from "../../js/editor/table-commands.js";

// 重現 Milkdown GFM 的真實情況：表頭列「排在前面」且同樣帶 tableRole:"row"
const GFM_SCHEMA = {
  nodes: {
    table:            { name: "table",            spec: { tableRole: "table", content: "table_header_row table_row+" } },
    table_header_row: { name: "table_header_row", spec: { tableRole: "row",   content: "(table_header)*" } },
    table_row:        { name: "table_row",        spec: { tableRole: "row",   content: "(table_cell)*" } },
    table_header:     { name: "table_header",     spec: { tableRole: "header_cell" } },
    table_cell:       { name: "table_cell",       spec: { tableRole: "cell" } },
  },
};

test("BUG-012【實測情境】表頭列排在前面時，仍要挑到內文列", () => {
  const t = pickBodyRowType(GFM_SCHEMA);
  ok(t, "要挑得到型別");
  eq(t.name, "table_row");
});

test("BUG-012 絕不可挑到 table_header_row（那會讓表格被拆開）", () => {
  ok(pickBodyRowType(GFM_SCHEMA).name !== "table_header_row");
});

test("BUG-012 只有一種 row 型別時直接採用", () => {
  const schema = { nodes: { table_row: { name: "table_row", spec: { tableRole: "row", content: "(table_cell | table_header)*" } } } };
  eq(pickBodyRowType(schema).name, "table_row");
});

test("BUG-012 名稱不是 table_row 時，靠內容規則排除表頭列", () => {
  const schema = {
    nodes: {
      head_row: { name: "head_row", spec: { tableRole: "row", content: "(table_header)*" } },
      body_row: { name: "body_row", spec: { tableRole: "row", content: "(table_cell)*" } },
    },
  };
  eq(pickBodyRowType(schema).name, "body_row");
});

test("BUG-012 沒有任何 row 型別 → 回 null，不亂猜", () => {
  eq(pickBodyRowType({ nodes: { paragraph: { name: "paragraph", spec: {} } } }), null);
});

test("BUG-012 空輸入安全處理", () => {
  eq(pickBodyRowType(null), null);
  eq(pickBodyRowType({}), null);
});
