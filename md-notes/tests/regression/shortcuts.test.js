/**
 * tests/regression/shortcuts.test.js
 * ───────────────────────────────────────────────────────────────
 * BUG-022：快捷鍵被中文輸入法搶走，而且新舊快捷鍵互相衝突。
 *
 *   兩個問題疊在一起：
 *
 *   (1) ★ 微軟注音／倉頡的「全形標點快速鍵」就是 Ctrl 與 Ctrl+Shift 加上
 *       **數字鍵或標點鍵**（Ctrl+Shift+9 → 「、Ctrl+, → ，、Ctrl+. → 。），
 *       而且官方說明寫明「在英文或注音模式皆可使用」——
 *       切成英數也一樣被搶走，preventDefault() 攔不住（輸入法在更低的層級）。
 *       → 快捷鍵一律只能用**字母鍵**。
 *
 *   (2) ★ 這張表是「第一個符合就執行並結束」。舊的五條只檢查 Ctrl+字母、
 *       沒有排除 Shift，所以 Ctrl+Shift+S 會先命中「存檔」、
 *       Ctrl+Shift+E 先命中「原始碼」，新加的永遠輪不到。
 *
 *   釘住的性質：
 *     A. 表裡不可以出現數字鍵或標點鍵的組合（會被輸入法吃掉）
 *     B. 任何一個按鍵組合都只能命中「剛好一條」
 *     C. 不可撞到 Chrome 佔用的 Ctrl+Shift+字母
 */

import { test, ok, eq } from "../assert.js";
import { MAP } from "../../js/ui/shortcuts.js";

// 造一個假的鍵盤事件
const ev = ({ key = "", code = "", shift = false, ctrl = true }) =>
  ({ ctrlKey: ctrl, metaKey: false, shiftKey: shift, key, code });

const matches = (e) => MAP.filter((m) => m.combo(e)).map((m) => m.event);

// ── A. 不可使用數字鍵或標點鍵 ─────────────────────────
test("BUG-022 快捷鍵表裡不可出現數字鍵（會被微軟注音的全形標點搶走）", () => {
  const src = MAP.map((m) => m.combo.toString()).join("\n");
  ok(!/Digit\d/.test(src), "不可用 e.code === 'DigitN'");
  ok(!/"\d"/.test(src), "不可用數字字元");
});

test("BUG-022 快捷鍵表裡不可出現標點鍵（Ctrl+, 是全形逗號、Ctrl+. 是全形句號）", () => {
  const src = MAP.map((m) => m.combo.toString()).join("\n");
  // ★ Equal 是唯一例外：使用者要求 Word 相容的 Ctrl+= / Ctrl+Shift+=。
  //   下一則測試會強制它必須另有字母鍵備援，所以就算被瀏覽器或輸入法攔走也不會沒路走。
  for (const bad of ["Comma", "Period", "Slash", "Semicolon", "Quote", "BracketLeft", "BracketRight", "Backquote", "Minus"]) {
    ok(!src.includes(bad), `不可用 ${bad}`);
  }
});

test("BUG-024 用到標點鍵的功能，一定要另有一組「字母鍵」備援", () => {
  const letterEvents = new Set(
    MAP.filter((m) => /Key[A-Z]"|"[a-z]"/.test(m.combo.toString())).map((m) => m.event)
  );
  for (const m of MAP) {
    if (!/Equal|Comma|Period|Minus/.test(m.combo.toString())) continue;
    ok(letterEvents.has(m.event),
       `${m.key}（${m.event}）用了標點鍵卻沒有字母鍵備援 —— 被瀏覽器或輸入法攔走就沒路走了`);
  }
});

// ── B. 每個組合只能命中一條 ───────────────────────────
test("BUG-022【實測情境】Ctrl+Shift+字母 不可被舊的 Ctrl+字母 先攔走", () => {
  // 舊條目若沒排除 Shift，這兩個會先命中存檔／原始碼
  eq(matches(ev({ key: "S", code: "KeyS", shift: true })).join(","), "editor:subscript");
  eq(matches(ev({ key: "E", code: "KeyE", shift: true })).join(","), "editor:list-ordered");
});

test("BUG-022 不按 Shift 時仍是原本的功能", () => {
  eq(matches(ev({ key: "s", code: "KeyS" })).join(","), "note:save");
  eq(matches(ev({ key: "e", code: "KeyE" })).join(","), "source:toggle");
});

// 由顯示用鍵名還原出一個假的鍵盤事件（字母 → KeyX，等號 → Equal）
const CODE_OF = { "=": "Equal" };
const eventFor = (m) => {
  const shift = m.key.includes("Shift");
  const last = m.key.split("+").pop();
  const code = CODE_OF[last] || "Key" + last.toUpperCase();
  const key = code === "Equal" ? (shift ? "+" : "=") : (shift ? last.toUpperCase() : last.toLowerCase());
  return ev({ key, code, shift });
};

test("BUG-022 表裡每一條自己的組合都只命中它自己", () => {
  for (const m of MAP) {
    const hit = matches(eventFor(m));
    eq(hit.length, 1, `${m.key} 命中了 ${hit.length} 條：${hit.join(", ")}`);
    eq(hit[0], m.event, `${m.key} 命中的是 ${hit[0]}，應該是 ${m.event}`);
  }
});

test("BUG-022 沒按 Ctrl 時不可觸發任何一條（不能影響正常打字）", () => {
  for (const letter of ["s", "e", "l", "x", "k", "u", "n", "o", "m"]) {
    eq(matches(ev({ key: letter, code: "Key" + letter.toUpperCase(), ctrl: false })).length, 0);
    eq(matches(ev({ key: letter.toUpperCase(), code: "Key" + letter.toUpperCase(), shift: true, ctrl: false })).length, 0);
  }
});

// ── C. 不可撞到 Chrome 佔用的組合 ─────────────────────
test("BUG-022 不可用 Chrome 已佔用的 Ctrl+Shift+字母（按了也不會傳到網頁）", () => {
  // A搜尋分頁 B書籤列 C檢視元素 D全部加書籤 G往前找 I/J開發者工具
  // M切換設定檔 N無痕視窗 O書籤管理員 P列印 R強制重載 T復原分頁 W關閉視窗
  const taken = ["A", "B", "C", "D", "G", "I", "J", "M", "N", "O", "P", "R", "T", "W"];
  for (const m of MAP) {
    if (!m.key.includes("Shift")) continue;
    const letter = m.key.split("+").pop().toUpperCase();
    ok(!taken.includes(letter), `Ctrl+Shift+${letter} 是 Chrome 佔用的組合`);
  }
});
