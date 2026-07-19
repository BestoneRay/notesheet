/**
 * js/clipboard/html-to-md.js
 * ───────────────────────────────────────────────────────────────
 * 責任：組裝 Turndown 實例、掛上 rules/，把 HTML 轉成 Markdown。
 * 輸入：htmlToMarkdown(htmlString) -> string
 * 輸出：Markdown 字串
 * 依賴：turndown, turndown-plugin-gfm, ./rules/index
 *
 * 不做：不碰 DOM 事件、不碰 state、不碰檔案系統。
 *
 *   ★ 純函數：同輸入永遠同輸出，可在 tests/ 直接餵字串測。
 *   ★ 規則順序見 ./rules/index.js —— 數學排在 table / code 前。
 */

import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import rules from "./rules/index.js";

// 建一個設定好的 Turndown 實例。每次呼叫都重建，確保無殘留狀態（純函數）。
function buildService() {
  const service = new TurndownService({
    headingStyle: "atx",          // # 標題，不用底線式
    hr: "---",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",     // ``` 圍欄，配合 rules/code.js
    emDelimiter: "*",
    strongDelimiter: "**",
    linkStyle: "inlined",
  });

  // 先掛 gfm（表格主體、刪除線、任務清單），再用我們的規則覆蓋它的缺口。
  service.use(gfm);

  // 我們的規則「後掛先贏」——Turndown 後加入的同名 / 命中規則優先，
  // 所以 katex / code / tableCell 會蓋過 gfm 對應部分的預設行為。
  for (const { name, rule } of rules) {
    service.addRule(name, rule);
  }

  return service;
}

/**
 * 把 HTML 字串轉成 Markdown。
 * @param {string} html  剪貼簿的 text/html 內容
 * @returns {string}     Markdown
 */
export function htmlToMarkdown(html) {
  if (!html || typeof html !== "string") return "";
  const service = buildService();
  return service.turndown(html).trim();
}

export default htmlToMarkdown;
