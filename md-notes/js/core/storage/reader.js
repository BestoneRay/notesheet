/**
 * js/core/storage/reader.js
 * ───────────────────────────────────────────────────────────────
 * 責任：列出筆記庫（含子資料夾的樹狀結構）、依路徑讀取單一 .md 檔內容。
 * 不做：不寫入任何東西。此檔案不應出現 createWritable。
 *
 *   ★ 筆記以「相對根目錄的路徑」為身分（如 "專案/想法/note.md"）。
 *     readNote 透過 paths.js 走到正確的子資料夾。
 */

import { resolveFile } from "./paths.js";

// 遞迴列出整個筆記庫成樹狀：
//   { folders:[{ name, path, folders, files }], files:[{ name, path }] }
// 忽略以 "." 開頭的隱藏項目（含 .trash）。path 為相對根目錄的路徑。
export async function listTree(dirHandle, rel = "") {
  const folders = [];
  const files = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (name.startsWith(".")) continue;                 // .trash / .obsidian 等隱藏項目
    const path = rel ? `${rel}/${name}` : name;
    if (handle.kind === "directory") {
      const sub = await listTree(handle, path);
      folders.push({ name, path, folders: sub.folders, files: sub.files });
    } else if (name.endsWith(".md")) {
      files.push({ name, path, type: "note" });
    } else if (name.endsWith(".canvas")) {
      files.push({ name, path, type: "canvas" });
    }
  }
  const byName = (a, b) => a.name.localeCompare(b.name, "zh-Hant");
  folders.sort(byName);
  files.sort(byName);
  return { folders, files };
}

// 把樹壓平成「所有 .md 檔路徑」的陣列（供「上次筆記是否還在」等成員檢查）。
export function flattenFiles(tree) {
  const out = [];
  (function walk(node) {
    for (const f of node.files) out.push(f.path);
    for (const d of node.folders) walk(d);
  })(tree || { folders: [], files: [] });
  return out;
}

// 依「相對路徑」讀取單一 .md 檔的文字內容。檔案不存在會 throw（呼叫端自行處理）。
export async function readNote(dirHandle, path) {
  const fh = await resolveFile(dirHandle, path);        // create:false → 不存在就 throw
  const file = await fh.getFile();
  return await file.text();
}

// （保留舊 API，向後相容；新側邊欄改用 listTree。）列出根目錄最上層的 .md 檔名。
export async function listNotes(dirHandle) {
  const names = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === "file" && name.endsWith(".md") && !name.startsWith(".")) {
      names.push(name);
    }
  }
  return names.sort((a, b) => a.localeCompare(b, "zh-Hant"));
}

export default { listTree, flattenFiles, readNote, listNotes };
