/**
 * tests/regression/tree-drop.test.js
 * ───────────────────────────────────────────────────────────────
 * BUG-018：檔案樹無法上下移動、無法把項目放進資料夾。
 * BUG-019 / BUG-020：上下標與程式碼區塊的 Markdown 產生。
 *
 *   釘住的性質：
 *     1. 絕不允許把資料夾搬進它自己底下（會做出接不回來的迴圈）
 *     2. 跨層時不可以走「排序」（順序是存在同一個父層底下的）
 *     3. 拖到檔案身上不可以變成「放進去」（檔案沒有裡面）
 *     4. 已經在目標資料夾裡就不動作（免得白跑一趟檔案搬移）
 *     5. 上下標與程式碼區塊產生的 Markdown 內容一字不改
 */

import { test, ok, eq } from "../assert.js";
import { dropZone, planTreeDrop, moveInList, collectMoveTargets } from "../../js/ui/tree-drop.js";
import { buildInlineTag, buildCodeBlock, INLINE_TAGS } from "../../js/editor/text-format.js";

// ── dropZone ─────────────────────────────────────────
test("BUG-018 資料夾列分三段：上緣排序前、中間放進去、下緣排序後", () => {
  eq(dropZone(0.1, true), "before");
  eq(dropZone(0.5, true), "inside");
  eq(dropZone(0.9, true), "after");
});

test("BUG-018 檔案列只有上下兩段，沒有「裡面」", () => {
  eq(dropZone(0.1, false), "before");
  eq(dropZone(0.4, false), "before");
  eq(dropZone(0.6, false), "after");
  eq(dropZone(0.9, false), "after");
});

test("BUG-018 比例超出範圍或不是數字都安全處理", () => {
  eq(dropZone(-5, true), "before");
  eq(dropZone(99, true), "after");
  eq(dropZone(NaN, true), "inside");
  eq(dropZone(undefined, false), "after");
});

// ── planTreeDrop：搬進資料夾 ──────────────────────────
test("BUG-018【核心情境】把根目錄的筆記拖進資料夾", () => {
  const p = planTreeDrop({ dragPath: "筆記.md", targetPath: "專案", targetKind: "folder", zone: "inside" });
  eq(p.action, "move");
  eq(p.newPath, "專案/筆記.md");
});

test("BUG-018 從一個資料夾搬到另一個資料夾", () => {
  const p = planTreeDrop({ dragPath: "甲/筆記.md", targetPath: "乙/丙", targetKind: "folder", zone: "inside" });
  eq(p.action, "move");
  eq(p.newPath, "乙/丙/筆記.md");
});

test("BUG-018 資料夾也能搬進別的資料夾", () => {
  const p = planTreeDrop({ dragPath: "甲", targetPath: "乙", targetKind: "folder", zone: "inside" });
  eq(p.action, "move");
  eq(p.newPath, "乙/甲");
});

// ── planTreeDrop：安全守衛 ────────────────────────────
test("BUG-018【最重要】絕不可把資料夾搬進它自己底下", () => {
  eq(planTreeDrop({ dragPath: "甲", targetPath: "甲/乙", targetKind: "folder", zone: "inside" }).action, "none");
  eq(planTreeDrop({ dragPath: "甲", targetPath: "甲/乙/丙", targetKind: "folder", zone: "inside" }).action, "none");
});

test("BUG-018 名稱前綴相同但不是子層，不可以被誤擋", () => {
  // 「甲二」不是「甲」的子資料夾，這個搬移應該成立
  const p = planTreeDrop({ dragPath: "甲", targetPath: "甲二", targetKind: "folder", zone: "inside" });
  eq(p.action, "move");
  eq(p.newPath, "甲二/甲");
});

test("BUG-018 拖到檔案身上不會變成「放進去」", () => {
  eq(planTreeDrop({ dragPath: "a.md", targetPath: "b.md", targetKind: "note", zone: "inside" }).action, "none");
});

test("BUG-018 已經在那個資料夾裡了就不動作", () => {
  eq(planTreeDrop({ dragPath: "專案/筆記.md", targetPath: "專案", targetKind: "folder", zone: "inside" }).action, "none");
});

test("BUG-018 拖到自己身上不動作", () => {
  eq(planTreeDrop({ dragPath: "a.md", targetPath: "a.md", targetKind: "note", zone: "before" }).action, "none");
});

test("BUG-018 空值安全處理", () => {
  eq(planTreeDrop({}).action, "none");
  eq(planTreeDrop().action, "none");
  eq(planTreeDrop({ dragPath: "a.md", targetPath: "" }).action, "none");
});

// ── planTreeDrop：同層排序 ────────────────────────────
test("BUG-018 同層上下排序照常運作", () => {
  const up = planTreeDrop({ dragPath: "b.md", targetPath: "a.md", targetKind: "note", zone: "before" });
  eq(up.action, "reorder"); eq(up.below, false);
  const down = planTreeDrop({ dragPath: "a.md", targetPath: "b.md", targetKind: "note", zone: "after" });
  eq(down.action, "reorder"); eq(down.below, true);
});

test("BUG-018 子資料夾內也能同層排序", () => {
  eq(planTreeDrop({ dragPath: "甲/a.md", targetPath: "甲/b.md", targetKind: "note", zone: "after" }).action, "reorder");
});

