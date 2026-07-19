/**
 * js/ui/shortcuts.js
 * ───────────────────────────────────────────────────────────────
 * 責任：集中註冊全域快捷鍵，發成事件。單一登記表，方便 tooltip 對照。
 * 依賴：core/bus
 * 不做：不執行動作本身，只把按鍵翻譯成事件（由 main / 各模組接）。
 *
 *   ★ 所有快捷鍵集中在這一張表 —— 要改鍵、要在 tooltip 顯示，都看這裡。
 */

import bus from "../core/bus.js";

// [ 條件, 事件名, 顯示用鍵名, 說明 ]
export const MAP = [
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s", event: "note:save", key: "Ctrl+S", desc: "把目前筆記寫入磁碟" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e", event: "source:toggle", key: "Ctrl+E", desc: "切換整篇原始碼檢視／編輯" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n", event: "note:new", key: "Ctrl+N", desc: "新增一則筆記" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o", event: "vault:pick", key: "Ctrl+O", desc: "選擇筆記資料夾" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "m", event: "canvas:new", key: "Ctrl+M", desc: "新增心智圖畫布" },
];

export function init() {
  document.addEventListener("keydown", (e) => {
    for (const s of MAP) {
      if (s.combo(e)) {
        e.preventDefault();
        bus.emit(s.event);
        return;
      }
    }
  });
}

// 給 tooltip 查某事件的快捷鍵字串
export function keyFor(event) {
  const s = MAP.find((m) => m.event === event);
  return s ? s.key : "";
}

export default { init, keyFor, MAP };
