/**
 * js/ui/sidebar.js
 * ───────────────────────────────────────────────────────────────
 * 責任：資料夾樹。瀏覽、開檔、展開/收合、複選；每列的動作收在「⋯」選單裡
 *       （新增筆記/子資料夾/改名/刪除），列本體只負責點擊開檔或展開，避免動作鈕蓋住名稱。
 * 不做：不直接讀寫檔案，只發事件（實際 I/O 由 main 接 storage）。
 *
 *   ★ 為什麼用「⋯」選單：先前 4 顆動作鈕平鋪在列上，會蓋住資料夾名稱、連展開/折疊都點不到。
 *   ★ 複選：Ctrl/⌘＋點列 = 加入/移出選取（不開檔）；Delete 鍵 = 刪除選取（先確認、軟刪除可復原）。
 *   ★ 名稱一律 textContent 填入，杜絕注入。不用 prompt/confirm（瀏覽器會封鎖連續對話框）。
 */

import bus from "../core/bus.js";
import { dropZone, planTreeDrop, moveInList, collectMoveTargets } from "./tree-drop.js";

let el;
let tree = { folders: [], files: [] };
let active = null;                 // 目前開啟的筆記
const expanded = new Set();
const selected = new Set();        // 複選的路徑
const kindOf = new Map();          // path -> "folder" | "note"
let pending = null;                // { mode:"create"|"rename"|"delete"|"batch-delete", ... }
let menu = null;                   // { path, kind, x, y }
let docClose = null;               // 選單的 outside-click 監聽
let dragPath = null;               // 拖曳中的項目路徑（同層重排用）

// ── 圖示（內嵌 SVG，離線、用 currentColor 跟著主題走）──
//   ★ BUG-027：原本資料夾與筆記除了一個三角形之外長得一模一樣，
//     使用者回報「很難分辨誰是資料夾誰是筆記還有他們的分支關係」。
const ICON = {
  folderClosed: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M1.75 4.25a1 1 0 0 1 1-1h3.1l1.2 1.5h6.2a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-10.5a1 1 0 0 1-1-1z"/></svg>`,
  folderOpen: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M1.75 12.25v-8a1 1 0 0 1 1-1h3.1l1.2 1.5h6.2a1 1 0 0 1 1 1v1"/><path d="M1.75 12.25 3.4 6.9h11.1l-1.65 5.35z"/></svg>`,
  note: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M3.25 2.25h6l3.5 3.5v8a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5v-11a.5.5 0 0 1 .5-.5z"/><path d="M9.25 2.25v3.5h3.5"/></svg>`,
  canvas: `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="4" cy="4" r="1.8"/><circle cx="12" cy="5" r="1.8"/><circle cx="6" cy="12" r="1.8"/><path d="M5.6 4.4l4.7.3M5.1 5.6l.7 4.7"/></svg>`,
};

const enc = encodeURIComponent;
const dec = decodeURIComponent;
const baseName = (p) => p.split("/").pop();
const parentOf = (p) => { const a = p.split("/"); a.pop(); return a.join("/"); };

function indexTree(node) {
  for (const f of node.folders) { kindOf.set(f.path, "folder"); indexTree(f); }
  for (const file of node.files) kindOf.set(file.path, "note");
}

// ── 自訂排序（存 localStorage，不動 .md 檔；key = 上層路徑，值 = 子項名稱順序）──
const ORDER_KEY = "md-notes:treeOrder";
let orderStore = {};
function loadOrder() { try { orderStore = JSON.parse(localStorage.getItem(ORDER_KEY)) || {}; } catch { orderStore = {}; } }
function saveOrder() { try { localStorage.setItem(ORDER_KEY, JSON.stringify(orderStore)); } catch {} }

