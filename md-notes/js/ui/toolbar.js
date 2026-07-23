/**
 * js/ui/toolbar.js
 * ───────────────────────────────────────────────────────────────
 * 責任：工具列按鈕。每顆按鈕帶 data-tip-* 供 tooltip 顯示名稱/快捷鍵/簡介。
 * 依賴：core/bus, core/state, ui/shortcuts（查快捷鍵字串）
 * 不做：不直接呼叫 storage / canvas，只發事件。
 */

import bus from "../core/bus.js";
import state from "../core/state.js";
import { keyFor } from "./shortcuts.js";

let el;

// 內嵌 SVG 圖示（離線、用 currentColor 跟隨主題）。viewBox 24，線條風格。
const ICONS = {
  folder: `<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>`,
  newnote: `<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10z"/><path d="M13 3v7h7"/><path d="M12 12v5M9.5 14.5h5"/>`,
  save: `<path d="M5 3h11l3 3v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M8 3v5h7V3"/><path d="M8 21v-6h8v6"/>`,
  table: `<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>`,
  tasklist: `<path d="M4 6.5l1.8 1.8L9 5"/><path d="M4 13.5l1.8 1.8L9 12"/><path d="M12 7h8M12 14h8M12 20h5"/>`,
  canvas: `<circle cx="6" cy="6" r="2.4"/><circle cx="18" cy="7" r="2.4"/><circle cx="9" cy="18" r="2.4"/><path d="M8.3 6.7l7.4 .3M7.6 8.2l1.1 7.5"/>`,
  source: `<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>`,
  shot: `<path d="M4 8h3l2-2h6l2 2h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.4"/>`,
  help: `<circle cx="12" cy="12" r="9"/><path d="M9.6 9.6a2.5 2.5 0 0 1 4.5 1.5c0 1.6-2 2-2 3.4"/><circle cx="12" cy="17" r="0.7" fill="currentColor" stroke="none"/>`,
};
function svg(name) {
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

// 產生一顆帶 tooltip 的圖示按鈕（label 只用於 tooltip / 無障礙，不顯示文字）
function button(id, label, event, desc, icon) {
  const key = keyFor(event);
  return (
    `<button id="${id}" class="tool-btn" aria-label="${label}" ` +
    `data-tip-name="${label}" data-tip-key="${key}" data-tip-desc="${desc}">` +
    `${svg(icon)}</button>`
  );
}

function render() {
  el.innerHTML =
    button("btn-folder", "選擇資料夾", "vault:pick", "指定存放筆記的資料夾", "folder") +
    button("btn-new", "新增筆記", "note:new", "建立一則新的 .md 筆記", "newnote") +
    button("btn-save", "存檔", "note:save", "把目前筆記寫入磁碟（會先備份舊版到 .trash）", "save") +
    button("btn-table", "表格", "editor:insert-table", "在游標處插入一個表格", "table") +
    button("btn-tasklist", "待辦清單", "editor:list-task", "把游標這一段變成待辦清單；再按一次變回一般清單。中英輸入法模式都能用", "tasklist") +
    button("btn-canvas", "心智圖", "canvas:new", "新增一個心智圖畫布（現有畫布可從左側清單直接開啟）", "canvas") +
    button("btn-source", "原始碼", "source:toggle", "檢視 / 編輯整篇 Markdown 原始碼", "source") +
    button("btn-shot", "截圖", "note:screenshot", "把目前筆記畫面存成 PNG 圖片", "shot") +
    button("btn-help", "說明", "help:open", "查看功能與快捷鍵說明", "help") +
    `<span id="tool-status" class="tool-status"></span>`;

  el.querySelector("#btn-folder").onclick = () => bus.emit("vault:pick");
  el.querySelector("#btn-new").onclick = () => bus.emit("note:new");
  el.querySelector("#btn-save").onclick = () => bus.emit("note:save");
  el.querySelector("#btn-table").onclick = () => bus.emit("editor:insert-table");
  el.querySelector("#btn-tasklist").onclick = () => bus.emit("editor:list-task");
  el.querySelector("#btn-canvas").onclick = () => bus.emit("canvas:new");
  el.querySelector("#btn-source").onclick = () => bus.emit("source:toggle");
  el.querySelector("#btn-shot").onclick = () => bus.emit("note:screenshot");
  el.querySelector("#btn-help").onclick = () => bus.emit("help:open");
}

function status(text) {
  const s = el.querySelector("#tool-status");
  if (s) s.textContent = text;
}

export function init() {
  el = document.getElementById("toolbar");
  render();
  bus.on("state:changed", () => status(state.isDirty() ? "● 未儲存" : ""));
  bus.on("state:saved", () => status("已儲存"));
  bus.on("toast", ({ msg }) => status(msg));
}

export default { init };
