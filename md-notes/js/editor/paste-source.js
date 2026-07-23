/**
 * js/editor/paste-source.js
 * ───────────────────────────────────────────────────────────────
 * 責任：判斷「這次貼上該用 HTML 版本，還是該改用純文字的 Markdown 版本」。
 * 不做：不碰 DOM、不插入內容、不解析 Markdown（純判斷，故可自動測試）。
 *
 *   ★ 為什麼需要這個檔（BUG-003 的根因）：
 *     剪貼簿同時帶「text/html」與「text/plain」兩份。編輯器預設讀 HTML 版本。
 *     但實測（Gemini，2026-07-22，clip-dump 截圖佐證）：
 *       - text/plain ＝ 完整的 Markdown 原始碼（圍欄、SVG、mermaid、$$ 全在）
 *       - text/html  ＝ 程式碼區塊「空的」，SVG 與 mermaid 的內容根本不在裡面
 *     所以走 HTML 路徑必然掉內容 —— 這就是「貼到原始碼畫面完整、貼到一般
 *     編輯畫面 SVG 整段消失」的原因。
 *
 *   ★ 判斷刻意保守，只在兩種「HTML 一定會出事」的情況才改用純文字：
 *       (A) 純文字裡的圍欄程式碼區塊，內容在 HTML 裡找不到 → HTML 版本已缺損
 *       (B) 純文字裡有獨立區塊數學 $$…$$ → 走 HTML 只會變成字面文字，不會變公式
 *     其餘一律維持原本行為，不動 HTML 貼上（避免弄壞既有的貼上功能）。
 */

import { looksLikeSVG } from "./preview-lang.js";
import { hasKatexHTML } from "./katex-clip.js";