// 找到某路徑對應的節點（"" = 根）
function findNode(path) {
  if (!path) return tree;
  let node = tree;
  for (const seg of path.split("/")) {
    const f = node.folders.find((x) => x.name === seg);
    if (!f) return null;
    node = f;
  }
  return node;
}
// 該層子項（資料夾+檔案混合）依自訂順序排序，未排序過的落在後面照字母序
function sortedChildren(node) {
  const order = orderStore[node.path || ""] || [];
  const idx = (name) => { const i = order.indexOf(name); return i === -1 ? Infinity : i; };
  const items = [
    ...node.folders.map((f) => ({ kind: "folder", item: f, name: f.name })),
    ...node.files.map((f) => ({ kind: "file", item: f, name: f.name })),
  ];
  items.sort((a, b) => { const d = idx(a.name) - idx(b.name); return d !== 0 ? d : a.name.localeCompare(b.name, "zh-Hant"); });
  return items;
}

function moreBtn(pathEnc, kind) {
  return `<button class="tree-more" title="更多動作" data-action="menu" data-kind="${kind}" data-path="${pathEnc}">⋯</button>`;
}

const INDENT = 16;   // 每一層的縮排寬度（導引線也照這個間距畫）

function folderRow(folder, depth) {
  const open = expanded.has(folder.path);
  const pad = 6 + depth * INDENT;
  const p = enc(folder.path);
  const sel = selected.has(folder.path) ? " selected" : "";
  const n = (folder.folders.length || 0) + (folder.files.length || 0);
  return (
    `<div class="tree-row tree-folder${sel}" draggable="true" style="--depth:${depth}; padding-left:${pad}px" data-action="toggle" data-kind="folder" data-path="${p}">` +
      `<span class="tree-tri">${open ? "▾" : "▸"}</span>` +
      `<span class="tree-icon tree-icon-folder">${open ? ICON.folderOpen : ICON.folderClosed}</span>` +
      `<span class="tree-name tree-folder-name"></span>` +
      `<span class="tree-count">${n}</span>` +
      moreBtn(p, "folder") +
    `</div>`
  );
}

function fileRow(file, depth) {
  const pad = 6 + depth * INDENT + 14;    // 多空出三角形那一格，與資料夾名稱對齊
  const p = enc(file.path);
  const isActive = file.path === active;
  const sel = selected.has(file.path) ? " selected" : "";
  const isCanvas = file.type === "canvas";
  return (
    `<div class="tree-row tree-file${isActive ? " active" : ""}${sel}" draggable="true" style="--depth:${depth}; padding-left:${pad}px" data-action="open" data-kind="note" data-path="${p}">` +
      `<span class="tree-icon tree-icon-${isCanvas ? "canvas" : "note"}" title="${isCanvas ? "心智圖畫布" : "筆記"}">${isCanvas ? ICON.canvas : ICON.note}</span>` +
      `<span class="tree-name tree-file-name"></span>` +
      moreBtn(p, "note") +
    `</div>`
  );
}

function nodeHTML(node, depth) {
  let html = "";
  for (const c of sortedChildren(node)) {
    if (c.kind === "folder") {
      html += folderRow(c.item, depth);
      if (expanded.has(c.item.path)) html += nodeHTML(c.item, depth + 1);
    } else {
      html += fileRow(c.item, depth);
    }
  }
  return html;
}

function barHTML() {
  if (!pending) return "";
  if (pending.mode === "delete" || pending.mode === "batch-delete") {
    return (
      `<div class="tree-input-bar tree-danger-bar">` +
        `<span class="tree-input-label tree-del-label"></span>` +
        `<div class="tree-input-row">` +
          `<button class="tree-act tree-act-danger" data-action="confirm">刪除</button>` +
          `<button class="tree-act" data-action="cancel">取消</button>` +
        `</div>` +
      `</div>`
    );
  }
  return (
    `<div class="tree-input-bar">` +
      `<span class="tree-input-label"></span>` +
      `<div class="tree-input-row">` +
        `<input class="tree-input" type="text" placeholder="輸入名稱後按 Enter" spellcheck="false">` +
        `<button class="tree-act" data-action="confirm">${pending.mode === "rename" ? "確定" : "建立"}</button>` +
        `<button class="tree-act" data-action="cancel">取消</button>` +
      `</div>` +
      `<span class="tree-input-preview"></span>` +
    `</div>`
  );
}

