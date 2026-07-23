/**
 * tests/regression/list-format.test.js
 * ───────────────────────────────────────────────────────────────
 * BUG-014：中文輸入法模式下打不出 `1.` / `- ` / `[ ] `，清單語法全部觸發不了。
 *
 *   釘住的性質：
 *     1. 三種清單的 Markdown 前綴不可以變（變了就對不上 Milkdown 官方輸入規則的產物）
 *     2. 原本的文字內容一個字都不能改（只加前綴）
 *     3. 已經在清單項裡按「待辦清單」→ 只切換 checked，不重建結構
 *     4. 認不得的種類一律回 none / null —— 不動使用者的東西
 */

import { test, ok, eq, notContains } from "../assert.js";
import { buildListMarkdown, planListFormat, LIST_PREFIX } from "../../js/editor/list-format.js";

// ── 前綴不可漂移 ───────────────────────────────────────
test("BUG-014 一般清單的前綴符合 GFM 標準寫法", () => {
  eq(LIST_PREFIX.bullet, "- ");
  eq(LIST_PREFIX.ordered, "1. ");
});

test("BUG-015 LIST_PREFIX 不可以有 task —— 待辦一律走兩段式", () => {
  eq(LIST_PREFIX.task, undefined);
});

// ── buildListMarkdown ────────────────────────────────
test("BUG-014 一般文字加上前綴，內容一字不改", () => {
  eq(buildListMarkdown("- ", "第一項"), "- 第一項");
  eq(buildListMarkdown("1. ", "第一項"), "1. 第一項");
});

test("BUG-014 空段落也能建立空的清單項", () => {
  eq(buildListMarkdown("- ", ""), "- ");
});

test("BUG-014 只去頭尾空白，內部空白與標點原樣保留", () => {
  eq(buildListMarkdown("- ", "  甲 乙  丙。  "), "- 甲 乙  丙。");
});

test("BUG-014 內容含 Markdown 特殊字元也不動它", () => {
  eq(buildListMarkdown("1. ", "**粗體** 與 `code`"), "1. **粗體** 與 `code`");
});

test("BUG-014 null / undefined 內容安全處理", () => {
  eq(buildListMarkdown("- ", null), "- ");
  eq(buildListMarkdown("- ", undefined), "- ");
});

test("BUG-014 前綴不合法回 null（呼叫端不動作）", () => {
  eq(buildListMarkdown("", "x"), null);
  eq(buildListMarkdown(undefined, "x"), null);
  eq(buildListMarkdown(null, "x"), null);
});

// ── planListFormat ───────────────────────────────────
test("BUG-014 不在清單裡 → 走 markdown 重建，並帶出正確前綴", () => {
  const b = planListFormat({ kind: "bullet", inListItem: false });
  eq(b.action, "markdown"); eq(b.prefix, "- "); eq(b.setChecked, false);

  const o = planListFormat({ kind: "ordered", inListItem: false });
  eq(o.action, "markdown"); eq(o.prefix, "1. "); eq(o.setChecked, false);
});

// ★ 這一則直接釘住使用者截圖的那個症狀（Ctrl+Shift+9 出現「• [ ]」字面文字）
test("BUG-015【實測情境】待辦清單必須先建成一般清單項，不可產生 `- [ ] ` Markdown", () => {
  const t = planListFormat({ kind: "task", inListItem: false });
  eq(t.action, "markdown");
  eq(t.prefix, "- ");          // ← 不是 "- [ ] "
  eq(t.setChecked, true);      // ← 打勾狀態改用 setNodeMarkup 設，不靠 Markdown
  const md = buildListMarkdown(t.prefix, "");
  notContains(md, "[");        // 產出的 Markdown 裡不可以出現方框
  notContains(md, "]");
});

test("BUG-014 已在一般清單項裡按待辦 → 設成未打勾（checked=false）", () => {
  const p = planListFormat({ kind: "task", inListItem: true, checked: null });
  eq(p.action, "toggle-check");
  eq(p.checked, false);
});

test("BUG-014 已是待辦（未打勾）再按一次 → 變回一般清單項（checked=null）", () => {
  const p = planListFormat({ kind: "task", inListItem: true, checked: false });
  eq(p.action, "toggle-check");
  eq(p.checked, null);
});

test("BUG-014 已是待辦（已打勾）再按一次 → 也變回一般清單項", () => {
  const p = planListFormat({ kind: "task", inListItem: true, checked: true });
  eq(p.action, "toggle-check");
  eq(p.checked, null);
});

test("BUG-014 已在清單裡按一般清單 → 刻意不動作", () => {
  eq(planListFormat({ kind: "bullet", inListItem: true, checked: null }).action, "none");
  eq(planListFormat({ kind: "ordered", inListItem: true, checked: null }).action, "none");
});

test("BUG-014 認不得的種類一律 none，就算在清單裡也不動", () => {
  eq(planListFormat({ kind: "nope", inListItem: true }).action, "none");
  eq(planListFormat({}).action, "none");
  eq(planListFormat().action, "none");
});

test("BUG-014 checked 未傳入時視同 null（普通清單項）", () => {
  eq(planListFormat({ kind: "task", inListItem: true }).checked, false);
});

// ── 與官方輸入規則的相容性 ──────────────────────────────
// Milkdown 官方規則（讀原始碼確認）：
//   無序 /^\s*([-+*])\s$/    有序 /^\s*(\d+)\.\s$/    待辦 /^\[(\s|x)\]\s$/
// 我們產生的前綴必須讓「同一份 Markdown 存檔後再讀回來」得到相同結構，
// 否則按鈕做出來的東西會跟自己打出來的不一樣。
test("BUG-014 產生的前綴能被官方輸入規則的正則接受", () => {
  ok(/^\s*([-+*])\s$/.test(LIST_PREFIX.bullet), "無序前綴要符合官方正則");
  ok(/^\s*(\d+)\.\s$/.test(LIST_PREFIX.ordered), "有序前綴要符合官方正則");
});
