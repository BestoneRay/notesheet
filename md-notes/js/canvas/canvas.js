/**
 * js/canvas/canvas.js
 * ───────────────────────────────────────────────────────────────
 * 責任：無限畫布心智圖（Obsidian Canvas 風格）：自由拖拉節點、連線、平移縮放。
 * 依賴：core/bus
 * 不做：不碰 Markdown（canvas 存成獨立 .canvas JSON，Obsidian 相容格式）。
 *
 *   ★ 資料格式刻意採 Obsidian .canvas（JSON：nodes[]{id,x,y,width,height,text}、
 *     edges[]{fromNode,toNode}），這樣資料可攜、未來也能被 AI 讀。
 *   ★ 純 DOM + SVG 實作，不引入額外重依賴。
 */

import bus from "../core/bus.js";

let root, world, svgLayer;
let data = { nodes: [], edges: [] };
let view = { x: 0, y: 0, scale: 1 };
let nextId = 1;
let drag = null;       // { id, offsetX, offsetY }
let linkFrom = null;   // 連線起點 node id
let onChange = null;   // 內容變更回呼（供存檔）

const uid = () => "n" + (nextId++);

const SHAPES = ["rect", "rounded", "ellipse", "diamond"];

// 節點文字：非編輯時渲染 Markdown（marked），編輯時顯示原始文字；marked 沒載到就退回純文字。
function renderNodeText(body, node) {
  if (globalThis.marked && globalThis.marked.parse && node.text) {
    try { body.innerHTML = globalThis.marked.parse(node.text); return; } catch {}
  }
  body.textContent = node.text || "";
}

// 延遲載入 marked（首次開畫布才載）；載好後重畫，讓既有節點套用 Markdown 渲染。
function loadMarked() {
  if (globalThis.marked || document.getElementById("marked-script")) return;
  const s = document.createElement("script");
  s.id = "marked-script";
  s.src = "./vendor/marked.umd.js";
  s.onload = () => { if (world) redraw(); };
  document.head.appendChild(s);
}

function applyView() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
}

function nodeEl(node) {
  const el = document.createElement("div");
  el.className = "canvas-node shape-" + (node.shape || "rect");
  el.dataset.id = node.id;
  el.style.left = node.x + "px";
  el.style.top = node.y + "px";
  el.style.width = (node.width || 180) + "px";
  if (node.height) el.style.height = node.height + "px";
  el.style.minHeight = (node.height || 60) + "px";

  const body = document.createElement("div");
  body.className = "canvas-node-text";
  body.contentEditable = "true";
  renderNodeText(body, node);                                   // 預設顯示渲染後的 Markdown
  body.addEventListener("focus", () => { body.textContent = node.text || ""; });  // 進編輯 → 原始文字
  body.addEventListener("input", () => { node.text = body.textContent; markChanged(); });
  body.addEventListener("blur", () => { node.text = body.textContent; renderNodeText(body, node); markChanged(); });
  body.addEventListener("mousedown", (e) => e.stopPropagation());  // 編輯文字時不拖動
  el.appendChild(body);

  // 形狀切換鈕（點一下換下一個形狀）
  const shapeBtn = document.createElement("div");
  shapeBtn.className = "canvas-shape-btn";
  shapeBtn.title = "切換形狀（方/圓角/橢圓/菱形）";
  shapeBtn.textContent = "◇";
  shapeBtn.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    const i = SHAPES.indexOf(node.shape || "rect");
    node.shape = SHAPES[(i + 1) % SHAPES.length];
    el.className = "canvas-node shape-" + node.shape;
    markChanged();
  });
  el.appendChild(shapeBtn);

  // 連線把手
  const port = document.createElement("div");
  port.className = "canvas-port";
  port.title = "拖此圓點到另一節點建立連線";
  port.addEventListener("mousedown", (e) => { e.stopPropagation(); linkFrom = node.id; });
  el.appendChild(port);

  // 縮放把手（右下角）
  const rz = document.createElement("div");
  rz.className = "canvas-resize";
  rz.title = "拖曳調整大小";
  rz.addEventListener("mousedown", (e) => {
    e.stopPropagation();
    drag = { resize: true, id: node.id, startW: node.width || 180, startH: node.height || 60, startX: e.clientX, startY: e.clientY };
  });
  el.appendChild(rz);

  // 拖動節點（點在把手/文字上不拖動）
  el.addEventListener("mousedown", (e) => {
    if (e.target === body || e.target === shapeBtn || e.target === port || e.target === rz) return;
    const r = el.getBoundingClientRect();
    drag = { id: node.id, offsetX: (e.clientX - r.left) / view.scale, offsetY: (e.clientY - r.top) / view.scale };
  });

  // 放開連線
  el.addEventListener("mouseup", () => {
    if (linkFrom && linkFrom !== node.id) {
      data.edges.push({ id: uid(), fromNode: linkFrom, toNode: node.id });
      markChanged(); redraw();
    }
    linkFrom = null;
  });

  return el;
}

