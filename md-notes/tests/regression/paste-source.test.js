/**
 * tests/regression/paste-source.test.js
 * ───────────────────────────────────────────────────────────────
 * 對應錯題：BUG-003「貼上 SVG 整段消失、Mermaid 與公式不渲染」
 *
 * 守住的規則：
 *   HTML 版本已缺損（程式碼內容不在裡面）→ 必須改用純文字 Markdown
 *   純文字有 $$ 公式                     → 必須改用純文字 Markdown
 *   一般 HTML 內容（沒這兩種問題）        → 維持原本 HTML 貼上，不可亂接手
 */

import { test, ok, eq } from "../assert.js";
import {
  shouldPreferPlainMarkdown,
  htmlLostFencedContent,
  hasDisplayMath,
  fencedBlocks,
} from "../../js/editor/paste-source.js";

// ── 圍欄擷取 ─────────────────────────────────────────
test("BUG-003 能取出圍欄程式碼區塊的內容", () => {
  const plain = "說明\n\n```svg\n<svg viewBox=\"0 0 10 10\"><rect/></svg>\n```\n\n結尾";
  const blocks = fencedBlocks(plain);
  ok(blocks.length === 1, "應取出 1 個區塊");
  ok(blocks[0].includes("<svg"), "內容應包含 svg");
});

test("BUG-003 多個圍欄都要取出", () => {
  const plain = "```mermaid\nflowchart TD\n  A --> B\n```\n\n```svg\n<svg><circle/></svg>\n```";
  ok(fencedBlocks(plain).length === 2);
});

// ── 核心情境：Gemini 的 HTML 版本程式碼區塊是空的 ──────
test("BUG-003【實測情境】HTML 的程式碼區塊是空的 → 改用純文字", () => {
  const plain = [
    "## 系統架構簡介",
    "",
    "```mermaid",
    "flowchart TD",
    '  A["使用者輸入"] --> B["特徵擷取"]',
    "```",
  ].join("\n");
  // Gemini 實際給的 HTML：外殼在、程式碼內容不在
  const html = '<h2>系統架構簡介</h2><div class="code-block"><div class="header">程式碼片段</div><pre></pre></div>';
  ok(htmlLostFencedContent(plain, html) === true, "應偵測到 HTML 缺損");
  ok(shouldPreferPlainMarkdown(plain, html) === true, "應改用純文字");
});

test("BUG-003【實測情境】SVG 原始碼不在 HTML 裡 → 改用純文字", () => {
  const plain = '```svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><rect width="200" height="120"/></svg>\n```';
  const html = '<div class="code-block"><div class="header">SVG</div><pre></pre></div>';
  ok(shouldPreferPlainMarkdown(plain, html) === true);
});

// ── HTML 完整時不可亂接手 ─────────────────────────────
test("BUG-003 HTML 完整帶著程式碼內容 → 維持原本 HTML 貼上", () => {
  const plain = '```js\nconsole.log("hello world")\n```';
  const html = '<pre><code>console.log("hello world")</code></pre>';
  ok(htmlLostFencedContent(plain, html) === false, "沒缺損就不該判缺損");
  ok(shouldPreferPlainMarkdown(plain, html) === false, "不可接手");
});

test("BUG-003 HTML 把程式碼跳脫過（&lt;svg）仍算完整", () => {
  const plain = '```svg\n<svg viewBox="0 0 10 10"><rect width="10"/></svg>\n```';
  const html = "<pre><code>&lt;svg viewBox=&quot;0 0 10 10&quot;&gt;&lt;rect width=&quot;10&quot;/&gt;&lt;/svg&gt;</code></pre>";
  ok(htmlLostFencedContent(plain, html) === false, "跳脫字元不該被誤判成缺損");
});

test("BUG-003 一般網頁內容（無圍欄、無公式）→ 不接手", () => {
  const plain = "這是一段普通文字，有粗體與連結。";
  const html = "<p>這是一段<strong>普通</strong>文字，有粗體與<a href='#'>連結</a>。</p>";
  ok(shouldPreferPlainMarkdown(plain, html) === false, "不可搶走一般 HTML 貼上");
});

test("BUG-003 純表格 HTML → 不接手（交給既有表格處理）", () => {
  const plain = "a\tb\n1\t2";
  const html = "<table><tr><td>a</td><td>b</td></tr></table>";
  ok(shouldPreferPlainMarkdown(plain, html) === false);
});

// ── 公式 ─────────────────────────────────────────────
test("BUG-003 有 $$ 區塊公式 → 改用純文字（否則只會變字面文字）", () => {
  const plain = "高斯積分：\n\n$$I = \\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}$$";
  const html = "<p>高斯積分：</p><p>$$I = \\int_{-\\infty}^{\\infty} e^{-x^2} dx = \\sqrt{\\pi}$$</p>";
  ok(hasDisplayMath(plain) === true);
  ok(shouldPreferPlainMarkdown(plain, html) === true);
});

test("BUG-003 只有 $ 行內公式、沒有 $$ → 不接手（保守）", () => {
  const plain = "質能方程式 $E = mc^2$ 很有名。";
  const html = "<p>質能方程式 $E = mc^2$ 很有名。</p>";
  ok(hasDisplayMath(plain) === false);
  ok(shouldPreferPlainMarkdown(plain, html) === false);
});

test("BUG-003 空的 $$$$ 不算公式", () => {
  ok(hasDisplayMath("$$$$") === false);
});

