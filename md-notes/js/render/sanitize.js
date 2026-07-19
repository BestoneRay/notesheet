/**
 * js/render/sanitize.js
 * ───────────────────────────────────────────────────────────────
 * 責任：淨化 HTML。貼上外部內容的最後防線。
 * 不做：不可省略、不可為了讓某東西顯示而放寬白名單。
 *
 *   ★ 放行 SVG 與 MathML：使用者要能嵌入 <svg>，且 KaTeX 產生 MathML。
 *     但仍擋掉 <script>、onerror、javascript: 等真正危險的東西 ——
 *     DOMPurify 的 svg profile 會保留 SVG 標籤但移除其中的腳本向量。
 */

import DOMPurify from "dompurify";

export function sanitize(html) {
  return DOMPurify.sanitize(String(html ?? ""), {
    // 開啟 html + svg + mathml：讓 <svg> 內嵌與 KaTeX 的 MathML 存活
    USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
    ADD_ATTR: ["class", "target", "rel"],
  });
}

export default sanitize;