// 只留文字與數字（含中日文），用來比對「同一段內容是否存在」。
// 這樣可同時吃掉 HTML 標籤、跳脫字元（&lt;）與排版空白造成的差異。
//
//   ★ 必須「先」把 &quot; &lt; &#39; 這類跳脫字元整個拿掉再比對。
//     否則實體名稱裡的字母（quot、lt、amp）會混進內容中間，
//     讓「HTML 其實完整」被誤判成「HTML 缺損」——這個誤判由回歸測試抓到。
function normalize(s) {
  return String(s || "")
    .replace(/&(?:[a-zA-Z][a-zA-Z0-9]{1,9}|#\d{1,6}|#[xX][0-9a-fA-F]{1,6});/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .toLowerCase();
}

/**
 * 取出純文字裡所有「圍欄程式碼區塊」的內容（不含 ``` 那兩行）。
 * @returns {string[]}
 */
export function fencedBlocks(plain) {
  const out = [];
  const re = /^[ \t]*```[^\n]*\n([\s\S]*?)^[ \t]*```/gm;
  let m;
  while ((m = re.exec(String(plain || "")))) out.push(m[1]);
  return out;
}

/**
 * HTML 版本是否已經遺失了純文字裡的程式碼內容。
 * 作法：取每個圍欄區塊「最長的一行」當特徵，在 HTML 裡找不到就判定缺損。
 */
export function htmlLostFencedContent(plain, html) {
  const blocks = fencedBlocks(plain);
  if (!blocks.length) return false;

  const normHtml = normalize(html);

  for (const block of blocks) {
    // 用最長的一行當特徵，比整塊比對穩（避免空白/換行差異）
    const longest = String(block)
      .split("\n")
      .map((l) => l.trim())
      .sort((a, b) => b.length - a.length)[0] || "";

    const probe = normalize(longest).slice(0, 24);
    if (probe.length < 6) continue;          // 太短不可靠，略過不判

    if (!normHtml.includes(probe)) return true;   // HTML 裡找不到 → 已缺損
  }
  return false;
}

/** 純文字裡是否有獨立區塊數學（$$ … $$）。 */
export function hasDisplayMath(plain) {
  return /\$\$[\s\S]*?\S[\s\S]*?\$\$/.test(String(plain || ""));
}

/**
 * 這次貼上是否該改用「純文字的 Markdown」。
 * @param {string} plain  剪貼簿的 text/plain
 * @param {string} html   剪貼簿的 text/html
 * @returns {boolean}
 */
export function shouldPreferPlainMarkdown(plain, html) {
  const p = String(plain || "");
  if (!p.trim()) return false;               // 沒有純文字可用 → 維持原行為

  if (htmlLostFencedContent(p, html)) return true;   // (A) HTML 已缺損
  if (hasDisplayMath(p)) return true;                // (B) 公式走 HTML 不會變公式
  // (C) BUG-016：來源是 KaTeX 渲染畫面。走 HTML 會把 MathML 文字 + LaTeX + 字形文字
  //     三份一起貼進來（使用者回報的「公式重複出現三次」）。改走純文字，
  //     由 katex-clip 用 annotation 裡的原始 LaTeX 修回 $…$。
  if (hasKatexHTML(html)) return true;

  return false;                              // 其餘維持原本的 HTML 貼上
}

/**
 * 貼上的內容「整份就是一段裸 SVG」嗎？
 *
 *   ★ 為什麼要特別處理（BUG-009 的根因）：
 *     貼上的純文字會被交給 Markdown 解析器，而裸 SVG 不是 Markdown ——
 *     Markdown 的語法規則會把它拆爛。實測（markdown-it）確認兩條規則會出事：
 *       - 獨立一行的 `>`（多行寫法的收尾）→ 被當成「引言區塊」吃掉
 *       - 空行後接縮排 4 空白的行      → 被當成「程式碼區塊」切出去
 *     結果就是使用者看到的「SVG 內容被感應成一段一段的文字」。
 */
export function isRawSVGPaste(plain) {
  return looksLikeSVG(plain);
}

/**
 * 把要插入的純文字轉成「安全的 Markdown」。
 * 裸 SVG → 包成 ```svg 圍欄，這樣它會變成程式碼區塊，交給 SVG 預覽渲染，
 * 而不是被 Markdown 語法規則拆爛。其餘原樣送出。
 *
 *   註（已知限制）：只處理「整份貼上就是一段 SVG」的情況。
 *   若是「文字 + 裸 SVG」混在一起，目前仍會走原本流程。等真的遇到再處理，
 *   不預先做沒有實例佐證的複雜判斷。
 */
export function toMarkdownForPaste(plain) {
  const text = String(plain || "");
  if (isRawSVGPaste(text)) return "```svg\n" + text.trim() + "\n```";
  return text;
}

/**
 * 這次貼上事件該不該由我們接手（給 ProseMirror 的 handlePaste 用）。
 *
 *   ★ 抽成純函式的理由（BUG-005 的教訓）：
 *     接線方式（掛在哪、什麼階段）沒辦法單元測試，那就把「除了接線以外的每一件事」
 *     都做成可測試的，讓不能測的部分縮到最小。
 *
 * @param {object} p
 * @param {number} p.fileCount  剪貼簿裡的檔案數（圖片等）
 * @param {string} p.plain      text/plain
 * @param {string} p.html       text/html
 * @returns {boolean} true = 我們接手；false = 交給 ProseMirror 原本的流程
 */
export function shouldHandlePaste({ fileCount = 0, plain = "", html = "" } = {}) {
  if (fileCount > 0) return false;                 // 圖片等檔案交給 mode-switch
  if (isRawSVGPaste(plain)) return true;           // ★ 裸 SVG：絕不能交給 Markdown 解析
  return shouldPreferPlainMarkdown(plain, html);
}

export default {
  shouldPreferPlainMarkdown, shouldHandlePaste, toMarkdownForPaste,
  isRawSVGPaste, htmlLostFencedContent, hasDisplayMath, fencedBlocks,
};
