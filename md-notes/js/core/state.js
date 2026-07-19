/**
 * js/core/state.js
 * ───────────────────────────────────────────────────────────────
 * 責任：唯一真相。持有目前開啟的筆記名稱、其 Markdown、dirty 狀態。
 * 不做：不碰 DOM、不碰檔案系統、不渲染、不解析 Markdown。
 */

import bus from "./bus.js";

let currentNote = null;   // 目前開啟的檔名（如 "note.md"），未開啟為 null
let markdown = "";        // 目前筆記的 Markdown（唯一真相）
let dirty = false;        // 自上次存檔後是否有未儲存變更

export function getMarkdown() { return markdown; }
export function getCurrentNote() { return currentNote; }
export function isDirty() { return dirty; }

// 使用者編輯 / 貼上造成的內容變更。origin 用來標示來源（"paste" / "edit"）。
export function setMarkdown(md, origin) {
  markdown = String(md ?? "");
  dirty = true;
  bus.emit("state:changed", { markdown, origin, note: currentNote });
}

// 從磁碟開啟一份筆記：內容視為乾淨（非未存變更）。
export function openNote(name, md) {
  currentNote = name;
  markdown = String(md ?? "");
  dirty = false;
  bus.emit("note:opened", { name, markdown });
}

// 存檔成功後呼叫，清掉 dirty。
export function markSaved() {
  dirty = false;
  bus.emit("state:saved", { note: currentNote });
}

export default { getMarkdown, getCurrentNote, isDirty, setMarkdown, openNote, markSaved };