function drawEdges() {
  svgLayer.innerHTML = "";
  const byId = Object.fromEntries(data.nodes.map((n) => [n.id, n]));
  for (const e of data.edges) {
    const a = byId[e.fromNode], b = byId[e.toNode];
    if (!a || !b) continue;
    const x1 = a.x + (a.width || 180) / 2, y1 = a.y + (a.height || 60) / 2;
    const x2 = b.x + (b.width || 180) / 2, y2 = b.y + (b.height || 60) / 2;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", x1); line.setAttribute("y1", y1);
    line.setAttribute("x2", x2); line.setAttribute("y2", y2);
    line.setAttribute("class", "canvas-edge");
    svgLayer.appendChild(line);
  }
}

function redraw() {
  // 重畫節點
  [...world.querySelectorAll(".canvas-node")].forEach((n) => n.remove());
  drawEdges();
  data.nodes.forEach((n) => world.appendChild(nodeEl(n)));
}

function markChanged() { if (onChange) onChange(getData()); }

export function addNode(x = 100, y = 100, text = "新節點") {
  const node = { id: uid(), x, y, width: 180, height: 60, text, shape: "rect" };
  data.nodes.push(node);
  markChanged(); redraw();
  return node;
}

export function getData() { return JSON.parse(JSON.stringify(data)); }

export function setData(json) {
  data = json && json.nodes ? json : { nodes: [], edges: [] };
  // 更新 nextId 避免撞號
  const nums = data.nodes.concat(data.edges).map((o) => parseInt(String(o.id).replace(/\D/g, ""), 10)).filter(Boolean);
  nextId = (nums.length ? Math.max(...nums) : 0) + 1;
  redraw();
}

export function init(container, changeCallback) {
  root = container;
  onChange = changeCallback;
  root.classList.add("canvas-root");
  root.innerHTML = `<div class="canvas-world"><svg class="canvas-svg"></svg></div>`;
  world = root.querySelector(".canvas-world");
  svgLayer = root.querySelector(".canvas-svg");
  applyView();

  // 平移（拖空白處）
  root.addEventListener("mousedown", (e) => {
    if (e.target === root || e.target === world || e.target === svgLayer) {
      drag = { pan: true, startX: e.clientX - view.x, startY: e.clientY - view.y };
    }
  });
  window.addEventListener("mousemove", (e) => {
    if (!drag) return;
    if (drag.pan) { view.x = e.clientX - drag.startX; view.y = e.clientY - drag.startY; applyView(); return; }
    if (drag.resize) {                                          // 縮放節點
      const node = data.nodes.find((n) => n.id === drag.id);
      if (node) {
        node.width = Math.max(80, drag.startW + (e.clientX - drag.startX) / view.scale);
        node.height = Math.max(40, drag.startH + (e.clientY - drag.startY) / view.scale);
        const el = world.querySelector(`.canvas-node[data-id="${node.id}"]`);
        if (el) { el.style.width = node.width + "px"; el.style.height = node.height + "px"; }
        drawEdges();
      }
      return;
    }
    const node = data.nodes.find((n) => n.id === drag.id);
    if (node) {
      const rect = root.getBoundingClientRect();
      node.x = (e.clientX - rect.left - view.x) / view.scale - drag.offsetX;
      node.y = (e.clientY - rect.top - view.y) / view.scale - drag.offsetY;
      const el = world.querySelector(`.canvas-node[data-id="${node.id}"]`);
      if (el) { el.style.left = node.x + "px"; el.style.top = node.y + "px"; }
      drawEdges();
    }
  });
  window.addEventListener("mouseup", () => { if (drag && !drag.pan) markChanged(); drag = null; });

  loadMarked();   // 載入 Markdown 渲染器（節點文字用）

  // 縮放（滾輪）
  root.addEventListener("wheel", (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1.1 : 0.9;
    view.scale = Math.min(3, Math.max(0.2, view.scale * delta));
    applyView();
  }, { passive: false });

  // 雙擊空白處新增節點
  root.addEventListener("dblclick", (e) => {
    if (e.target === root || e.target === world || e.target === svgLayer) {
      const rect = root.getBoundingClientRect();
      addNode((e.clientX - rect.left - view.x) / view.scale, (e.clientY - rect.top - view.y) / view.scale);
    }
  });
}

export default { init, addNode, getData, setData };
