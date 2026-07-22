/**
 * js/editor/preview-lang.js
 * ───────────────────────────────────────────────────────────────
 * 責任：判斷一個程式碼區塊該用哪種預覽（svg / mermaid / 都不是）。
 * 不做：不渲染、不碰 DOM（純判斷，故可自動測試）。
 *
 *   ★ 為什麼需要這個檔（BUG-006 的根因）：
 *     原本只認「語言標籤剛好等於 svg / mermaid」。但 AI 產生內容時標籤很不穩定 ——
 *     同樣是 SVG，可能標成 ```svg、```xml、```html，也可能整個沒標。
 *     標籤一不對就完全不渲染，即使程式碼本身完全正確。
 *     這就是使用者說「不是每個 SVG 都能被轉換」的原因：能不能轉取決於 AI 當下
 *     怎麼標，而不是內容對不對。
 *
 *   ★ 判斷順序：先看標籤（明確指定就聽它的），標籤不明確才看內容特徵。
 *     內容特徵訂得很嚴（必須以 <svg 開頭、或以 mermaid 圖表關鍵字開頭），
 *     避免把「想單純展示原始碼」的區塊誤判成要渲染。
 */

// mermaid 支援的圖表類型開頭關鍵字（11.x）。只認「第一個非空行的開頭」。
const MERMAID_KEYWORDS = [
  "flowchart", "graph", "sequencediagram", "classdiagram", "statediagram",
  "erdiagram", "journey", "gantt", "pie", "quadrantchart", "requirementdiagram",
  "gitgraph", "mindmap", "timeline", "sankey", "xychart", "block", "packet",
  "kanban", "architecture", "radar", "treemap", "c4context",
];

// 標籤明確就直接採用的對照
const EXPLICIT = { svg: "svg", mermaid: "mermaid", mmd: "mermaid" };

// 這些標籤（或空標籤）代表「AI 可能只是隨手標的」，允許再看內容判斷
const AMBIGUOUS = ["", "xml", "html", "markup", "text", "plaintext", "plain", "code", "vue"];

function firstMeaningfulLine(code) {
  for (const raw of String(code || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("<?xml") || line.startsWith("<!--")) continue; // 前置宣告/註解略過
    return line;
  }
  return "";
}

// 去掉開頭的 <?xml …?>、註解、DOCTYPE（可能有好幾個），再判斷本體。
function stripLeadingNoise(code) {
  let s = String(code || "").trim();
  for (;;) {
    const before = s;
    s = s
      .replace(/^<\?xml[\s\S]*?\?>\s*/i, "")
      .replace(/^<!--[\s\S]*?-->\s*/, "")
      .replace(/^<!DOCTYPE[^>]*>\s*/i, "");
    if (s === before) return s;
  }
}

/**
 * 內容看起來是不是完整的 SVG。
 *
 *   ★ 不能只看「第一行」。AI 常把開頭標籤拆成多行：
 *       <svg
 *         xmlns="..."
 *         width="600"
 *       >
 *     這時第一行 trim 完就只剩 `<svg`，後面沒有空白或 `>` 可比對，
 *     舊的判斷式會直接失敗（BUG-007）。改成對「去掉前置雜訊的整份內容」判斷。
 */
export function looksLikeSVG(code) {
  const s = stripLeadingNoise(code);
  if (!/^<svg(?=[\s>/]|$)/i.test(s)) return false;
  return /<\/svg\s*>/i.test(s);          // 要有收尾，避免半截內容
}

// ★ 這些 SVG 標籤走「HTML 解析」（innerHTML）會被轉成小寫而完全失效，
//   必須改走「XML 解析」才會正常。實測（DOMPurify 3.4.12 + HTML 解析）：
//   linearGradient / clipPath / textPath / feGaussianBlur / foreignObject 等都沒事，
//   只有 feDropShadow 會壞 —— 因為它是後來才加進 SVG 規格的，
//   不在 HTML 規格的「SVG 標籤大小寫校正表」裡。
export const HTML_BREAKING_SVG_TAGS = ["feDropShadow"];

/** 這段 SVG 是否含有「必須用 XML 解析才會正常」的標籤。 */
export function needsXmlParsing(code) {
  const s = String(code || "");
  return HTML_BREAKING_SVG_TAGS.some((t) => new RegExp("<" + t + "[\\s/>]", "i").test(s));
}

/** 內容看起來是不是 mermaid 圖表。 */
export function looksLikeMermaid(code) {
  const first = firstMeaningfulLine(code).toLowerCase();
  if (!first) return false;
  const head = first.split(/[\s:;{(-]/)[0];        // 取第一個詞（flowchart TD → flowchart）
  return MERMAID_KEYWORDS.includes(head);
}

/**
 * 決定這個程式碼區塊要用哪種預覽。
 * @param {string} language  圍欄上的語言標籤
 * @param {string} code      區塊內容
 * @returns {"svg"|"mermaid"|null}
 */
export function detectPreviewKind(language, code) {
  const lang = String(language || "").trim().toLowerCase();
  const body = String(code || "").trim();
  if (!body) return null;

  if (EXPLICIT[lang]) return EXPLICIT[lang];       // 標籤明確 → 聽標籤的

  if (AMBIGUOUS.includes(lang)) {                  // 標籤含糊 → 看內容
    if (looksLikeSVG(body)) return "svg";
    if (looksLikeMermaid(body)) return "mermaid";
  }

  return null;                                     // 其他語言（js/python…）維持一般程式碼區塊
}

export default { detectPreviewKind, looksLikeSVG, looksLikeMermaid, needsXmlParsing, HTML_BREAKING_SVG_TAGS };
