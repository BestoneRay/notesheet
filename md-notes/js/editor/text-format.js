/**
 * js/editor/text-format.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把「上標／下標／程式碼區塊」算成要插入的 Markdown 字串。
 * 不做：不碰 DOM、不插入內容（純函式，故可完整自動測試）。
 *
 * ═══ 上下標為什麼用 <sub> / <sup>（BUG-019）═══
 *
 *   容器實測 remark + remark-gfm 的三種寫法：
 *
 *     H~2~O            → 變成 H~~2~~O   ❌ 被 GFM 當成**刪除線**吃掉
 *     x^2^             → 原樣不動        ❌ 沒有外掛就不會變上標
 *     H<sub>2</sub>O   → 往返完全無損    ✅ Obsidian / GitHub 都正確渲染
 *
 *   所以走 `<sub>` / `<sup>` 行內 HTML —— 這也是 GitHub 官方文件建議的寫法。
 *
 *   ★ 已知限制（誠實說明）：Milkdown 的行內 HTML 節點會把標籤當**字面文字**顯示
 *     （見 BUG-017 的根因），所以編輯畫面上會看到 `<sub>` 這幾個字。
 *     css/milkdown-overrides.css 已把它做成灰底等寬的小標記，不會跟正文混淆。
 *     磁碟格式則完全標準，這符合本專案「磁碟格式乾淨可攜優先」的原則。
 *
 * ═══ 程式碼區塊為什麼需要快捷鍵（BUG-020）═══
 *
 *   官方輸入規則是 /^```([a-z]*)?[\s\n]$/ —— 要打得出三個反引號。
 *   但注音輸入法的 `` ` `` 鍵是「˙」（輕聲），中文模式下打不出來（同 BUG-014）。
 *   而且反引號若只是段落中的字面文字，序列化時每個都會被跳脫成 `\``，
 *   使用者看到的「/」其實是反斜線。→ 提供快捷鍵，根本不必打那三個字元。
 */

/** 支援的行內標籤。刻意只開這兩個 —— 不做成通用的 HTML 插入器。 */
export const INLINE_TAGS = ["sub", "sup"];

/**
 * 把一段文字包成 <sub> 或 <sup>。
 * @param {"sub"|"sup"} tag
 * @param {string} text  選取的文字（可為空，代表先插空殼再讓使用者打字）
 * @returns {string|null} Markdown 字串；標籤不認得時回 null（呼叫端不動作）
 */
export function buildInlineTag(tag, text) {
  if (!INLINE_TAGS.includes(tag)) return null;
  // 內容一字不改。★ 不做跳脫：這是行內 HTML，內容本來就照原樣寫進 .md。
  return `<${tag}>${String(text ?? "")}</${tag}>`;
}

/**
 * 把一段文字包成圍欄程式碼區塊。
 * @param {string} text  這一段原本的文字（可為空）
 * @param {string} lang  語言標記（可省略）
 * @returns {string}
 */
export function buildCodeBlock(text, lang) {
  const language = String(lang ?? "").trim().replace(/[^\w+#-]/g, "");
  const body = String(text ?? "").replace(/\r\n?/g, "\n");
  return "```" + language + "\n" + body + "\n```";
}

export default { INLINE_TAGS, buildInlineTag, buildCodeBlock };
