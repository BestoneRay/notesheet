/**
 * tests/regression/katex-clip.test.js
 * ───────────────────────────────────────────────────────────────
 * BUG-016：從 KaTeX 渲染畫面複製公式，貼上後同一條公式重複出現三次。
 *
 *   ★ 下面的 KATEX_PLAIN 不是我編的，是用專案 vendor 裡的 KaTeX 實際跑出來的：
 *       katex.renderToString("E = mc^2") 的 textContent
 *         → "E=mc2E = mc^2E=mc2"
 *     三段分別是：MathML 文字 / 原始 LaTeX / 字形文字。
 *
 *   釘住的性質：
 *     1. 沒有 annotation 就絕不接手（沒有無損還原的依據）
 *     2. 前後找不到重複的渲染文字就不動（寧可原樣，不亂改）
 *     3. 修好之後不可以殘留任何一份渲染文字
 *     4. 一般文字裡剛好出現公式字樣時不可以誤傷
 */

import { test, ok, eq, contains, notContains } from "../assert.js";
import {
  hasKatexHTML, extractTexList, renditionLength, repairKatexPlain,
} from "../../js/editor/katex-clip.js";

// vendor KaTeX 實跑出來的結果
const TEX = "E = mc^2";
const RENDERED = "E=mc2";
const KATEX_PLAIN = RENDERED + TEX + RENDERED;      // "E=mc2E = mc^2E=mc2"
const KATEX_HTML =
  '<span class="katex"><span class="katex-mathml"><math><semantics><mrow>…</mrow>' +
  '<annotation encoding="application/x-tex">E = mc^2</annotation></semantics></math></span>' +
  '<span class="katex-html" aria-hidden="true">…</span></span>';

// ── hasKatexHTML：只認 annotation ─────────────────────
test("BUG-016 有 annotation 才算 KaTeX 來源", () => {
  ok(hasKatexHTML(KATEX_HTML), "有 annotation 要判定為 KaTeX");
});

test("BUG-016 只有 class=katex 但沒有 annotation → 不接手", () => {
  ok(!hasKatexHTML('<span class="katex"><span class="katex-html">E=mc2</span></span>'),
     "沒有原始 LaTeX 就沒有還原依據，不可接手");
});

test("BUG-016 一般 HTML／空值不會誤判", () => {
  ok(!hasKatexHTML("<p>這是一段普通文字</p>"));
  ok(!hasKatexHTML(""));
  ok(!hasKatexHTML(null));
});

// ── extractTexList ───────────────────────────────────
test("BUG-016 抽得出原始 LaTeX", () => {
  const list = extractTexList(KATEX_HTML);
  eq(list.length, 1);
  eq(list[0].tex, TEX);
  eq(list[0].display, false);
});

test("BUG-016 區塊公式（katex-display）要標成 display", () => {
  const html = '<span class="katex-display"><span class="katex"><math>' +
    '<annotation encoding="application/x-tex">\\int_0^1 x dx</annotation></math></span></span>';
  const list = extractTexList(html);
  eq(list.length, 1);
  eq(list[0].display, true);
});

test("BUG-016 多段公式依出現順序抽出", () => {
  const html =
    '<annotation encoding="application/x-tex">a+b</annotation>' +
    '<annotation encoding="application/x-tex">c+d</annotation>';
  eq(extractTexList(html).map((x) => x.tex).join(","), "a+b,c+d");
});

test("BUG-016 HTML 跳脫字元要還原（不然 LaTeX 會壞掉）", () => {
  const html = '<annotation encoding="application/x-tex">a &lt; b &amp;&amp; c &gt; d</annotation>';
  eq(extractTexList(html)[0].tex, "a < b && c > d");
});

// ── renditionLength ──────────────────────────────────
test("BUG-016 找得出前後那段重複的渲染文字", () => {
  eq(renditionLength(RENDERED, RENDERED, TEX.length), RENDERED.length);
});

test("BUG-016 前後不重複時回 0（代表不是三份結構）", () => {
  eq(renditionLength("前面文字", "後面文字", 5), 0);
});

test("BUG-016 長度有上限，不會把一大段前後文誤吃掉", () => {
  const long = "一".repeat(500);
  ok(renditionLength(long, long, 2) <= 2 * 3 + 16, "重複長度不可超過上限");
});

// ── repairKatexPlain：核心 ────────────────────────────
test("BUG-016【實測情境】三份重複的行內公式修回 $…$", () => {
  const out = repairKatexPlain(KATEX_PLAIN, extractTexList(KATEX_HTML));
  eq(out, "$E = mc^2$");
});

test("BUG-016 修好之後不可殘留任何一份渲染文字", () => {
  const out = repairKatexPlain("前文" + KATEX_PLAIN + "後文", extractTexList(KATEX_HTML));
  eq(out, "前文$E = mc^2$後文");
  notContains(out, RENDERED + TEX);   // 不可還有「渲染文字緊接原始碼」的殘留
});

test("BUG-016 區塊公式修成 $$ 區塊", () => {
  const html = '<span class="katex-display"><math>' +
    '<annotation encoding="application/x-tex">x^2</annotation></math></span>';
  const out = repairKatexPlain("x2x^2x2", extractTexList(html));
  contains(out, "$$");
  contains(out, "x^2");
});

test("BUG-016 同一段文字有兩條公式，兩條都要修", () => {
  const html =
    '<annotation encoding="application/x-tex">a+b</annotation>' +
    '<annotation encoding="application/x-tex">c-d</annotation>';
  const plain = "ab" + "a+b" + "ab" + "，還有" + "cd" + "c-d" + "cd";
  eq(repairKatexPlain(plain, extractTexList(html)), "$a+b$，還有$c-d$");
});

test("BUG-016 純文字裡沒有那段 LaTeX → 原樣不動", () => {
  const plain = "這段文字裡完全沒有公式";
  eq(repairKatexPlain(plain, extractTexList(KATEX_HTML)), plain);
});

test("BUG-016 有 LaTeX 但前後沒有重複渲染 → 原樣不動（不亂猜）", () => {
  // 使用者手打的 LaTeX，本來就沒有三份結構，不可以動它
  const plain = "公式是 E = mc^2 沒錯";
  eq(repairKatexPlain(plain, extractTexList(KATEX_HTML)), plain);
});

test("BUG-016 空的 texList／空輸入安全處理", () => {
  eq(repairKatexPlain("abc", []), "abc");
  eq(repairKatexPlain("abc", null), "abc");
  eq(repairKatexPlain("", extractTexList(KATEX_HTML)), "");
  eq(repairKatexPlain(null, []), "");
});
