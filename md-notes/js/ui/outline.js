/**
 * js/ui/outline.js
 * ───────────────────────────────────────────────────────────────
 * 責任：從目前筆記的標題（# ##...）生成側邊大綱，點擊捲到該標題。
 * 依賴：core/bus, core/state, editor/blocks
 * 不做：不改內容，只讀標題生成導覽。
 */

import bus from "../core/bus.js";
import state from "../core/state.js";
import { parseBlocks } from "../editor/blocks.js";

let el;
let lastKey = null;   // 上次渲染的標題清單指紋；沒變就不重建（打字時每個字都會觸發 build）

function build() {
  if (!el) return;
  const blocks = parseBlocks(state.getMarkdown());
  const headings = [];
  blocks.forEach((b, i) => {
    if (b.type === "heading") {
      const m = b.src.match(/^(#{1,6})\s+(.*)$/);
      if (m) headings.push({ level: m[1].length, text: m[2].trim(), index: i });
    }
  });

  // ★ 標題沒變就不動 DOM。state:changed 每打一個字就會發一次，
  //   每次都重建整份大綱是白費的重排，也是畫面跳動的可能來源之一。
  const key = headings.map((h) => `${h.level}|${h.index}|${h.text}`).join("\n");
  if (key === lastKey) return;
  lastKey = key;

  if (headings.length === 0) {
    el.innerHTML = `<div class="outline-empty">（無標題）</div>`;
    return;
  }
  el.innerHTML =
    `<div class="outline-title">大綱</div>` +
    headings.map((h) =>
      `<button class="outline-item outline-l${h.level}" data-index="${h.index}"></button>`
    ).join("");
  const btns = el.querySelectorAll(".outline-item");
  headings.forEach((h, i) => { btns[i].textContent = h.text; });
}

export function init() {
  el = document.getElementById("outline");
  if (!el) return;
  el.addEventListener("click", (e) => {
    const btn = e.target.closest(".outline-item");
    if (btn) bus.emit("outline:goto", Number(btn.dataset.index));
  });
  bus.on("state:changed", build);
  bus.on("note:opened", () => { lastKey = null; build(); });
  build();
}

export default { init };
