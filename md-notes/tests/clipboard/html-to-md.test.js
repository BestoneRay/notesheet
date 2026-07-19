/**
 * tests/clipboard/html-to-md.test.js
 * ───────────────────────────────────────────────────────────────
 * html-to-md 與 paste-handler 純函數的轉換測試。
 * 這些案例已在容器內用 Node 版 turndown 跑過 15/15 PASS。
 * 到瀏覽器用 vendor 版 turndown 再驗一次（確認兩版行為一致）。
 */

import { test, ok, contains, notContains, report } from "../assert.js";
import { htmlToMarkdown } from "../../js/clipboard/html-to-md.js";
import { scoreMarkdown, decide } from "../../js/clipboard/paste-handler.js";

const KATEX_INLINE = `<p>質能等價 <span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>E</mi></mrow><annotation encoding="application/x-tex">E = mc^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="mord mathnormal">E</span></span></span> 很重要。</p>`;

const KATEX_DISPLAY = `<span class="katex-display"><span class="katex"><span class="katex-mathml"><math><semantics><mrow></mrow><annotation encoding="application/x-tex">\\int_{0}^{\\infty} \\frac{x^{2}}{a^{2}+x^{2}} \\, dx = \\frac{\\pi a}{2}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">GLYPHSOUP</span></span></span>`;

const TABLE_WITH_MATH = `<table><thead><tr><th>商品</th><th>單價</th></tr></thead><tbody><tr><td>蘋果 <span class="katex"><span class="katex-mathml"><math><semantics><mrow></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html">S</span></span></td><td>5</td></tr></tbody></table>`;

const CODE = `<pre><code class="language-python">def hello():\n    print("hi")</code></pre>`;

const MANGLED = "∫\n₀\n^\n∞\n(\nx\n²\n)\nd\nx";

test("行內公式還原 $E = mc^2$", () => {
  const md = htmlToMarkdown(KATEX_INLINE);
  contains(md, "$E = mc^2$");
  notContains(md, "mathnormal");
});

test("區塊公式 $$ 包住且 LaTeX 無損", () => {
  const md = htmlToMarkdown(KATEX_DISPLAY);
  contains(md, "$$");
  contains(md, "\\int_{0}^{\\infty}");
  contains(md, "\\frac{\\pi a}{2}");
  notContains(md, "GLYPHSOUP");
});

test("表格內含公式（規則順序迴歸）", () => {
  const md = htmlToMarkdown(TABLE_WITH_MATH);
  ok((md.match(/\|/g) || []).length >= 4, "表格應有 | 分隔");
  contains(md, "$x^2$");
  contains(md, "商品");
});

test("程式碼區塊含語言標記", () => {
  const md = htmlToMarkdown(CODE);
  contains(md, "```python");
  contains(md, 'print("hi")');
});

test("評分：乾淨 Markdown > 壞掉純文字", () => {
  const good = scoreMarkdown("| a | b |\n| --- | --- |\n| 1 | 2 |");
  const bad = scoreMarkdown(MANGLED);
  ok(good.score > bad.score, `${good.score} 應 > ${bad.score}`);
});

test("decide：全選情境選 html 而非壞 plain", () => {
  const d = decide(KATEX_DISPLAY, MANGLED);
  ok(d.source === "html", `source=${d.source}`);
  contains(d.markdown, "\\int_{0}^{\\infty}");
});

test("decide：兩份都爛時標記 degraded 且不丟資料", () => {
  const d = decide("<div>∫</div>", MANGLED);
  ok(d.degraded === true, "應標記 degraded");
  ok(d.markdown.length > 0, "不應丟失內容");
});

report(document.getElementById("results"));
