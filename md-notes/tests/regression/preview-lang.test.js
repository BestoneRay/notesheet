/**
 * tests/regression/preview-lang.test.js
 * ───────────────────────────────────────────────────────────────
 * 對應錯題：BUG-006「不是每個 SVG 都能被轉換」
 *
 * 守住的規則：
 *   能不能渲染，應該取決於「內容是什麼」，不是取決於「AI 當下怎麼標籤」。
 *   但也不能太寬 —— js / python 這類正常程式碼區塊絕不可被當成圖去渲染。
 */

import { test, ok, eq } from "../assert.js";
import { detectPreviewKind, looksLikeSVG, looksLikeMermaid } from "../../js/editor/preview-lang.js";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 60"><rect width="100" height="60"/></svg>';
const MMD = 'flowchart TD\n  A["開始"] --> B["結束"]';

// ── 標籤正確時照舊 ──────────────────────────────────
test("BUG-006 標籤 svg → svg 預覽", () => { eq(detectPreviewKind("svg", SVG), "svg"); });
test("BUG-006 標籤 mermaid → mermaid 預覽", () => { eq(detectPreviewKind("mermaid", MMD), "mermaid"); });
test("BUG-006 標籤大小寫不拘", () => { eq(detectPreviewKind("SVG", SVG), "svg"); });

// ── 核心：標籤錯了或沒標，內容對就要能渲染 ────────────
test("BUG-006【實測情境】標成 xml 的 SVG 仍要渲染", () => {
  eq(detectPreviewKind("xml", SVG), "svg");
});
test("BUG-006【實測情境】標成 html 的 SVG 仍要渲染", () => {
  eq(detectPreviewKind("html", SVG), "svg");
});
test("BUG-006【實測情境】完全沒標籤的 SVG 仍要渲染", () => {
  eq(detectPreviewKind("", SVG), "svg");
});
test("BUG-006 沒標籤的 mermaid 仍要渲染", () => {
  eq(detectPreviewKind("", MMD), "mermaid");
});
test("BUG-006 SVG 前面有 <?xml 宣告仍認得", () => {
  eq(detectPreviewKind("", '<?xml version="1.0"?>\n' + SVG), "svg");
});

// ── 不可過度接手 ────────────────────────────────────
test("BUG-006 js 程式碼不可被當成圖", () => {
  eq(detectPreviewKind("js", 'const svg = "<svg></svg>";'), null);
});
test("BUG-006 python 程式碼不可被當成圖", () => {
  eq(detectPreviewKind("python", "print('flowchart TD')"), null);
});
test("BUG-006 沒標籤的一般文字不可被當成圖", () => {
  eq(detectPreviewKind("", "這只是一段說明文字"), null);
});
test("BUG-006 只提到 svg 但不是 SVG → 不渲染", () => {
  eq(detectPreviewKind("", "我想畫一個 svg 圖"), null);
});

// ── 半截 / 壞內容 ───────────────────────────────────
test("BUG-006 沒有收尾 </svg> 不算 SVG（避免半截內容）", () => {
  ok(looksLikeSVG("<svg viewBox='0 0 1 1'><rect/>") === false);
});
test("BUG-006 空內容 → null", () => {
  eq(detectPreviewKind("svg", "   "), null);
});

// ── mermaid 關鍵字 ──────────────────────────────────
test("BUG-006 常見 mermaid 圖表類型都認得", () => {
  for (const s of ["sequenceDiagram\n A->>B: hi", "classDiagram\n A <|-- B", "gantt\n title x", "mindmap\n root"]) {
    ok(looksLikeMermaid(s) === true, `應認得：${s.slice(0, 20)}`);
  }
});
test("BUG-006 不是 mermaid 關鍵字開頭 → false", () => {
  ok(looksLikeMermaid("SELECT * FROM users") === false);
});

// ══════════════════════════════════════════════════════════════
// BUG-007：多行 <svg 開頭標籤 + feDropShadow 大小寫問題
// ══════════════════════════════════════════════════════════════
import { needsXmlParsing } from "../../js/editor/preview-lang.js";

// 使用者實際回報的格式：開頭標籤跨多行、有寬高與 style
const MULTILINE_SVG = `<svg 
  xmlns="http://www.w3.org/2000/svg" 
  width="600" 
  height="300" 
  viewBox="0 0 600 300" 
  style="max-width: 100%; height: auto;"
>
  <defs>
    <linearGradient id="canvasBg"><stop offset="0%" stop-color="#0f172a" /></linearGradient>
    <filter id="dropShadow"><feDropShadow dx="0" dy="16" stdDeviation="12" flood-color="#000"/></filter>
  </defs>
  <rect width="600" height="300" fill="url(#canvasBg)" rx="16" />
  <g transform="translate(100, 60)" filter="url(#dropShadow)">
    <text x="200" y="65" fill="#ffffff">3D DIMENSIONAL CARD</text>
  </g>
</svg>`;

test("BUG-007【實測情境】開頭標籤跨多行的 SVG 仍要認得", () => {
  ok(looksLikeSVG(MULTILINE_SVG) === true, "多行開頭標籤不可判斷失敗");
});

test("BUG-007【實測情境】多行 SVG 標成 xml 也要渲染", () => {
  eq(detectPreviewKind("xml", MULTILINE_SVG), "svg");
});

test("BUG-007【實測情境】多行 SVG 沒標籤也要渲染", () => {
  eq(detectPreviewKind("", MULTILINE_SVG), "svg");
});

test("BUG-007 <svg> 後面直接接 > 也認得", () => {
  ok(looksLikeSVG("<svg>\n<rect width='1' height='1'/>\n</svg>") === true);
});

test("BUG-007 開頭有 <?xml 宣告加多行標籤仍認得", () => {
  ok(looksLikeSVG('<?xml version="1.0"?>\n' + MULTILINE_SVG) === true);
});

test("BUG-007 開頭有註解仍認得", () => {
  ok(looksLikeSVG("<!-- 一張圖 -->\n" + MULTILINE_SVG) === true);
});

// ── feDropShadow：必須被標記為「要走 XML 解析」──────────
test("BUG-007 含 feDropShadow → 需要 XML 解析", () => {
  ok(needsXmlParsing(MULTILINE_SVG) === true);
});

test("BUG-007 一般 SVG（無 feDropShadow）→ 維持行內渲染", () => {
  ok(needsXmlParsing(SVG) === false, "不可讓正常的 SVG 改走 img 路徑");
});

test("BUG-007 feGaussianBlur 等其他濾鏡不需改路徑（HTML 解析不會壞）", () => {
  const s = '<svg xmlns="http://www.w3.org/2000/svg"><filter id="f"><feGaussianBlur stdDeviation="3"/></filter></svg>';
  ok(needsXmlParsing(s) === false);
});

test("BUG-007 大小寫不同的 fedropshadow 也要偵測到", () => {
  ok(needsXmlParsing('<svg><filter><fedropshadow dy="2"/></filter></svg>') === true);
});
