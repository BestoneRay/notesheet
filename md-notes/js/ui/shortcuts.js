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
//
//   ★ 每一條都必須明確寫出 Shift 的狀態。這張表是「第一個符合就執行並結束」，
//     舊的五條原本只檢查 Ctrl+字母，於是 Ctrl+Shift+S 會先命中「存檔」、
//     Ctrl+Shift+E 先命中「原始碼」，新加的下標／有序清單永遠輪不到。
//     這是加新快捷鍵時最容易踩到的坑（BUG-022）。
export const MAP = [
  { combo: (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "s", event: "note:save", key: "Ctrl+S", desc: "把目前筆記寫入磁碟" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "e", event: "source:toggle", key: "Ctrl+E", desc: "切換整篇原始碼檢視／編輯" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "n", event: "note:new", key: "Ctrl+N", desc: "新增一則筆記" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "o", event: "vault:pick", key: "Ctrl+O", desc: "選擇筆記資料夾" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "m", event: "canvas:new", key: "Ctrl+M", desc: "新增心智圖畫布" },

  // ══════════════════════════════════════════════════════════════
  // ★★ BUG-022：以下一律用 Ctrl+Shift+「字母」，絕不可用數字或標點鍵。
  //
  //   原因（查證微軟官方與多份教學後確認）：微軟注音／倉頡的「全形標點快速鍵」
  //   就是 Ctrl 與 Ctrl+Shift 加上**數字鍵或標點鍵**，例如
  //       Ctrl+Shift+9 → 「      Ctrl+, → ，      Ctrl+. → 。
  //   而且這組快速鍵「在英文或注音模式皆可使用」—— 只要微軟輸入法在跑就會被它攔走，
  //   切成英數也沒用。輸入法在比瀏覽器更低的層級處理，preventDefault() 攔不住。
  //
  //   使用者實測：按 Ctrl+Shift+9 會多出一個「。字母鍵不在那組表裡，所以安全。
  //
  //   選字母時同時避開 Chrome 佔用的 Ctrl+Shift+A/B/C/D/G/I/J/M/N/O/P/R/T/W。
  //   剩下可用的是 E、F、H、K、L、S、U、X、Y。
  // ══════════════════════════════════════════════════════════════
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyL", event: "editor:list-bullet", key: "Ctrl+Shift+L", desc: "無序清單（L = List）" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyE", event: "editor:list-ordered", key: "Ctrl+Shift+E", desc: "有序清單 1. 2. 3.（E = Enumerate 編號）" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyX", event: "editor:list-task", key: "Ctrl+Shift+X", desc: "待辦清單（X = 打勾框裡的叉）；已是待辦則切換回一般清單" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyK", event: "editor:code-block", key: "Ctrl+Shift+K", desc: "程式碼區塊（不必打三個反引號）" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyS", event: "editor:subscript", key: "Ctrl+Shift+S", desc: "下標，H₂O 的 2（S = Sub）" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyU", event: "editor:superscript", key: "Ctrl+Shift+U", desc: "上標，x² 的 2（U = sUper）" },

  // ── Word 相容的第二組上下標鍵（使用者要求）──────────────
  //   Word 用 Ctrl+= 下標、Ctrl+Shift+= 上標。這是**額外**綁定，不取代上面那兩條字母鍵。
  //   ★ 為什麼不能只有這一組：`=` 是標點鍵，有兩個風險 ——
  //     (1) Chrome 的 Ctrl+= 是「放大頁面」(2) 微軟輸入法可能把它當全形符號鍵。
  //     兩者都可能在事件送到網頁之前就被攔走，那是我們攔不住的。
  //   → 所以字母鍵那組永遠留著當保證能用的入口；這組能用是加分，不能用也不影響。
  { combo: (e) => (e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === "Equal", event: "editor:subscript", key: "Ctrl+=", desc: "下標（Word 相容；若被瀏覽器縮放攔走請改用 Ctrl+Shift+S）" },
  { combo: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "Equal", event: "editor:superscript", key: "Ctrl+Shift+=", desc: "上標（Word 相容；若被攔走請改用 Ctrl+Shift+U）" },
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
