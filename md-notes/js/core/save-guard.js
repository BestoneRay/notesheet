/**
 * js/core/save-guard.js
 * ───────────────────────────────────────────────────────────────
 * 責任：切換 / 開啟另一份文件「之前」，把目前筆記的未存變更確實寫回磁碟。
 * 不做：不碰 DOM、不碰 UI、不決定要不要切換（回傳結果給呼叫端決定）。
 *
 *   ★ 為什麼需要這個檔（BUG-002 的根因）：
 *     Markdown 的自動存檔是「每 10 分鐘」跑一次，而畫布有 800ms debounce
 *     ＋ 換檔前的 flushCanvasSave()。Markdown 這條路徑兩者都沒有，於是：
 *       1. 在 A 檔編輯 → state.markdown 變更、dirty = true（還沒滿 10 分鐘）
 *       2. 點開 B 檔 → state.openNote(B, …) 直接覆蓋 markdown、dirty 歸 false
 *       3. A 的編輯從記憶體消失，且從未落盤 → 回頭開 A 只剩磁碟舊內容
 *     使用者看到的就是「換檔案時上一個檔案內容被還原」。
 *
 *   ★ 設計成「依賴注入」而非直接 import：
 *     這樣它是純邏輯，可在 Node 與瀏覽器兩邊測試（見 tests/regression/），
 *     不必啟動整個 app。這是為了讓「改前改後都能自動驗證」而刻意做的。
 *
 *   ★ 安全性：只「新增一次寫入」，永不刪除。寫入沿用 writer.js 的安全路徑
 *     （先備份 .trash → 寫 → 讀回驗證 → 不符還原 → 永不刪檔）。
 *
 *   ★ 快照時機：name 與 markdown 都在「任何 await 之前」取好。
 *     否則使用者快速連點時，await 期間 state 已被換掉，會把 B 的內容寫進 A。
 */

/**
 * 建立一個 flush 函式。
 *
 * @param {object} deps
 * @param {() => string|null}   deps.getCurrentNote  取得目前筆記路徑
 * @param {() => string}        deps.getMarkdown     取得目前 Markdown
 * @param {() => boolean}       deps.isDirty         是否有未存變更
 * @param {() => any}           deps.getRoot         取得根目錄 handle（未選資料夾回 null）
 * @param {Function}            deps.writeNote       (root, path, md) => {ok, error?}
 * @param {Function}            deps.markSaved       寫入成功後清 dirty
 * @returns {() => Promise<{ok:boolean, skipped?:boolean, reason?:string, written?:boolean, error?:string}>}
 */
export function createSaveGuard({
  getCurrentNote,
  getMarkdown,
  isDirty,
  getRoot,
  writeNote,
  markSaved,
}) {
  return async function flushNoteSave() {
    // ── 全部在 await 之前取快照，避免競態 ──
    const name = getCurrentNote();
    const root = getRoot();

    if (!name) return { ok: true, skipped: true, reason: "no-note" };
    if (!root) return { ok: true, skipped: true, reason: "no-root" };

    // 畫布由 flushCanvasSave() 負責，這裡不重複寫（會把 JSON 寫成 Markdown）
    if (String(name).endsWith(".canvas")) {
      return { ok: true, skipped: true, reason: "canvas" };
    }

    // 沒有未存變更 → 不寫，避免無謂的 .trash 備份堆積
    if (!isDirty()) return { ok: true, skipped: true, reason: "clean" };

    const markdown = getMarkdown();   // ★ 快照，之後的 await 不再讀 state

    let r;
    try {
      r = await writeNote(root, name, markdown);
    } catch (err) {
      return { ok: false, error: `切換前存檔失敗：${err?.message || String(err)}` };
    }

    if (!r || !r.ok) {
      return { ok: false, error: r?.error || "切換前存檔失敗（原因不明）" };
    }

    markSaved();
    return { ok: true, written: true };
  };
}

export default { createSaveGuard };
