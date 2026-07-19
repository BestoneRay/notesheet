// 由 tools/vendor.py 產生 — 請勿手改
// markdown-it 官方只提供 UMD 版。它的 UMD wrapper 在沒有 exports / define 時
// 會退回 globalThis，所以在 module scope import 它之後，globalThis.markdownit 就存在。
import "./markdown-it.min.js";

export default globalThis.markdownit;
