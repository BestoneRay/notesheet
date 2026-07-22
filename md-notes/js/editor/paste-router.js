/**
 * js/editor/paste-router.js
 * ───────────────────────────────────────────────────────────────
 * 責任：決定「這次貼上要交給誰處理」。純判斷，不碰 DOM、不插入內容。
 * 不做：不解析剪貼簿、不算表格、不渲染（那些由呼叫端先算好再傳進來）。
 *
 *   ★ 這個檔存在的理由（BUG-010）：
 *     以前有三個貼上攔截器掛在同一個元素上（表格、Markdown、圖片），
 *     誰先跑取決於「事件階段 ＋ 註冊順序」—— 那是**隱性依賴**，
 *     程式碼不會告訴你順序是什麼，新增第四個時也不會有人提醒你。
 *     BUG-005 就是這樣發生的：漏了捕獲階段，整個修正一次都沒執行過。
 *
 *     現在順序寫在這一個函式裡，一眼看得完，而且**可以被測試釘住**。
 *     要調順序就改這裡，不必去猜三個檔案的載入次序。
 *
 *   ★ 依賴注入：需要 DOM 才能算的東西（表格格線、游標是否在表格內）
 *     由呼叫端算好傳進來，所以這支在 Node 也能完整測試。
 */

import { shouldHandlePaste } from "./paste-source.js";

/**
 * 這份表格格線值得轉成 Markdown 表格嗎？
 * 1×1 不算表格（那只是一格文字，包成表格反而礙事）。
 */
export function isUsableTableGrid(grid) {
  if (!Array.isArray(grid) || grid.length === 0) return false;
  const rows = grid.length;
  const cols = grid.reduce((m, r) => Math.max(m, Array.isArray(r) ? r.length : 0), 0);
  if (rows < 2 && cols < 2) return false;
  return true;
}

/**
 * 決定這次貼上由誰處理。
 *
 * ★ 順序就是下面的程式碼順序，改順序＝改這裡。
 *   1. image    有檔案 → 存成獨立圖檔（Milkdown 預設會 base64 內嵌，我們不要）
 *   2. table / table-fill  整份就是一個表格
 *      → 游標在表格內：填進既有儲存格；不在：插入新表格
 *   3. markdown 裸 SVG／HTML 缺料／$$ 公式 → 用純文字的 Markdown
 *   4. pass     其餘一律交回 ProseMirror 原本流程
 *
 * @param {object} p
 * @param {number}  p.fileCount    剪貼簿裡的檔案數
 * @param {boolean} p.hasFileItem  items 裡是否有 kind === "file"
 * @param {string}  p.plain        text/plain
 * @param {string}  p.html         text/html
 * @param {boolean} p.inTable      游標目前是否已在表格內
 * @param {Array}   p.tableGrid    呼叫端算好的表格格線（需要 DOM），非純表格傳 null
 * @returns {"image"|"table"|"table-fill"|"markdown"|"pass"}
 */
export function decidePasteAction({
  fileCount = 0,
  hasFileItem = false,
  plain = "",
  html = "",
  inTable = false,
  tableGrid = null,
} = {}) {
  // 1. 圖片等檔案最優先：它和文字內容是互斥的兩件事
  if (fileCount > 0 || hasFileItem) return "image";

  // 2. 整份就是一個表格 → 依游標位置決定：
  //    在表格內 → 填進既有表格的儲存格（BUG-011；不夠會自動補列補欄）
  //    不在表格內 → 插入一個新表格
  //    ★ 以前這裡是「在表格內就放行、交給引擎填格」，但引擎其實不會填 ——
  //      結果是在既有表格裡貼上會在下面另開一個新表格。那是長期存在的缺口。
  if (isUsableTableGrid(tableGrid)) return inTable ? "table-fill" : "table";

  // 3. 需要改用純文字 Markdown 的情況（裸 SVG／HTML 缺料／$$ 公式）
  if (shouldHandlePaste({ fileCount: 0, plain, html })) return "markdown";

  // 4. 其餘維持 ProseMirror 原本行為
  return "pass";
}

export default { decidePasteAction, isUsableTableGrid };
