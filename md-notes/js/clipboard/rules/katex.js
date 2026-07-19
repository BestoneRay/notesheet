/**
 * js/clipboard/rules/katex.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把 KaTeX 渲染結果還原成 $...$ / $$...$$。
 * 輸入：Turndown rule 物件
 * 輸出：Markdown 數學語法
 * 依賴：無
 *
 * 不做：不處理 MathJax（DOM 結構不同，那是 mathjax.js 的事）。
 *
 *       ★ 關鍵：KaTeX 的輸出裡「藏著原始 LaTeX」，可以 100% 無損還原。
 *         原始碼在 <annotation encoding="application/x-tex"> 裡。
 *         命中整個 .katex 容器並整節點 replace，那坨會「一字一行」的
 *         .katex-html glyph span 就不會被走訪 —— 症狀從根源消失。
 */

// 從一個 .katex 容器裡抓出原始 LaTeX。抓不到回傳 null（讓上層決定怎麼辦）。
function extractTex(node) {
  const ann = node.querySelector('annotation[encoding="application/x-tex"]');
  if (ann && ann.textContent) return ann.textContent;

  // 極少數 KaTeX 版本 / 設定不輸出 annotation。留一個 data-* 退路。
  const alt = node.getAttribute("data-tex") || node.getAttribute("data-latex");
  return alt || null;
}

// 是不是區塊公式（$$…$$）。KaTeX 區塊會多包一層 .katex-display。
function isDisplay(node) {
  if (node.classList && node.classList.contains("katex-display")) return true;
  const p = node.parentElement;
  return !!(p && p.classList && p.classList.contains("katex-display"));
}

// LaTeX 內容正規化：去掉頭尾空白、把 CRLF 收斂成 LF。
// 不動內部結構 —— 這是「無損」的前提。
function clean(tex) {
  return String(tex).replace(/\r\n?/g, "\n").trim();
}

export const katex = {
  // 命中「整個容器」。用 .katex-display 或 .katex 皆可命中，優先讓 display 先中，
  // 但 Turndown 是深度優先，外層 .katex-display 會先被走訪到，所以順序天然正確。
  filter(node) {
    return (
      node.nodeName === "SPAN" &&
      node.classList &&
      (node.classList.contains("katex") || node.classList.contains("katex-display"))
    );
  },

  replacement(_content, node) {
    // 若命中的是外層 .katex-display，真正帶 annotation 的是內層 .katex，
    // querySelector 會往下找，所以這裡直接對 node 找即可。
    const tex = extractTex(node);

    // 抓不到原始碼：不吐半成品、也不吐那坨 glyph。
    // 回傳空字串會讓公式消失 —— 那是有意的降級：寧可少一段，不要一坨亂碼。
    // 上層 paste-handler 的評分會偵測到內容缺損並保留原文，不會靜默掉資料。
    if (!tex) return "";

    const body = clean(tex);
    if (!body) return "";

    return isDisplay(node) ? `\n\n$$\n${body}\n$$\n\n` : `$${body}$`;
  },
};

export default katex;
