/**
 * js/clipboard/rules/index.js
 * ───────────────────────────────────────────────────────────────
 * 責任：匯總所有 Turndown 規則，定義套用順序。
 * 輸出：具名規則陣列 [{ name, rule }, ...]，依套用順序排列
 * 依賴：./katex, ./mathjax, ./table, ./code
 *
 * 不做：不放任何規則的實作細節。這裡只有 import 跟排序。
 *
 *   ★ 順序即正確性。Turndown 是「第一個 filter 命中的 rule 獲勝」。
 *     數學必須排在 code / table 之前：若公式出現在表格儲存格或程式碼區塊
 *     旁邊，先讓數學規則把 .katex 容器整個換掉，後面的規則才不會誤食。
 *
 *   null 的規則（如尚未實作的 mathjax）會被過濾掉，不影響其他規則。
 */

import katex from "./katex.js";
import mathjax from "./mathjax.js";
import tableCell from "./table.js";
import codeBlock from "./code.js";

// 順序有意義，勿隨意調換。
const ordered = [
  { name: "katex", rule: katex },     // 數學最優先
  { name: "mathjax", rule: mathjax }, // 目前為 null，會被過濾
  { name: "codeBlock", rule: codeBlock },
  { name: "tableCell", rule: tableCell },
];

// 濾掉尚未實作（null）的規則。
export const rules = ordered.filter((r) => r.rule);

export default rules;
