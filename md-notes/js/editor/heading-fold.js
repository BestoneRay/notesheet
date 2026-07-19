/**
 * js/editor/heading-fold.js
 * ───────────────────────────────────────────────────────────────
 * 責任：Obsidian 式標題收合。點標題左側折疊鈕，即隱藏「該標題之後、直到下一個
 *       同級或更高級標題之前」的所有內容（含子標題），再點一次展開。
 * 依賴：core/bus。
 *
 *   ★ 純顯示層：只對 .ProseMirror 內元素設 display:none，不改文件內容；折疊鈕用
 *     CSS ::before 顯示三角形（本身無文字），所以不會被 Milkdown 序列化進 .md。
 *   ★ ProseMirror 重繪會移除注入的鈕、重置顯示 → 用 MutationObserver 補回並重套；
 *     重套時先斷開 observer，避免自己觸發自己。
 *   ★ 折疊狀態以「層級＋標題文字」為簽名記憶，重繪後仍能還原（同名同級標題會共享狀態，屬已知取捨）。
 */

import bus from "../core/bus.js";

let pm = null, observer = null;
const folded = new Set();                       // 折疊中的標題簽名

const isHeading = (el) => el && /^H[1-6]$/.test(el.tagName);
const levelOf = (el) => +el.tagName.slice(1);   // H2 → 2
// 標題純文字（折疊鈕無文字，不影響）
const sigOf = (el) => levelOf(el) + ":" + (el.textContent || "").trim();

// 折疊/展開：隱藏或顯示該標題之後、到下一同級或更高級標題前的兄弟
function applyFold(h, doFold) {
  const lvl = levelOf(h);
  let n = h.nextElementSibling;
  while (n) {
    if (isHeading(n) && levelOf(n) <= lvl) break;
    n.style.display = doFold ? "none" : "";
    n = n.nextElementSibling;
  }
}

function toggle(h) {
  const s = sigOf(h);
  if (folded.has(s)) { folded.delete(s); h.classList.remove("folded"); applyFold(h, false); }
  else { folded.add(s); h.classList.add("folded"); applyFold(h, true); }
}

function reapplyAll() {
  if (!pm) return;
  if (observer) observer.disconnect();          // 不讓自己的 DOM 變動觸發自己
  try {
    pm.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach((h) => {
      if (!h.querySelector(":scope > .fold-toggle")) {
        const t = document.createElement("span");
        t.className = "fold-toggle";
        t.contentEditable = "false";
        t.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); toggle(h); });
        h.appendChild(t);
      }
      if (folded.has(sigOf(h))) { h.classList.add("folded"); applyFold(h, true); }
    });
  } finally {
    if (observer && pm) observer.observe(pm, { childList: true, subtree: true });
  }
}

function attach() {
  const next = document.querySelector("#viewer .ProseMirror");
  if (!next) return;
  pm = next;
  if (observer) observer.disconnect();
  observer = new MutationObserver(() => { clearTimeout(attach._t); attach._t = setTimeout(reapplyAll, 60); });
  observer.observe(pm, { childList: true, subtree: true });
  reapplyAll();
}

export function init() {
  bus.on("note:opened", () => setTimeout(attach, 80));
  setTimeout(attach, 300);
}

export default { init };
