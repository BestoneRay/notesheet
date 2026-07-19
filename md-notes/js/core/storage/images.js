/**
 * js/core/storage/images.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把貼上/拖入的圖片存成 images/ 資料夾裡的獨立檔，回傳相對路徑。
 * 依賴：無（直接用 File System Access API）
 * 不做：不嵌 base64（會污染 .md、對 AI 訓練不利）。存獨立檔 + 回傳連結。
 *
 *   ★ 決策（使用者定，從 AI 訓練角度）：獨立圖檔完勝 base64 ——
 *     .md 只放 ![](images/xxx.png)，文字檔永遠乾淨、可餵 AI。
 */

// 把 Blob/File 存進 dirHandle/images/，檔名用時間戳避免衝突。回傳 "images/檔名"。
export async function saveImage(dirHandle, blob, ext) {
  const images = await dirHandle.getDirectoryHandle("images", { create: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rand = Math.random().toString(36).slice(2, 6);
  const name = `paste-${stamp}-${rand}.${ext || "png"}`;
  const fh = await images.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
  return `images/${name}`;
}

// 從 clipboard/drop 的 DataTransfer 取出圖片檔（可能多張）。
export function extractImages(dataTransfer) {
  const out = [];
  if (!dataTransfer) return out;
  for (const item of dataTransfer.items || []) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) out.push({ blob: file, ext: item.type.split("/")[1] || "png" });
    }
  }
  return out;
}

export default { saveImage, extractImages };
