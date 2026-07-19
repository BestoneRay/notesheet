/**
 * js/render/markdown.js
 * ───────────────────────────────────────────────────────────────
 * 責任：Markdown -> HTML。markdown-it 實例。
 * 不做：不淨化、不渲染公式、不塞 DOM。純函數。
 *
 *   ★ html:true 讓原始 HTML 通過 —— 因為後面一定會過 DOMPurify。
 *   ★ 不需要 markdown 數學外掛：公式以 $...$ 文字形式留在輸出裡，
 *     由 render/math.js 的 KaTeX auto-render 在 DOM 上處理。
 */

import MarkdownIt from "markdown-it";

const md = new MarkdownIt({
  html: true,      // 允許原始 HTML（之後由 DOMPurify 淨化）
  linkify: true,   // 自動連結網址
  breaks: false,   // 單一換行不強制 <br>（符合標準 Markdown）
});

export function renderMarkdown(src) {
  return md.render(String(src ?? ""));
}

export default renderMarkdown;
