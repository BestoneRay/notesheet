/**
 * js/editor/live-editor.js
 * ───────────────────────────────────────────────────────────────
 * 責任：區塊級即時預覽引擎。管理「哪一塊在編輯、哪些在渲染」。
 * 依賴：editor/blocks, render/block-render, core/state, core/bus
 * 不做：★ 永不從渲染後 DOM 反推 Markdown。唯一真相是 state 的 Markdown 字串。
 *
 *   效能設計（修正打字卡頓 / 建檔當掉）：
 *     - 進入/離開單一區塊時，只重繪「那一塊」，不重建整份 DOM
 *     - 只有「區塊邊界可能改變」時（例如打了 ``` 或 ---）才整份 reparse
 *     - 判斷邊界是否改變：比對編輯前後該塊 parseBlocks 出來的塊數
 */

import bus from "../core/bus.js";
import state from "../core/state.js";
import { parseBlocks, joinBlocks } from "./blocks.js";
import renderBlock from "../render/block-render.js";

let root;
let allBlocks = [];   // 完整區塊（含 frontmatter）—— 併回 Markdown 用這個，才不會弄丟 frontmatter
let blocks = [];       // 正文視圖（不含 frontmatter）—— 畫面渲染用這個
let editingIndex = -1; // 索引是對 blocks（正文）而言

// 從 allBlocks 導出正文視圖
function deriveView() {
  blocks = allBlocks.filter((b) => b.type !== "frontmatter");
  if (blocks.length === 0) blocks = [{ type: "text", src: "" }];
}

// 把正文視圖的變更併回 allBlocks，再組成完整 Markdown 交給 state
function commitToState(origin) {
  // allBlocks = [frontmatter(若有)] + 目前正文 blocks
  const fm = allBlocks.filter((b) => b.type === "frontmatter");
  allBlocks = [...fm, ...blocks];
  state.setMarkdown(joinBlocks(allBlocks), origin);
}

function rebuild() {
  allBlocks = parseBlocks(state.getMarkdown());
  deriveView();
  fullRender();
}

// 整份重繪（只在必要時用：開檔、貼上、區塊邊界改變）
function fullRender() {
  root.innerHTML = "";
  const frag = document.createDocumentFragment();
  blocks.forEach((block, i) => {
    frag.appendChild(i === editingIndex ? makeEditor(block, i) : makeRendered(block, i));
  });
  root.appendChild(frag);

  // 空文件（只有一個空塊）：顯示明顯的「點此開始輸入」提示，點了直接進編輯。
  const isEmpty = blocks.length === 1 && blocks[0].type === "text" && blocks[0].src.trim() === "";
  if (isEmpty) {
    root.firstChild.classList.add("block-placeholder");
    root.firstChild.setAttribute("data-placeholder", "點這裡開始輸入內容…");
  }
}

// 點正文容器的「空白處」（不是任一區塊）→ 進入最後一塊編輯，讓使用者永遠有地方打字。
function attachRootClick() {
  root.addEventListener("click", (e) => {
    if (e.target === root) {
      enterEdit(blocks.length - 1);
    }
  });
}

// 建立「渲染態」區塊元素（含點擊進入編輯）
function makeRendered(block, index) {
  const el = renderBlock(block, index);
  el.addEventListener("click", (e) => {
    // 點連結不進編輯
    if (e.target.tagName === "A") return;
    enterEdit(index);
  });
  return el;
}

// 建立「原始碼態」textarea
function makeEditor(block, index) {
  const ta = document.createElement("textarea");
  ta.className = "block-editor";
  ta.value = block.src;
  ta.dataset.blockIndex = String(index);
  ta.spellcheck = false;
  const autosize = () => { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; };
  ta.addEventListener("input", autosize);
  requestAnimationFrame(autosize);
  ta.addEventListener("blur", () => commitAndExit(index, ta.value));
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); ta.blur(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); ta.blur(); }
  });
  return ta;
}

// 提交編輯內容、離開編輯態。只在區塊邊界改變時才整份重繪。
function commitAndExit(index, newSrc) {
  if (editingIndex !== index) return;
  const oldBlock = blocks[index];
  const changed = oldBlock && oldBlock.src !== newSrc;

  editingIndex = -1;

  if (!changed) {
    // 沒改內容：只把這塊換回渲染態，不動其他
    replaceOneBlock(index, oldBlock);
    return;
  }

  // 內容改了：這塊的新原始碼可能拆成多塊（例如打了 ``` 或 ---）
  const subBlocks = parseBlocks(newSrc);
  if (subBlocks.length === 1) {
    // 邊界沒變：只更新這一塊 + 併回真相，不整份重繪（快）
    blocks[index] = subBlocks[0];
    commitToState("edit");
    replaceOneBlock(index, blocks[index]);
  } else {
    // 邊界變了：把這塊替換成多塊，整份重繪
    blocks.splice(index, 1, ...subBlocks);
    commitToState("edit");
    fullRender();
  }
}

// 只替換 DOM 裡的一個區塊，不動其他（效能關鍵）
function replaceOneBlock(index, block) {
  const old = root.children[index];
  if (!old) { fullRender(); return; }
  root.replaceChild(makeRendered(block, index), old);
}

export function enterEdit(index) {
  if (editingIndex === index) return;
  const prev = editingIndex;
  editingIndex = index;
  // 把上一個編輯塊收回渲染態（若有）
  if (prev >= 0 && root.children[prev] && blocks[prev]) {
    root.replaceChild(makeRendered(blocks[prev], prev), root.children[prev]);
  }
  // 把這塊換成 textarea
  const old = root.children[index];
  if (old) {
    const ed = makeEditor(blocks[index], index);
    root.replaceChild(ed, old);
    ed.focus();
    ed.setSelectionRange(ed.value.length, ed.value.length);
  } else {
    fullRender();
  }
}

export function toggleSource() {
  if (editingIndex >= 0) {
    const ta = root.querySelector("textarea.block-editor");
    if (ta) ta.blur();
  } else {
    enterEdit(0);
  }
}

export function init(container) {
  root = container;
  attachRootClick();
  bus.on("state:changed", ({ origin }) => {
    // 只有「非正文編輯」的外部變更才重繪正文：
    // edit=正文自己改的（已在 commit 內處理）；title/props=只動 frontmatter，不該打斷正文編輯。
    if (origin !== "edit" && origin !== "title" && origin !== "props") rebuild();
  });
  bus.on("note:opened", () => { editingIndex = -1; rebuild(); });
  bus.on("editor:toggle-source", () => toggleSource());
  rebuild();
}

export default { init, enterEdit, toggleSource };