function menuHTML() {
  if (!menu) return "";
  const p = enc(menu.path);
  let items = "";
  if (menu.kind === "folder") {
    items += `<button class="menu-item" data-action="m-new-note" data-path="${p}">新增筆記</button>`;
    items += `<button class="menu-item" data-action="m-new-folder" data-path="${p}">新增子資料夾</button>`;
    items += `<button class="menu-item" data-action="m-new-canvas" data-path="${p}">新增畫布</button>`;
  }
  // ★ BUG-025：拖曳雖然做得到，但沒有看得見的入口。這裡補上明確的選項。
  items += `<div class="menu-sep"></div>`;
  items += `<button class="menu-item" data-action="m-up" data-path="${p}">↑ 上移</button>`;
  items += `<button class="menu-item" data-action="m-down" data-path="${p}">↓ 下移</button>`;
  items += `<button class="menu-item" data-action="m-move" data-kind="${menu.kind}" data-path="${p}">→ 移到資料夾…</button>`;
  items += `<div class="menu-sep"></div>`;
  items += `<button class="menu-item" data-action="m-rename" data-kind="${menu.kind}" data-path="${p}">改名</button>`;
  items += `<button class="menu-item menu-item-danger" data-action="m-delete" data-kind="${menu.kind}" data-path="${p}">刪除</button>`;

  // 第二層：選要搬去哪個資料夾
  if (menu.mode === "move") {
    const targets = collectMoveTargets(tree, menu.path);
    items = `<div class="menu-title">移到哪個資料夾？</div>`;
    if (!targets.length) items += `<div class="menu-empty">沒有其他資料夾可以搬</div>`;
    else items += targets.map((t) =>
      `<button class="menu-item" data-action="m-move-to" data-path="${p}" data-target="${enc(t.path)}"></button>`).join("");
    items += `<div class="menu-sep"></div><button class="menu-item" data-action="m-move-cancel" data-path="${p}">取消</button>`;
    return `<div class="tree-menu tree-menu-scroll" id="tree-menu" style="top:${menu.y}px; left:${menu.x}px">${items}</div>`;
  }
  return `<div class="tree-menu" id="tree-menu" style="top:${menu.y}px; left:${menu.x}px">${items}</div>`;
}

function labelText() {
  if (!pending) return "";
  const noun = pending.type === "folder" ? "資料夾" : pending.type === "canvas" ? "畫布" : "筆記";
  if (pending.mode === "create") return `新增${noun}` + (pending.parent ? `於「${pending.parent}」` : "（根目錄）");
  if (pending.mode === "rename") return `重新命名${noun}「${baseName(pending.path)}」`;
  return "";
}

function updatePreview() {
  if (!el || !pending || pending.mode !== "create" && pending.mode !== "rename") return;
  const prev = el.querySelector(".tree-input-preview");
  if (!prev) return;
  const raw = (pending.value || "").trim().replace(/^\/+|\/+$/g, "");
  if (!raw) { prev.textContent = ""; return; }
  let leaf = raw;
  if (pending.type === "note" && !leaf.endsWith(".md")) leaf += ".md";
  else if (pending.type === "canvas" && !leaf.endsWith(".canvas")) leaf += ".canvas";
  const base = pending.mode === "create" ? (pending.parent || "") : parentOf(pending.path);
  const full = base ? `${base}/${leaf}` : leaf;
  prev.textContent = (pending.mode === "rename" ? "改為：" : "將建立：") + full;
}

