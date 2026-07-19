/**
 * js/editor/table-tools.js
 * ───────────────────────────────────────────────────────────────
 * 責任：浮動「表格工具列」。當游標點進表格時，於表格上方浮現一排按鈕
 *       （＋列／－列／＋欄／－欄／刪表格），讓表格操作像 Excel 一樣直覺。
 * 依賴：core/bus（按鈕只發事件，實際 ProseMirror 操作在 milkdown-editor.js）。
 *
 *   ★ 用 DOM 選取偵測游標是否在 .ProseMirror 內的 <table>，並據此定位工具列；
 *     不需動 Milkdown 內部 plugin。按鈕用 mousedown+preventDefault，避免編輯器失焦。
 */

import bus from "../core/bus.js";

let bar;
const BTNS = [
  { ev: "editor:table-row-add", label: "＋列", tip: "在下方新增一列" },
  { ev: "editor:table-row-del", label: "－列", tip: "刪除游標所在的列" },
  { ev: "editor:table-col-add", label: "＋欄", tip: "在右方新增一欄" },
  { ev: "editor:table-col-del", label: "－欄", tip: "刪除游標所在的欄" },
  { ev: "editor:table-delete", label: "刪表格", tip: "刪除整個表格", danger: true },
];

function currentTable() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  let node = sel.anchorNode;
  if (!node) return null;
  if (node.nodeType === 3) node = node.parentElement;   // 文字節點 → 取父元素
  if (!node || !node.closest) return null;
  if (!node.closest(".ProseMirror")) return null;        // 必須在編輯器內
  return node.closest("table");
}

function place(table) {
  const r = table.getBoundingClientRect();
  bar.style.display = "flex";
  const bh = bar.offsetHeight || 34;
  let top = r.top - bh - 6;
  if (top < 8) top = r.bottom + 6;                       // 上方放不下 → 放表格下方
  bar.style.top = Math.round(top) + "px";
  bar.style.left = Math.round(r.left) + "px";
}

function update() {
  const table = currentTable();
  if (table) place(table);
  else if (bar) bar.style.display = "none";
}

export function init() {
  bar = document.createElement("div");
  bar.className = "table-toolbar";
  bar.style.display = "none";
  bar.innerHTML = BTNS.map((b, i) =>
    `<button class="tt-btn${b.danger ? " tt-danger" : ""}" data-i="${i}" title="${b.tip}">${b.label}</button>`
  ).join("");
  document.body.appendChild(bar);

  bar.addEventListener("mousedown", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    e.preventDefault();                                  // 保住編輯器焦點與游標
    bus.emit(BTNS[+b.dataset.i].ev);
    setTimeout(update, 30);                              // 列/欄數變了 → 重新定位
  });

  document.addEventListener("selectionchange", () => { clearTimeout(init._t); init._t = setTimeout(update, 80); });
  window.addEventListener("scroll", update, true);
  window.addEventListener("resize", update);
  bus.on("note:opened", () => setTimeout(update, 50));
}

export default { init };
