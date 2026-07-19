/**
 * js/render/block-render.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把單一區塊（blocks.js 的 Block）渲染成一個 DOM 元素。
 *       這是「區塊級即時預覽」的渲染端 —— 每塊各自渲染，互不干擾。
 * 依賴：render/markdown, sanitize, math, highlight, mermaid；editor/blocks
 * 不做：不管游標、不管編輯狀態（那是 editor/live-editor.js）。
 *
 *   ★ 單向：Block.src（真相）-> DOM。永不從 DOM 反推。
 *   ★ 一塊壞掉只壞那一塊，其餘照常。
 */

import renderMarkdown from "./markdown.js";
import sanitize from "./sanitize.js";
import renderMath from "./math.js";
import highlightAll from "./highlight.js";
import renderMermaid from "./mermaid.js";
import { fenceLang } from "../editor/blocks.js";

// 建一個代表「渲染後區塊」的外層元素，帶上 data 供編輯器辨識。
function wrapper(block, index) {
  const el = document.createElement("div");
  el.className = "block block-" + block.type;
  el.dataset.blockIndex = String(index);
  el.dataset.blockType = block.type;
  return el;
}

/**
 * 同步渲染一個區塊成 DOM 元素。mermaid 因為非同步，先放佔位再補。
 * @returns {HTMLElement}
 */
export function renderBlock(block, index) {
  const el = wrapper(block, index);

  // 空 text 塊（段落間距）—— 給一個可點擊的空行，維持版面
  if (block.type === "text" && block.src.trim() === "") {
    el.classList.add("block-empty");
    el.innerHTML = "<br>";
    return el;
  }

  // 注意：frontmatter 塊不會走到這裡 —— live-editor 已把它濾出，由 ui/props-panel 專屬顯示。

  // mermaid：先放「渲染中」佔位，非同步補上 SVG
  if (block.type === "fence" && fenceLang(block) === "mermaid") {
    el.classList.add("block-mermaid");
    el.innerHTML = '<div class="mermaid-loading">圖表渲染中…</div>';
    const code = block.src.replace(/^\s*(?:`{3,}|~{3,})[^\n]*\n?/, "").replace(/(?:`{3,}|~{3,})\s*$/, "");
    renderMermaid(code).then((r) => {
      if (r.ok) el.innerHTML = r.svg;
      else el.innerHTML = `<div class="block-error">Mermaid 圖表語法錯誤：${escapeHtml(r.error)}</div>`;
    });
    return el;
  }

  // math 塊：★ 直接交給 KaTeX，「不經過 markdown-it」。
  //   原因（Bug 9）：markdown-it 會把 $$…$$ 裡的 & 轉成 &amp;、把 \\ 當 escape 吃掉，
  //   等 KaTeX 接手時矩陣的對齊符與換行已被破壞。所以數學塊繞過 markdown-it。
  if (block.type === "math") {
    el.classList.add("block-math");
    // 去掉外層 $$，取出純 LaTeX，放進一個帶 $$ 的文字節點交給 auto-render
    el.textContent = block.src;  // 原樣放入，$$…$$ 完整保留
    renderMath(el);
    return el;
  }

  // html 塊（含 SVG）：★ 直接淨化，「不經過 markdown-it」。
  //   原因（Bug 8 相關）：markdown-it 會把 SVG 內的屬性值等做 HTML 處理，
  //   直接對原始 HTML 淨化即可，SVG 標籤在放行清單中會存活。
  if (block.type === "html") {
    el.innerHTML = sanitize(block.src);
    return el;
  }

  // 其餘：走 markdown-it -> 淨化 -> 塞 DOM -> 公式 -> 高亮
  const html = sanitize(renderMarkdown(block.src));
  el.innerHTML = html;
  renderMath(el);       // 行內 $…$ 由 KaTeX 在淨化後處理
  highlightAll(el);
  return el;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

export default renderBlock;
