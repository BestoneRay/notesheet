// 由 tools/vendor.py 產生 — 請勿手改
// mermaid.min.js 由 index.html 的傳統 <script> 先載入（那是它 esbuild IIFE 預期的環境，
// 會正確掛上 globalThis.mermaid）。這裡「不」import 它 —— 用 import 會進 module 作用域，
// 導致其頂層 var 不掛 globalThis、最後一行讀 undefined 而崩。此處只做轉出。
if (!globalThis.mermaid) {
  console.error("mermaid 尚未載入。請確認 index.html 有 <script src=\"./vendor/mermaid.min.js\"> 且在 module 之前。");
}
export default globalThis.mermaid;
