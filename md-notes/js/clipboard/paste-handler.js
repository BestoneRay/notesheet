/**
 * js/clipboard/paste-handler.js
 * ───────────────────────────────────────────────────────────────
 * 責任：攔截 paste，取出兩種 flavor，評分後決定用哪份，交給 state。
 * 輸入：DOM paste 事件
 * 輸出：呼叫 onResult({ markdown, source, scores })，並 preventDefault()
 * 依賴：./html-to-md
 *
 * 不做：不做 HTML->Markdown 的轉換細節（在 html-to-md）；不直接碰 state
 *       （由呼叫端把結果接到 state，方便測試）。
 *
 *   ★ 策略：不賭哪個 flavor 是乾淨的，兩份都拿、評分、挑贏的。
 *
 *     來源的複製功能有 bug（全選會壞、只選表格才對），但那只污染「它自己
 *     序列化的純文字」，沒有污染剪貼簿裡的 text/html（原始渲染 DOM）。
 *     所以我們永遠自己從 text/html 轉一份，再跟 text/plain 比分。
 *
 *     - 全選（他們給壞純文字）：html 轉出來的贏 -> 繞過他們的 bug
 *     - 只選表格（兩份都好）：分數接近，挑任一都對
 *     - 兩份都爛：不硬吐半成品，preserve 原文並標記，交給人看
 */

import { htmlToMarkdown } from "./html-to-md.js";

/**
 * 幫一段文字打「像不像乾淨 Markdown」的分數。純函數，可測。
 *
 * 加分：結構化 Markdown 訊號（表格、公式、標題、圍欄、清單）
 * 扣分：內容碎裂訊號（大量單字元的行 —— 公式被拆散的特徵）
 *
 * @param {string} text
 * @returns {{score:number, signals:object}}
 */
export function scoreMarkdown(text) {
  const s = String(text || "");
  if (!s.trim()) return { score: -Infinity, signals: { empty: true } };

  const lines = s.split("\n");

  const signals = {
    tablePipes: (s.match(/\|/g) || []).length,
    mathDelims: (s.match(/\$\$?[^$]/g) || []).length,
    headings: (s.match(/^#{1,6}\s/gm) || []).length,
    fences: (s.match(/```/g) || []).length,
    listItems: (s.match(/^\s*[-*+]\s/gm) || []).length,
    // 碎裂訊號：長度 1 且是符號 / 單字的行。公式被刮成純文字時就長這樣。
    fragmentLines: lines.filter((l) => {
      const t = l.trim();
      return t.length > 0 && t.length <= 2 && !/^[-*#>|]/.test(t);
    }).length,
    totalLines: lines.length,
  };

  let score = 0;
  score += signals.tablePipes * 2;     // 表格分隔號：強訊號
  score += signals.mathDelims * 3;     // $ 界定符：最強訊號（這正是痛點）
  score += signals.headings * 2;
  score += signals.fences * 2;
  score += signals.listItems * 1;

  // 碎裂懲罰：若碎裂行占比高，幾乎確定是被刮壞的純文字。
  const fragRatio = signals.fragmentLines / Math.max(1, signals.totalLines);
  if (fragRatio > 0.3) score -= signals.fragmentLines * 3;

  return { score, signals };
}

/**
 * 決定最終要用的 Markdown。純函數，可測 —— 不碰事件、不碰 DOM 事件。
 *
 * @param {string} html   text/html
 * @param {string} plain  text/plain
 * @returns {{ markdown:string, source:string, degraded:boolean, scores:object }}
 */
export function decide(html, plain) {
  const fromHtml = html ? htmlToMarkdown(html) : "";
  const scoreHtml = scoreMarkdown(fromHtml);
  const scorePlain = scoreMarkdown(plain);

  const scores = {
    html: scoreHtml.score,
    plain: scorePlain.score,
    signals: { html: scoreHtml.signals, plain: scorePlain.signals },
  };

  // html 轉出來只要含「任何結構化 Markdown 訊號」，就代表這是一次成功的轉換，
  // 即使內容短、總分被碎裂懲罰壓低也一樣。這種情況不算「爛」，直接採用。
  const hs = scoreHtml.signals;
  const htmlHasStructure =
    hs.mathDelims > 0 || hs.tablePipes > 0 || hs.fences > 0 || hs.headings > 0;

  // 兩份都幾乎沒有 Markdown 訊號、且都很碎 -> 才判定為「兩邊都爛」。
  const bothPoor =
    !htmlHasStructure &&
    scoreHtml.score <= 0 &&
    scorePlain.score <= 0 &&
    (scoreHtml.signals.fragmentLines > 3 || scorePlain.signals.fragmentLines > 3);

  if (bothPoor) {
    // 不硬吐半成品。保留「比較長、資訊比較多」的那份原文，並標記降級。
    const preserved =
      (plain || "").length >= (fromHtml || "").length ? plain : fromHtml;
    return { markdown: preserved || "", source: "preserved", degraded: true, scores };
  }

  // 正常情況：分數高者勝。平手時偏好 html（自己轉的，來源無關，較可靠）。
  if (scoreHtml.score >= scorePlain.score) {
    return { markdown: fromHtml, source: "html", degraded: false, scores };
  }
  return { markdown: plain, source: "plain", degraded: false, scores };
}

/**
 * 把貼上處理掛到一個元素上。
 *
 * @param {HTMLElement} target       要監聽 paste 的元素（通常是編輯區）
 * @param {(result)=>void} onResult  收到決定結果的回呼；result 見 decide() 回傳
 * @returns {()=>void}               解除監聽的函式
 */
export function attachPasteHandler(target, onResult) {
  function handler(e) {
    const cd = e.clipboardData || window.clipboardData;
    if (!cd) return; // 沒有剪貼簿資料，交給瀏覽器預設行為

    const html = cd.getData("text/html") || "";
    const plain = cd.getData("text/plain") || "";

    // 沒有任何內容就不攔，讓預設行為處理（例如貼圖片）。
    if (!html && !plain) return;

    e.preventDefault();
    onResult(decide(html, plain));
  }

  target.addEventListener("paste", handler);
  return () => target.removeEventListener("paste", handler);
}

export default attachPasteHandler;