test("BUG-018 跨層不可以走排序（順序是存在同一個父層底下的）", () => {
  eq(planTreeDrop({ dragPath: "a.md", targetPath: "甲/b.md", targetKind: "note", zone: "before" }).action, "none");
  eq(planTreeDrop({ dragPath: "甲/a.md", targetPath: "乙/b.md", targetKind: "note", zone: "after" }).action, "none");
});

// ── 上下標 ───────────────────────────────────────────
test("BUG-019 上下標用 <sub> / <sup>（GFM 唯一可行的寫法）", () => {
  eq(buildInlineTag("sub", "2"), "<sub>2</sub>");
  eq(buildInlineTag("sup", "2"), "<sup>2</sup>");
});

test("BUG-019 內容一字不改，含中文與空白", () => {
  eq(buildInlineTag("sub", "甲 乙"), "<sub>甲 乙</sub>");
});

test("BUG-019 沒有選取文字時插入空殼，讓使用者接著打", () => {
  eq(buildInlineTag("sup", ""), "<sup></sup>");
  eq(buildInlineTag("sup", null), "<sup></sup>");
});

test("BUG-019 只開放 sub / sup，不做成通用 HTML 插入器", () => {
  eq(INLINE_TAGS.join(","), "sub,sup");
  eq(buildInlineTag("script", "x"), null);
  eq(buildInlineTag("div", "x"), null);
  eq(buildInlineTag("", "x"), null);
});

// ── 程式碼區塊 ────────────────────────────────────────
test("BUG-020 產生標準的圍欄程式碼區塊", () => {
  eq(buildCodeBlock("print(1)", "python"), "```python\nprint(1)\n```");
  eq(buildCodeBlock("x", ""), "```\nx\n```");
});

test("BUG-020 空段落也能建立空的程式碼區塊", () => {
  eq(buildCodeBlock("", ""), "```\n\n```");
});

test("BUG-020 語言標記只留安全字元（不讓奇怪內容跑進圍欄那一行）", () => {
  eq(buildCodeBlock("x", "py thon`\n```"), "```python\nx\n```");
});

test("BUG-020 CRLF 收斂成 LF（磁碟格式要乾淨）", () => {
  eq(buildCodeBlock("a\r\nb", ""), "```\na\nb\n```");
});

test("BUG-020 內容含反引號也照原樣保留（圍欄本身不會被破壞）", () => {
  ok(buildCodeBlock("a `b` c", "").includes("a `b` c"), "內容一字不改");
});

// ── BUG-025：⋯ 選單的「上移／下移／移到資料夾」 ──────────
// 拖曳雖然做得到，但沒有看得見的入口，使用者以為功能沒做。
// 這些是選單背後的純運算。

test("BUG-025 上移／下移就是與相鄰項對調", () => {
  eq(moveInList(["a", "b", "c"], "b", -1).join(","), "b,a,c");
  eq(moveInList(["a", "b", "c"], "b", 1).join(","), "a,c,b");
});

test("BUG-025 已在最上／最下就回 null（呼叫端顯示提示，不動資料）", () => {
  eq(moveInList(["a", "b"], "a", -1), null);
  eq(moveInList(["a", "b"], "b", 1), null);
});

test("BUG-025 找不到項目或輸入不合法都回 null", () => {
  eq(moveInList(["a"], "z", 1), null);
  eq(moveInList(null, "a", 1), null);
  eq(moveInList(undefined, "a", -1), null);
});

test("BUG-025 不可就地改動傳進來的陣列（順序是共用狀態）", () => {
  const src = ["a", "b", "c"];
  moveInList(src, "b", -1);
  eq(src.join(","), "a,b,c");
});

// collectMoveTargets
const TREE = {
  folders: [
    { name: "甲", path: "甲", folders: [{ name: "甲一", path: "甲/甲一", folders: [], files: [] }], files: [] },
    { name: "乙", path: "乙", folders: [], files: [] },
  ],
  files: [],
};

test("BUG-025 根目錄的筆記可以搬到任何資料夾", () => {
  const t = collectMoveTargets(TREE, "note.md").map((x) => x.path);
  eq(t.join(","), "甲,甲/甲一,乙");     // 不含「根目錄」，因為它已經在根目錄
});

test("BUG-025 資料夾裡的筆記可以搬回根目錄", () => {
  const t = collectMoveTargets(TREE, "甲/note.md").map((x) => x.path);
  ok(t.includes(""), "要有根目錄這個選項");
  ok(!t.includes("甲"), "已經在甲裡面了，不該再列出甲");
});

test("BUG-025【最重要】資料夾不可以搬進自己底下", () => {
  const t = collectMoveTargets(TREE, "甲").map((x) => x.path);
  ok(!t.includes("甲"), "不可搬到自己");
  ok(!t.includes("甲/甲一"), "不可搬進自己的子資料夾");
  ok(t.includes("乙"), "搬到別的資料夾要可以");
});

test("BUG-025 空樹／空值安全處理", () => {
  eq(collectMoveTargets(null, "a.md").length, 0);   // 只有根目錄，但 a.md 已在根目錄 → 0
  eq(collectMoveTargets({ folders: [] }, "甲/a.md").map((x) => x.path).join(","), "");
});