function render() {
  if (!el) return;
  const header =
    `<div class="tree-header">` +
      `<button class="tree-act" data-action="new-note" data-path="" title="在根目錄新增筆記">＋筆記</button>` +
      `<button class="tree-act" data-action="new-folder" data-path="" title="在根目錄新增資料夾">＋資料夾</button>` +
      `<button class="tree-act" data-action="new-canvas" data-path="" title="在根目錄新增心智圖畫布">＋畫布</button>` +
    `</div>`;

  const emptyTree = tree.folders.length === 0 && tree.files.length === 0;
  const body = emptyTree
    ? `<p class="sidebar-empty">尚無筆記。用上方「＋筆記／＋資料夾」建立，或把 .md 放進所選資料夾。</p>`
    : `<div class="tree-body">${nodeHTML(tree, 0)}</div>`;

  el.innerHTML = header + barHTML() + body + menuHTML();

  if (pending && pending.mode !== "delete" && pending.mode !== "batch-delete") {
    const lab = el.querySelector(".tree-input-label");
    if (lab) lab.textContent = labelText();
  }
  const dlab = el.querySelector(".tree-del-label");
  if (dlab && pending) {
    if (pending.mode === "batch-delete") dlab.textContent = `確定刪除選取的 ${pending.paths.length} 項？會移到 .trash，可從那裡復原。`;
    else { const noun = pending.type === "folder" ? "資料夾" : "筆記"; dlab.textContent = `確定刪除${noun}「${baseName(pending.path)}」？會移到 .trash，可從那裡復原。`; }
  }
  el.querySelectorAll(".tree-folder-name").forEach((n) => { n.textContent = baseName(dec(n.closest(".tree-row").dataset.path)); });
  el.querySelectorAll(".tree-file-name").forEach((n) => { n.textContent = baseName(dec(n.closest(".tree-row").dataset.path)); });
  if (menu && menu.mode === "move") {
    const targets = collectMoveTargets(tree, menu.path);
    el.querySelectorAll('[data-action="m-move-to"]').forEach((btn, i) => {
      if (targets[i]) btn.textContent = targets[i].label;      // textContent 填入，杜絕注入
    });
  }

  if (pending && (pending.mode === "create" || pending.mode === "rename")) {
    const input = el.querySelector(".tree-input");
    if (input) {
      input.value = pending.value || "";
      input.focus();
      const k = input.value.length;
      try { input.setSelectionRange(k, k); } catch {}
    }
    updatePreview();
  }
}

// ── 就地操作 ──
function startCreate(type, parent) { closeMenu(); pending = { mode: "create", type, parent: parent || "", value: "" }; render(); }
function startRename(kind, path) { closeMenu(); pending = { mode: "rename", type: kind, path, value: baseName(path) }; render(); }
function startDelete(kind, path) { closeMenu(); pending = { mode: "delete", type: kind, path }; render(); }
function startBatchDelete(paths) { closeMenu(); pending = { mode: "batch-delete", paths: [...paths] }; render(); }
function cancel() { pending = null; render(); }

function confirm() {
  if (!pending) return;
  const cur = pending;
  if (cur.mode === "batch-delete") {
    pending = null;
    const items = cur.paths.map((p) => ({ path: p, kind: kindOf.get(p) || "note" }));
    selected.clear(); render();
    bus.emit("items:delete", { items });
    return;
  }
  if (cur.mode === "delete") {
    pending = null; render();
    bus.emit(cur.type === "folder" ? "folder:delete" : "note:delete", { path: cur.path });
    return;
  }
  const input = el.querySelector(".tree-input");
  const name = (input ? input.value : "").trim().replace(/^\/+|\/+$/g, "");
  pending = null; render();
  if (!name) return;
  if (cur.mode === "create") {
    if (cur.type === "folder") bus.emit("folder:create", { parent: cur.parent, name });
    else if (cur.type === "canvas") bus.emit("canvas:create", { parent: cur.parent, name });
    else bus.emit("note:create", { parent: cur.parent, name });
  } else bus.emit(cur.type === "folder" ? "folder:rename" : "note:rename", { path: cur.path, name });
}

