/**
 * js/clipboard/rules/table.js
 * ───────────────────────────────────────────────────────────────
 * 責任：補 turndown-plugin-gfm 表格規則的缺口。
 * 依賴：turndown-plugin-gfm 已負責表格主體，這裡只補它漏的。
 *
 * 不做：不重寫 gfm 已經做對的部分（| 分隔、對齊列、表頭）。
 *
 *   gfm plugin 會把 <table> 轉成 GFM 表格，但有兩個已知缺口會「破壞整張表」：
 *     1. 儲存格內有真換行 -> GFM 表格不允許，整列會斷掉
 *     2. 儲存格內有未跳脫的 | -> 會被當成欄位分隔，把一欄切成兩欄
 *
 *   這兩個都在「儲存格內容」層級處理，所以我們掛一條 rule 命中 td/th，
 *   在 gfm 把它們組成列「之前」先清乾淨。
 *
 *   ★ 合併儲存格（colspan/rowspan）GFM 表達不出來（待決事項 B）。
 *     目前策略：不特別處理，讓 gfm 照它的預設走（通常是留空欄），
 *     不主動攤平或改寫 —— 寧可保守，等實測看到真實案例再決定降級方式。
 */

// 清理單一儲存格的「文字內容」：
//   - 把跳脫用的反斜線先保護好
//   - 真換行 -> <br>（GFM 表格內唯一合法的換行表示法）
//   - 裸的 | -> \|
function sanitizeCell(text) {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .replace(/\n+/g, "<br>")   // 多個換行併成一個 <br>，避免撐破列
    .replace(/\|/g, "\\|")      // 跳脫欄位分隔符
    .trim();
}

export const tableCell = {
  filter: ["th", "td"],

  replacement(content, node) {
    const cleaned = sanitizeCell(content);
    // 保留 gfm 的欄位間距慣例：前後各一空格。
    const cell = " " + cleaned + " ";
    // gfm 會在列組裝時自己補外框 |，這裡回傳「儲存格內容 + 右分隔」，
    // 與 turndown-plugin-gfm 的 cell rule 行為對齊。
    const index = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
    let prefix = "";
    if (index === 0) prefix = "|";
    return prefix + cell + "|";
  },
};

export default tableCell;
