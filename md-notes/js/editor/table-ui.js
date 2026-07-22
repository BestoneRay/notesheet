/**
 * js/editor/table-ui.js
 * ───────────────────────────────────────────────────────────────
 * 責任：表格的「Excel 式」操作介面——
 *   1. 右鍵選單（在儲存格上按右鍵 → 增刪列欄、對齊、清空、刪表格）。
 *   2. 鍵盤：Enter=下移一格（最後一列自動加列）、Tab/Shift+Tab=右/左移（到底自動加列）。
 *   3. 貼上：從 Excel/Sheets/CSV 貼「一整片」→ 補成矩形的乾淨 Markdown 表格插入。
 * 依賴：table-commands（isInTable + 貼上純函數）、由 milkdown-editor 注入的 run/query。
 *
 *   ★ 設計原則（記取兩次踩雷）：
 *     - 右鍵選單「用時才出現、任何互動就消失」，不隨 selectionchange 追蹤定位
 *       → 不會跟 Milkdown 內建把手打架、不會閃爍（上批浮動工具列的死因）。
 *     - 完全不注入 DOM 到 ProseMirror 管理的節點、不用 MutationObserver
 *       → 不會出現「加了刪、刪了加」的無限迴圈（標題收合的死因）。
 *     - 鍵盤用捕獲階段（capture）搶在 ProseMirror 之前，且只在「表格內文字游標」時作用，
 *       其餘情況一律放行；IME 組字中（e.isComposing）絕不攔截（保護中文輸入）。
 */

import { isInTable, parseTSV, gridToMarkdown } from "./table-commands.js";

// 右鍵選單項目。cmd 對應 milkdown-editor 的 run() 名稱。
const MENU = [
  { label: "在上方插入列", cmd: "insertRow", arg: { dir: "above" } },
  { label: "在下方插入列", cmd: "insertRow", arg: { dir: "below" } },
  { sep: true },
  { label: "在左方插入欄", cmd: "insertColumn", arg: { dir: "left" } },
  { label: "在右方插入欄", cmd: "insertColumn", arg: { dir: "right" } },
  { sep: true },
  { label: "欄位置左", cmd: "align", arg: { align: "left" } },
  { label: "欄位置中", cmd: "align", arg: { align: "center" } },
  { label: "欄位置右", cmd: "align", arg: { align: "right" } },
  { sep: true },
  { label: "清空選取儲存格", cmd: "clearCells" },
  { sep: true },
  { label: "刪除此列", cmd: "deleteRow", danger: true },
  { label: "刪除此欄", cmd: "deleteColumn", danger: true },
  { label: "刪除整個表格", cmd: "deleteTable", danger: true },
];

// 從貼上的 HTML 取第一個 <table> 轉成二維陣列（忽略合併儲存格，只取文字——GFM 表達不了合併）。
function parseHTMLTable(html) {
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const table = doc.querySelector("table");
    if (!table) return null;
    const rows = [];
    for (const tr of table.querySelectorAll("tr")) {
      const cells = [];
      for (const cell of tr.querySelectorAll("th,td")) {
        cells.push((cell.textContent || "").replace(/\s+/g, " ").trim());
      }
      if (cells.length) rows.push(cells);
    }
    return rows.length ? rows : null;
  } catch (e) {
    return null;
  }
}

// 判斷剪貼簿 HTML 是不是「essentially 只有一個表格」（從 Excel/Sheets 複製純表格區域的情況）。
// 是 → 回傳該表格的二維陣列；否（0 或 ≥2 個表格，或表格以外還有文字/圖片/其他區塊）→ 回傳 null。
// 回傳 null 代表「本處別接手」，讓 Milkdown 原生貼上完整處理整份內容，絕不丟資料。
function htmlOnlyTableGrid(html) {
  let doc;
  try {
    doc = new DOMParser().parseFromString(html, "text/html");
  } catch (e) {
    return null;
  }
  if (!doc || !doc.body) return null;

  // 剛好一個表格才可能是「純表格貼上」。≥2 個表格若接手只會取到第一個 → 會漏，故放行。
  const tables = doc.body.querySelectorAll("table");
  if (tables.length !== 1) return null;

  // 複製一份 body，移掉表格與「不算內容的雜訊節點」，看還有沒有真正的東西殘留。
  const probe = doc.body.cloneNode(true);
  probe
    .querySelectorAll("table, style, script, meta, link, title, colgroup, col")
    .forEach((el) => el.remove());

  // 表格以外若還有非空白文字，或圖片/分隔線/標題/清單/引用/程式碼等有意義的區塊 → 就不是純表格。
  const leftoverText = (probe.textContent || "").replace(/\u00a0/g, " ").trim();
  const leftoverEl = probe.querySelector(
    "img, hr, pre, blockquote, h1, h2, h3, h4, h5, h6, ul, ol"
  );
  if (leftoverText || leftoverEl) return null;

  return parseHTMLTable(html);
}