// ── ⋯ 選單 ──
function openMenu(path, kind, btn) {
  const r = btn.getBoundingClientRect();
  menu = { path, kind, mode: null, x: Math.round(r.right - 170), y: Math.round(r.bottom + 2) };
  if (menu.x < 8) menu.x = 8;
  render();
  docClose = (e) => { if (!e.target.closest || !e.target.closest("#tree-menu")) closeMenu(); };
  setTimeout(() => document.addEventListener("mousedown", docClose), 0);
}
function closeMenu() {
  if (docClose) { document.removeEventListener("mousedown", docClose); docClose = null; }
  if (menu) { menu = null; render(); }
}

// ── 複選 ──
function toggleSelect(path) {
  if (selected.has(path)) selected.delete(path); else selected.add(path);
  if (el) el.focus();
  render();
}
function selectOnly(path) { selected.clear(); if (path) selected.add(path); }

// ── 拖曳重排（同一層內；順序存 localStorage，不動 .md）──
function clearDropMark() {
  if (el) el.querySelectorAll(".drop-above,.drop-below,.drop-inside")
            .forEach((n) => n.classList.remove("drop-above", "drop-below", "drop-inside"));
}

// 從一次拖曳事件算出「動作計畫」。判斷邏輯全在 tree-drop.js（純函式、有測試）。
function planFromEvent(e, row) {
  const path = dec(row.dataset.path);
  const kind = kindOf.get(path) || (row.classList.contains("tree-folder") ? "folder" : "note");
  const r = row.getBoundingClientRect();
  const zone = dropZone(r.height ? (e.clientY - r.top) / r.height : 0.5, kind === "folder");
  return { plan: planTreeDrop({ dragPath: dragPath, targetPath: path, targetKind: kind, zone }), path };
}
function reorder(fromPath, toPath, below) {
  const parent = parentOf(fromPath);
  const node = findNode(parent);
  if (!node) return;
  const names = sortedChildren(node).map((c) => c.name);
  const fromName = baseName(fromPath), toName = baseName(toPath);
  const fi = names.indexOf(fromName);
  if (fi === -1) return;
  names.splice(fi, 1);
  let ti = names.indexOf(toName);
  if (ti === -1) return;
  if (below) ti += 1;
  names.splice(ti, 0, fromName);
  orderStore[parent] = names;
  saveOrder();
  render();
}

// 同層上移／下移一格。順序存 localStorage，不動 .md 檔（與拖曳排序同一套）。
function nudge(path, dir) {
  const parent = parentOf(path);
  const node = findNode(parent);
  if (!node) return;
  const names = sortedChildren(node).map((c) => c.name);
  const next = moveInList(names, baseName(path), dir);
  if (!next) { bus.emit("toast", { msg: dir < 0 ? "已經在最上面了" : "已經在最下面了" }); return; }
  orderStore[parent] = next;
  saveOrder();
  closeMenu();
  render();
}

export function setTree(t) {
  tree = t || { folders: [], files: [] };
  kindOf.clear(); indexTree(tree);
  for (const p of [...selected]) if (!kindOf.has(p)) selected.delete(p);   // 清掉已不存在的選取
  render();
}

export function setActive(path) {
  active = path || null;
  if (active) {
    const parts = active.split("/"); parts.pop();
    let acc = "";
    for (const seg of parts) { acc = acc ? `${acc}/${seg}` : seg; expanded.add(acc); }
  }
  render();
}

