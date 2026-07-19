/**
 * js/clipboard/rules/code.js
 * ───────────────────────────────────────────────────────────────
 * 責任：<pre><code> 轉圍欄語法，盡量還原語言標記。
 * 依賴：無
 *
 * 不做：不做語法高亮（那是 render/highlight.js）；抓不到語言就不猜。
 *
 *   語言標記常見藏身處（依可靠度排序）：
 *     <code class="language-python"> / class="lang-python"  (最標準)
 *     <pre  class="language-python">
 *     <div/pre data-language="python" / data-lang="python"
 *     highlight.js 慣例：class="hljs language-python"
 */

function detectLang(pre) {
  const code = pre.querySelector("code") || pre;

  // 1. class 裡的 language-xxx / lang-xxx
  const cls = (code.className || "") + " " + (pre.className || "");
  const m = cls.match(/(?:language|lang)-([\w+#-]+)/i);
  if (m) return m[1];

  // 2. data-* 屬性
  const data =
    pre.getAttribute("data-language") ||
    pre.getAttribute("data-lang") ||
    code.getAttribute("data-language") ||
    code.getAttribute("data-lang");
  if (data) return data.trim();

  return "";
}

export const codeBlock = {
  filter(node) {
    return (
      node.nodeName === "PRE" &&
      node.firstChild &&
      // 有些站是 <pre><code>，有些是 <pre> 直接裝文字。兩者都接。
      (node.querySelector("code") || node.textContent)
    );
  },

  replacement(_content, node) {
    const codeEl = node.querySelector("code") || node;
    // 用 textContent 拿「原始碼文字」，不要拿 innerHTML —— 高亮用的
    // <span> 全部丟掉，只留純文字。這一步同時避免了「一字一行」類問題。
    const text = codeEl.textContent.replace(/\n$/, "");
    const lang = detectLang(node);

    // 圍欄長度：若內容本身含有 ```，用更長的圍欄包住，避免提早結束。
    let fence = "```";
    while (text.includes(fence)) fence += "`";

    return "\n\n" + fence + lang + "\n" + text + "\n" + fence + "\n\n";
  },
};

export default codeBlock;
