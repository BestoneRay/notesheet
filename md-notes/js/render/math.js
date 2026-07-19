/**
 * js/render/math.js
 * ───────────────────────────────────────────────────────────────
 * 責任：在已渲染並淨化的 DOM 上跑 KaTeX auto-render。
 * 不做：不解析 Markdown。
 *
 *   ★ 順序：markdown-it -> DOMPurify -> 塞進 DOM -> 才跑這個。
 *     KaTeX 產生的 DOM 不可再過 DOMPurify，會被拆爛。
 *   ★ copy-tex：載入後，從本筆記複製公式會直接得到 LaTeX 而非 glyph。
 *   ★ auto-render 預設忽略 <pre> <code>，所以程式碼區塊裡的 $ 不會被誤當公式。
 */

import renderMathInElement from "katex/auto-render";
import "katex/copy-tex";  // 僅為副作用：註冊「複製時吐 LaTeX」的處理

export function renderMath(element) {
  if (!element) return;
  renderMathInElement(element, {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "$", right: "$", display: false },
      { left: "\\(", right: "\\)", display: false },
      { left: "\\[", right: "\\]", display: true },
    ],
    throwOnError: false,   // 單一公式錯誤不整頁炸掉
    errorColor: "#a32d2d",
    strict: "ignore",      // 不對中文標點等 Unicode 發警告（那些只是 console 噪音，不影響渲染）
  });
}

export default renderMath;