export function init() {
  el = document.getElementById("note-list");
  el.setAttribute("tabindex", "-1");
  loadOrder();

  // 拖曳重排（僅同一層；跨層不處理，避免和「移動」混淆）
  el.addEventListener("dragstart", (e) => {
    const row = e.target.closest(".tree-row");
    if (!row) return;
    dragPath = dec(row.dataset.path);
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", dragPath); } catch {}
  });
  el.addEventListener("dragover", (e) => {
    if (!dragPath) return;
    clearDropMark();
    const row = e.target.closest(".tree-row");
    if (!row) return;
    const { plan } = planFromEvent(e, row);
    if (plan.action === "none") return;          // 不給放：不 preventDefault，游標會顯示禁止
    e.preventDefault();
    if (plan.action === "move") row.classList.add("drop-inside");
    else row.classList.add(plan.below ? "drop-below" : "drop-above");
  });
  el.addEventListener("drop", (e) => {
    if (!dragPath) { clearDropMark(); return; }
    const row = e.target.closest(".tree-row");
    clearDropMark();
    if (row) {
      const { plan } = planFromEvent(e, row);
      if (plan.action === "reorder") {
        e.preventDefault();
        reorder(dragPath, dec(row.dataset.path), plan.below);
      } else if (plan.action === "move") {
        // ★ 搬移交給 main.js 走 fs-ops：先複製到新位置＋讀回驗證，確認無誤才移除舊的。
        e.preventDefault();
        bus.emit("item:move", { path: dragPath, newPath: plan.newPath, kind: kindOf.get(dragPath) || "note" });
      }
    }
    dragPath = null;
  });
  el.addEventListener("dragend", () => { clearDropMark(); dragPath = null; });

  el.addEventListener("click", (e) => {
    const t = e.target.closest("[data-action]");
    if (!t) return;
    const action = t.dataset.action;
    const path = dec(t.dataset.path || "");
    const kind = t.dataset.kind || "note";

    // Ctrl/⌘＋點列 → 複選（不開檔、不展開）
    if ((action === "open" || action === "toggle") && (e.ctrlKey || e.metaKey)) {
      toggleSelect(path); return;
    }

    if (action === "open") { selectOnly(path); bus.emit("note:open", path); }
    else if (action === "toggle") { selectOnly(path); if (expanded.has(path)) expanded.delete(path); else expanded.add(path); render(); }
    else if (action === "menu") { menu && menu.path === path ? closeMenu() : openMenu(path, kind, t); }
    else if (action === "new-note") startCreate("note", path);
    else if (action === "new-folder") startCreate("folder", path);
    else if (action === "new-canvas") startCreate("canvas", path);
    else if (action === "m-new-note") startCreate("note", path);
    else if (action === "m-new-folder") startCreate("folder", path);
    else if (action === "m-new-canvas") startCreate("canvas", path);
    else if (action === "m-up") nudge(path, -1);
    else if (action === "m-down") nudge(path, 1);
    else if (action === "m-move") { menu = { ...menu, mode: "move" }; render(); }
    else if (action === "m-move-cancel") { menu = { ...menu, mode: null }; render(); }
    else if (action === "m-move-to") {
      const target = dec(t.dataset.target || "");
      const leaf = baseName(path);
      const newPath = target ? `${target}/${leaf}` : leaf;
      closeMenu();
      bus.emit("item:move", { path, newPath, kind: kindOf.get(path) || "note" });
    }
    else if (action === "m-rename") startRename(kind, path);
    else if (action === "m-delete") startDelete(kind, path);
    else if (action === "confirm") confirm();
    else if (action === "cancel") cancel();
  });

  el.addEventListener("input", (e) => {
    if (pending && e.target.classList && e.target.classList.contains("tree-input")) {
      pending.value = e.target.value; updatePreview();
    }
  });
  el.addEventListener("keydown", (e) => {
    if (e.target.classList && e.target.classList.contains("tree-input")) {
      if (e.key === "Enter") { e.preventDefault(); confirm(); }
      else if (e.key === "Escape") { e.preventDefault(); cancel(); }
      return;
    }
    // Delete/Backspace 刪除選取（僅在側邊欄有焦點時；不影響編輯器打字）
    if ((e.key === "Delete" || e.key === "Backspace") && selected.size > 0 && !pending) {
      e.preventDefault();
      startBatchDelete(selected);
    }
  });

  bus.on("vault:tree", ({ tree: t }) => setTree(t));
  bus.on("note:opened", ({ name }) => setActive(name));
  bus.on("note:new", ({ parent } = {}) => startCreate("note", parent || ""));
  bus.on("folder:new", ({ parent } = {}) => startCreate("folder", parent || ""));
  bus.on("canvas:new", ({ parent } = {}) => startCreate("canvas", parent || ""));
  render();
}

export default { init, setTree, setActive };
