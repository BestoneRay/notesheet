/**
 * js/clipboard/rules/mathjax.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把 MathJax 渲染結果還原成 $...$ / $$...$$。
 * 依賴：無
 *
 * 狀態：★ 刻意保留骨架，尚未實作。
 *
 *   決策（見 docs/40_DECISIONS.md）：先只做 KaTeX。使用者截圖症狀最像
 *   KaTeX，且過去成功過的路也是 KaTeX。等實測確認來源真的是 MathJax
 *   再補這條，避免寫一堆用不到的分支。
 *
 *   實作時的優先順序（從最無損到最有損）：
 *     1. <script type="math/tex">        MathJax v2，直接是原始 TeX，最好
 *     2. 容器上的 data-original / aria-label / data-latex 屬性
 *     3. <mjx-assistive-mml> 內的 MathML  → 需再轉 LaTeX，有損，最後手段
 *
 *   動手前先用 tools/clip-dump-standalone.html 看清楚實際 DOM，不要用猜的。
 */

// 尚未啟用。回傳空陣列，rules/index.js 併入時等於沒加東西。
export const mathjax = null;

export default mathjax;