// ── 邊界 ─────────────────────────────────────────────
test("BUG-003 沒有純文字可用 → 不接手", () => {
  ok(shouldPreferPlainMarkdown("", "<p>x</p>") === false);
  ok(shouldPreferPlainMarkdown("   ", "<p>x</p>") === false);
});

test("BUG-003 沒有 HTML（純文字貼上）帶圍欄 → 接手，確保解析成 Markdown", () => {
  const plain = "```mermaid\nflowchart TD\n  A --> B\n```";
  ok(shouldPreferPlainMarkdown(plain, "") === true);
});

// ══════════════════════════════════════════════════════════════
// BUG-008：改用 ProseMirror 官方 handlePaste 後的接手判斷
// 「回傳 false = 交回原本流程」是安全預設，任何不確定都必須回 false。
// ══════════════════════════════════════════════════════════════
import { shouldHandlePaste } from "../../js/editor/paste-source.js";

test("BUG-008 有檔案（貼圖）→ 不接手，交給圖片流程", () => {
  const plain = "```mermaid\nflowchart TD\n  A --> B\n```";
  ok(shouldHandlePaste({ fileCount: 1, plain, html: "" }) === false, "有檔案時絕不可接手");
});

test("BUG-008 缺料的 HTML + 無檔案 → 接手", () => {
  const plain = "```svg\n<svg viewBox='0 0 9 9'><rect width='9' height='9'/></svg>\n```";
  const html = '<div class="code-block"><pre></pre></div>';
  ok(shouldHandlePaste({ fileCount: 0, plain, html }) === true);
});

test("BUG-008 一般 HTML 內容 → 不接手", () => {
  ok(shouldHandlePaste({ fileCount: 0, plain: "普通文字", html: "<p>普通文字</p>" }) === false);
});

test("BUG-008 完全沒有參數 → 不接手（安全預設）", () => {
  ok(shouldHandlePaste() === false, "沒資訊時必須回 false");
  ok(shouldHandlePaste({}) === false);
});

test("BUG-008 有 $$ 公式且無檔案 → 接手", () => {
  const plain = "公式：\n\n$$E = mc^2$$";
  ok(shouldHandlePaste({ fileCount: 0, plain, html: "<p>公式：</p><p>$$E = mc^2$$</p>" }) === true);
});

// ══════════════════════════════════════════════════════════════
// BUG-009：貼上裸 SVG 被 Markdown 語法拆爛
// 實測（markdown-it）確認的破壞規則：
//   - 獨立一行的 `>`        → 引言區塊（多行 <svg …> 的收尾就這樣不見）
//   - 空行後縮排 4 空白的行 → 程式碼區塊（內容被切成一段一段）
// ══════════════════════════════════════════════════════════════
import { isRawSVGPaste, toMarkdownForPaste } from "../../js/editor/paste-source.js";

// 使用者實際貼上的形狀：多行開頭標籤、收尾 > 獨立一行、內層縮排 4 空白
const RAW_MULTILINE_SVG = `<svg
  xmlns="http://www.w3.org/2000/svg"
  width="600"
  style="max-width: 100%; height: auto;"
>
  <defs>
    <linearGradient id="canvasBg"><stop offset="0%" stop-color="#0f172a" /></linearGradient>

    <filter id="dropShadow">
      <feDropShadow dx="0" dy="16" stdDeviation="12" flood-color="#000000"/>
    </filter>
  </defs>
  <rect width="600" height="300" fill="url(#canvasBg)" rx="16" />
</svg>`;

test("BUG-009【實測情境】裸 SVG 會被認出來", () => {
  ok(isRawSVGPaste(RAW_MULTILINE_SVG) === true);
});

test("BUG-009【實測情境】裸 SVG 會被包成 ```svg 圍欄", () => {
  const out = toMarkdownForPaste(RAW_MULTILINE_SVG);
  ok(out.startsWith("```svg\n"), "開頭要是 ```svg 圍欄");
  ok(out.trimEnd().endsWith("```"), "結尾要收圍欄");
  ok(out.includes("feDropShadow"), "內容要完整保留（含 camelCase）");
  ok(out.includes("<svg"), "開頭標籤要在");
});

test("BUG-009【實測情境】裸 SVG 一定要接手，不能交給 Markdown 解析", () => {
  ok(shouldHandlePaste({ fileCount: 0, plain: RAW_MULTILINE_SVG, html: "" }) === true);
});

test("BUG-009 已經有 ```svg 圍欄的內容不可再包一層", () => {
  const already = "```svg\n<svg viewBox='0 0 9 9'><rect width='9'/></svg>\n```";
  ok(isRawSVGPaste(already) === false, "已包圍欄的不算裸 SVG");
  eq(toMarkdownForPaste(already), already);
});

test("BUG-009 一般 Markdown 文字原樣送出，不可被包成 SVG", () => {
  const md = "## 標題\n\n這是一段文字。";
  eq(toMarkdownForPaste(md), md);
  ok(isRawSVGPaste(md) === false);
});

test("BUG-009 提到 svg 但不是 SVG 的文字 → 不包", () => {
  const t = "我想畫一個 <svg> 圖，但還沒寫好";
  ok(isRawSVGPaste(t) === false, "沒有收尾 </svg> 就不算");
});

test("BUG-009 有檔案時仍優先交給圖片流程", () => {
  ok(shouldHandlePaste({ fileCount: 1, plain: RAW_MULTILINE_SVG, html: "" }) === false);
});

test("BUG-009 空字串安全處理", () => {
  eq(toMarkdownForPaste(""), "");
  ok(isRawSVGPaste("") === false);
});
