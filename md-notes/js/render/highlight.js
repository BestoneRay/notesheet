/**
 * js/render/highlight.js
 * ───────────────────────────────────────────────────────────────
 * 責任：在已渲染的 DOM 上跑程式碼高亮。
 * 不做：不解析 Markdown、不猜語言（語言由 clipboard/rules/code.js 保留）。
 */

import hljs from "highlight";

export function highlightAll(element) {
  if (!element) return;
  element.querySelectorAll("pre code").forEach((block) => {
    try { hljs.highlightElement(block); } catch (err) { /* 單塊失敗不影響其他 */ }
  });
}

export default highlightAll;
