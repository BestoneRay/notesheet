/**
 * tests/regression/save-guard.test.js
 * ───────────────────────────────────────────────────────────────
 * 對應錯題：BUG-002「換檔案時上一個檔案內容被還原」（資料遺失）
 *
 * 這支測試存在的理由：這個 bug 造成的是「使用者的編輯憑空消失」，
 * 是本專案最嚴重的一類問題。任何人（包含 AI）動到換檔 / 存檔流程之後，
 * 都必須讓這支測試維持全綠，否則就是又把它弄壞了。
 *
 * 設計：save-guard 是依賴注入的純邏輯，所以這裡用假的 writeNote / state，
 * 不需要真的磁碟、不需要瀏覽器 —— 瀏覽器與 Node 都能跑。
 */

import { testAsync, ok, eq } from "../assert.js";
import { createSaveGuard } from "../../js/core/save-guard.js";

// ── 測試替身：模擬 state + 磁碟 ─────────────────────────
function makeHarness({ note = "a.md", markdown = "新內容", dirty = true, root = {}, writeResult = { ok: true } } = {}) {
  const writes = [];            // 記錄每一次落盤：{ path, content }
  let saved = false;
  const guard = createSaveGuard({
    getCurrentNote: () => note,
    getMarkdown: () => markdown,
    isDirty: () => dirty,
    getRoot: () => root,
    writeNote: async (r, path, content) => {
      writes.push({ path, content });
      return typeof writeResult === "function" ? writeResult() : writeResult;
    },
    markSaved: () => { saved = true; },
  });
  return { guard, writes, wasSaved: () => saved };
}

// ── BUG-002 主案例：有未存變更 → 切換前必須落盤 ──────────
await testAsync("BUG-002 有未存變更時，切換前會把內容寫回磁碟", async () => {
  const h = makeHarness({ note: "筆記A.md", markdown: "我剛打的字", dirty: true });
  const r = await h.guard();
  ok(r.ok, "flush 應成功");
  ok(r.written, "應實際寫入");
  eq(h.writes.length, 1);
  eq(h.writes[0].path, "筆記A.md");
  eq(h.writes[0].content, "我剛打的字");
  ok(h.wasSaved(), "寫入成功後應呼叫 markSaved 清掉 dirty");
});

// ── 沒有未存變更 → 不應寫入（避免 .trash 備份堆積）──────
await testAsync("BUG-002 沒有未存變更時不寫入（不製造無謂備份）", async () => {
  const h = makeHarness({ dirty: false });
  const r = await h.guard();
  ok(r.ok, "應視為成功");
  ok(r.skipped, "應標記為略過");
  eq(r.reason, "clean");
  eq(h.writes.length, 0);
});

// ── 畫布交給 flushCanvasSave，不可在這裡寫（會把 JSON 寫成 Markdown）──
await testAsync("BUG-002 .canvas 交給畫布存檔流程，這裡不碰", async () => {
  const h = makeHarness({ note: "圖.canvas", dirty: true });
  const r = await h.guard();
  ok(r.skipped, "應略過");
  eq(r.reason, "canvas");
  eq(h.writes.length, 0);
});

// ── 沒開筆記 / 沒選資料夾 → 安全略過，不可報錯擋住切換 ──
await testAsync("BUG-002 沒開筆記時安全略過", async () => {
  const h = makeHarness({ note: null });
  const r = await h.guard();
  ok(r.ok && r.skipped, "應安全略過");
  eq(h.writes.length, 0);
});

await testAsync("BUG-002 沒選資料夾時安全略過", async () => {
  const h = makeHarness({ root: null });
  const r = await h.guard();
  ok(r.ok && r.skipped, "應安全略過");
  eq(h.writes.length, 0);
});

// ── 寫入失敗 → 必須回報失敗，讓呼叫端「取消切換」保住內容 ──
await testAsync("BUG-002 寫入失敗時回報失敗（呼叫端才會取消切換、保住內容）", async () => {
  const h = makeHarness({ writeResult: { ok: false, error: "磁碟寫入被拒" } });
  const r = await h.guard();
  ok(!r.ok, "必須回報失敗");
  ok(String(r.error).includes("磁碟寫入被拒"), "應帶出原始錯誤訊息");
  ok(!h.wasSaved(), "失敗時絕不可清掉 dirty（否則內容真的不見了）");
});

// ── writeNote 直接丟例外也要被接住，不可讓整個切換流程炸掉 ──
await testAsync("BUG-002 寫入丟例外時被接住並回報失敗", async () => {
  const h = makeHarness({ writeResult: () => { throw new Error("handle 失效"); } });
  const r = await h.guard();
  ok(!r.ok, "必須回報失敗");
  ok(!h.wasSaved(), "失敗時絕不可清掉 dirty");
});

// ── 競態：快照必須在 await 之前取，否則會把 B 的內容寫進 A ──
await testAsync("BUG-002 內容在 await 前就快照（快速連點不會把 B 寫進 A）", async () => {
  let note = "A.md";
  let markdown = "A 的內容";
  const writes = [];
  const guard = createSaveGuard({
    getCurrentNote: () => note,
    getMarkdown: () => markdown,
    isDirty: () => true,
    getRoot: () => ({}),
    writeNote: async (r, path, content) => {
      // 寫入進行中，模擬使用者已經切到 B
      note = "B.md";
      markdown = "B 的內容";
      writes.push({ path, content });
      return { ok: true };
    },
    markSaved: () => {},
  });
  await guard();
  eq(writes[0].path, "A.md");
  eq(writes[0].content, "A 的內容");
});
