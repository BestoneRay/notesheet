/**
 * js/render/mermaid.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把 ```mermaid 區塊的文字渲染成 SVG 圖。
 * 依賴：mermaid（vendor 的自足 IIFE 版）
 * 不做：不解析 Markdown、不切塊。
 *
 *   ★ mermaid.render 是非同步的，且需要真實 DOM 量測 —— 只能在瀏覽器跑，
 *     容器內驗不到（Node 只能驗 parse）。
 *   ★ 失敗時回傳錯誤框，不讓單張壞圖炸掉整篇。
 */

import mermaid from "mermaid";

// mermaid 可能載入失敗（例如 index.html 忘了先用傳統 script 載入）。
// 防禦性處理：一旦沒有 mermaid，圖表區塊顯示錯誤框，但「不拖垮整個編輯器」。
const available = !!mermaid;

let initialized = false;
function ensureInit() {
  if (initialized || !available) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: "default",
    securityLevel: "strict",  // 不執行圖表內的 script
    fontFamily: "inherit",
  });
  initialized = true;
}

let counter = 0;

/**
 * 把 mermaid 原始碼渲染成 SVG 字串。
 * @param {string} code  mermaid 語法（不含 ``` 圍欄）
 * @returns {Promise<{ok:boolean, svg?:string, error?:string}>}
 */
export async function renderMermaid(code) {
  if (!available) {
    return { ok: false, error: "mermaid 未載入（請確認 index.html 的 <script src=vendor/mermaid.min.js>）" };
  }
  ensureInit();
  const id = "mmd-" + (counter++);
  try {
    const { svg } = await mermaid.render(id, String(code || "").trim());
    return { ok: true, svg };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export default renderMermaid;
