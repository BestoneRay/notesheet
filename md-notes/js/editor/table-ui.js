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

  // ── 貼上：Excel/Sheets/CSV 一整片 → 補齊的乾淨 Markdown 表格 ──
  viewer.addEventListener("paste", (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    // 有圖片檔 → 交給貼圖處理器（mode-switch），本處放行。
    if (cd.files && cd.files.length) return;
    if (cd.items && Array.from(cd.items).some((it) => it.kind === "file")) return;

    const html = cd.getData("text/html") || "";
    const plain = cd.getData("text/plain") || "";

    // ★ 只有「整份剪貼簿內容『就是』一個表格」時，本處才接手轉成乾淨 Markdown 表格。
    //   若表格只是混在文字/程式碼/其他區塊之間（例如從 AI 或文件複製一整段含表格的內容），
    //   一律放行給 Milkdown 原生貼上處理整份內容 —— 否則會把表格以外的東西全部丟掉，
    //   這正是「貼上後只剩表格、其他都不見」的根因。
    let grid = null;
    if (/<table[\s>]/i.test(html)) {
      grid = htmlOnlyTableGrid(html);                     // 純單一表格才回傳 grid；混排內容回傳 null → 放行
    } else {
      // 純文字路徑：要求「整份看起來都是格子」——≥2 列，且每個非空列都含 tab（≥2 欄）。
      // 只要夾了任何一行不含 tab 的一般文字，就不當表格，避免丟掉其餘內容。
      const tsv = parseTSV(plain);
      const nonEmpty = tsv.filter((r) => r.length && r.some((c) => c !== ""));
      const allTabular = nonEmpty.length >= 2 && nonEmpty.every((r) => r.length >= 2);
      if (allTabular) grid = tsv;
    }
    if (!grid || !grid.length) return;                   // 非「純表格」→ 走正常貼上（文字/公式/混排內容原封交給 Milkdown）

    // 單一儲存格（1×1）→ 當成一般文字貼上，別包成表格。
    const rows = grid.length;
    const cols = grid.reduce((m, r) => Math.max(m, r.length), 0);
    if (rows < 2 && cols < 2) return;

    // 游標已在表格內 → 交給引擎「填格」（它會補齊欄數），本處放行避免表中插表。
    const inTable = query((v) => isInTable(v.state));
    if (inTable) return;

    e.preventDefault();
    e.stopPropagation();
    run("insertTableMarkdown", { md: gridToMarkdown(grid) });
  }, true); // capture：搶在 ProseMirror 貼上之前
}

export default { init };
