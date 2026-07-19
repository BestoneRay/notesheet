/**
 * js/core/storage/vault.js
 * ───────────────────────────────────────────────────────────────
 * 責任：取得並續存使用者授權的筆記資料夾 handle。
 * 不做：不讀寫檔案「內容」（那是 reader / writer）。
 *
 *   ★ FileSystemDirectoryHandle 可序列化存進 IndexedDB（localStorage 不行）。
 *     下次開啟取回 handle，queryPermission()；若 'prompt' 需在使用者手勢中
 *     requestPermission()。requestPermission 必須由點擊等手勢觸發。
 */

const DB_NAME = "md-notes";
const STORE = "handles";
const KEY = "vault";

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, val) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGet(key) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

// 環境是否支援 File System Access API（secure context + Chromium）。
export function isSupported() {
  return typeof window !== "undefined" && "showDirectoryPicker" in window;
}

// 讓使用者挑資料夾，並記住它（供下次自動恢復）。需由使用者手勢觸發。
export async function pickVault() {
  if (!isSupported()) throw new Error("此瀏覽器不支援資料夾存取（需 Chrome / Edge，且用 localhost 或 https）");
  const handle = await window.showDirectoryPicker({ mode: "readwrite" });
  await idbSet(KEY, handle);
  return handle;
}

// 取回上次記住的 handle（可能為 null）。不主動要權限。
export async function getStoredVault() {
  try { return await idbGet(KEY); } catch { return null; }
}

// 確認 handle 的讀寫權限。withPrompt=true 時可在手勢中跳出授權請求。
export async function ensurePermission(handle, withPrompt) {
  if (!handle) return "denied";
  const opts = { mode: "readwrite" };
  let perm = await handle.queryPermission(opts);
  if (perm === "granted") return "granted";
  if (withPrompt) perm = await handle.requestPermission(opts);
  return perm; // "granted" | "prompt" | "denied"
}

export default { isSupported, pickVault, getStoredVault, ensurePermission };