/**
 * 從剪貼簿的兩種格式判斷「整份內容是不是一個表格」，是就回傳格線，否則回 null。
 *
 *   ★ 抽成具名匯出（BUG-010）：貼上的處理已統一由 milkdown-editor 的
 *     handlePaste 走 ProseMirror 官方管線，這裡只負責「判斷 + 給格線」，
 *     不再自己掛 DOM 監聽、不再自己決定要不要攔截。
 *   判斷規則與原本完全一致（BUG-001 修正後的版本），一行未改。
 */
export function detectTableGrid(plain, html) {
  const h = String(html || "");
  const p = String(plain || "");

  if (/<table[\s>]/i.test(h)) {
    return htmlOnlyTableGrid(h);        // 純單一表格才回傳格線；混排內容回 null
  }
  // 純文字路徑：要求「整份看起來都是格子」——≥2 列，且每個非空列都含 tab（≥2 欄）。
  const tsv = parseTSV(p);
  const nonEmpty = tsv.filter((r) => r.length && r.some((c) => c !== ""));
  const allTabular = nonEmpty.length >= 2 && nonEmpty.every((r) => r.length >= 2);
  return allTabular ? tsv : null;
}

export function init({ run, query }) {
  const viewer = document.getElementById("viewer");
  if (!viewer) return;

  let menu = null;
  function closeMenu() {
    if (menu) { menu.remove(); menu = null; }
  }

  // ── 右鍵選單 ──
  viewer.addEventListener("contextmenu", (e) => {
    const cell = e.target.closest && e.target.closest(".ProseMirror td, .ProseMirror th");
    if (!cell) return; // 不在表格 → 走瀏覽器預設選單
    e.preventDefault();
    closeMenu();

    // 取右鍵點擊處的文件座標，交給指令當作目標（不依賴游標是否被移過去，較穩）。
    const pos = query((v) => {
      const p = v.posAtCoords({ left: e.clientX, top: e.clientY });
      return p ? p.pos : null;
    });

    menu = document.createElement("div");
    menu.className = "table-menu";
    for (const item of MENU) {
      if (item.sep) {
        const s = document.createElement("div");
        s.className = "table-menu-sep";
        menu.appendChild(s);
        continue;
      }
      const el = document.createElement("div");
      el.className = "table-menu-item" + (item.danger ? " danger" : "");
      el.textContent = item.label;
      el.addEventListener("mousedown", (ev) => {
        ev.preventDefault(); // 別讓編輯器失焦
        run(item.cmd, Object.assign({}, item.arg, pos != null ? { pos } : {}));
        closeMenu();
      });
      menu.appendChild(el);
    }
    document.body.appendChild(menu);

    // 定位：以點擊點為左上；超出視窗邊界就往回收。
    const mw = menu.offsetWidth || 180;
    const mh = menu.offsetHeight || 240;
    let left = e.clientX;
    let top = e.clientY;
    if (left + mw > window.innerWidth - 8) left = window.innerWidth - mw - 8;
    if (top + mh > window.innerHeight - 8) top = window.innerHeight - mh - 8;
    menu.style.left = Math.max(8, left) + "px";
    menu.style.top = Math.max(8, top) + "px";
  });

  // 任何互動都關掉選單（不追蹤、不常駐）。
  document.addEventListener("mousedown", (e) => {
    if (menu && !menu.contains(e.target)) closeMenu();
  }, true);
  document.addEventListener("scroll", closeMenu, true);
  window.addEventListener("resize", closeMenu);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

  // ── 鍵盤：Enter 下移 / Tab 右移（到底自動加列）──
  viewer.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== "Tab") return;
    if (e.isComposing || e.keyCode === 229) return;      // IME 組字中，絕不攔（保護中文輸入）
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    // 只在「表格內的純文字游標」時作用；否則放行（含 CellSelection、跨段選取）。
    const okToMove = query((v) => {
      const sel = v.state.selection;
      if (!sel.empty || sel.$anchorCell) return false;
      return isInTable(v.state);
    });
    if (!okToMove) return;

    if (e.key === "Enter") {
      if (e.shiftKey) return;                            // Shift+Enter 留給儲存格內換行
      e.preventDefault();
      e.stopPropagation();
      run("moveCell", { dir: "down" });
    } else {                                             // Tab
      e.preventDefault();
      e.stopPropagation();
      run("moveCell", { dir: e.shiftKey ? "left" : "right" });
    }
  }, true); // capture：搶在 ProseMirror 的 keymap 之前

  // ── 貼上 ──
  //   ★ BUG-010：原本這裡有一個 DOM 貼上攔截器，已移除。
  //   貼上改由 milkdown-editor 的 handlePaste（ProseMirror 官方管線）統一處理，
  //   順序寫在 paste-router.js，本檔只透過 detectTableGrid() 提供判斷。

}

export default { init };
