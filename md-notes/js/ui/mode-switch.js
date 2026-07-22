/**
 * js/ui/mode-switch.js
 * ───────────────────────────────────────────────────────────────
 * 責任：初始化 Milkdown 編輯器、把智慧貼圖接上。
 *       （BUG-010 後，貼上處理全部統一到 milkdown-editor 的 handlePaste，
 *        本檔只剩初始化編輯器。）
 * 依賴：editor/milkdown-editor
 */

import milkdownEditor from "../editor/milkdown-editor.js";

export async function init() {
  const viewer = document.getElementById("viewer");
  await milkdownEditor.init(viewer);

  // ── 圖片貼上 ──
  //   ★ BUG-010：原本這裡有一個 DOM 貼上攔截器，已移除。
  //   貼上改由 milkdown-editor 的 handlePaste（ProseMirror 官方管線）統一處理，
  //   優先順序寫在 paste-router.js（圖片最優先）。行為不變：
  //   有圖片檔就存成獨立檔並發 images:paste，不讓 Milkdown base64 內嵌。
}

export default { init };
