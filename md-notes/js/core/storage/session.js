/**
 * js/core/storage/session.js
 * ───────────────────────────────────────────────────────────────
 * 責任：記住「跨啟動的工作階段狀態」——目前只有「上次開啟的筆記名稱」，
 *       讓下次開啟 App 能自動回到上次那份筆記。
 * 不做：不碰檔案內容、不碰資料夾 handle（handle 存 IndexedDB，見 vault.js）。
 *
 *   ★ 這裡只存一個「檔名字串」，用 localStorage 就夠了。
 *     （DirectoryHandle 不能存 localStorage，所以 handle 走 IndexedDB；純字串走 localStorage，各司其職。）
 *   ★ 存的是「指標」不是「真相」：開啟前一定要驗證該筆記仍在清單中
 *     （資料夾可能已換、檔案可能已不在），驗證失敗就當沒記住，不可硬開。
 *   ★ localStorage 若不可用（隱私模式等）一律靜默失敗，絕不影響主功能。
 */

const LAST_NOTE_KEY = "md-notes:lastNote";

// 取回上次開啟的筆記檔名（沒有則 null）。
export function getLastNote() {
  try { return localStorage.getItem(LAST_NOTE_KEY) || null; }
  catch { return null; }
}

// 記住目前開啟的筆記檔名；傳入空值則清除。
export function setLastNote(name) {
  try {
    if (name) localStorage.setItem(LAST_NOTE_KEY, name);
    else localStorage.removeItem(LAST_NOTE_KEY);
  } catch { /* localStorage 不可用就算了，不影響存檔/編輯 */ }
}

export default { getLastNote, setLastNote };
