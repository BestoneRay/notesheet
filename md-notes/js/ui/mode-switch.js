/**
 * js/ui/mode-switch.js
 * ───────────────────────────────────────────────────────────────
 * 責任：初始化 Milkdown 編輯器、把智慧貼圖接上。
 *       （改用 Milkdown 後，文字貼上/公式/格式都由 Milkdown 內建處理；
 *        這裡只需管「圖片貼上存成獨立檔」這個 Milkdown 沒有的部分。）
 * 依賴：editor/milkdown-editor, core/storage/images, core/bus
 */

import bus from "../core/bus.js";
import milkdownEditor from "../editor/milkdown-editor.js";
import { extractImages } from "../core/storage/images.js";

export async function init() {
  const viewer = document.getElementById("viewer");
  await milkdownEditor.init(viewer);

  // 圖片貼上：Milkdown 預設會 base64 內嵌，但我們要存成獨立檔（對 AI 訓練好）。
  // 在捕獲階段攔截含圖片的貼上，交給 main 存檔。
  viewer.addEventListener("paste", (e) => {
    const imgs = extractImages(e.clipboardData);
    if (imgs.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      bus.emit("images:paste", { images: imgs });
    }
  }, true);
}

export default { init };
