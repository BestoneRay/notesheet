/**
 * js/editor/list-format.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把「要套用哪種清單」這件事算成一個明確的動作計畫。
 * 不做：不碰 DOM、不碰 ProseMirror、不插入內容（純函式，故可自動測試）。
 *
 * ═══ 為什麼需要這個檔（BUG-014 的根因）═══
 *
 *   使用者回報「中文模式下 `1.`、`-` 都跑不出來」。查證後結論是：
 *   **這不是本專案的 bug，也修不掉輸入規則。**
 *
 *   Milkdown 官方的輸入規則吃的是半形字元：
 *       無序清單  /^\s*([-+*])\s$/
 *       有序清單  /^\s*(\d+)\.\s$/
 *       待辦清單  /^\[(\s|x)\]\s$/      （且游標必須已經在 list_item 裡）
 *       標題      /^(#+)\s$/
 *       程式碼區塊 /^```([a-z]*)?[\s\n]$/
 *
 *   而注音輸入法的鍵盤配置裡，數字鍵 1–9 是 ㄅㄉˇˋㄓˊ˙ㄚㄞ ——
 *   **在中文模式下根本打不出「1」這個字元**，`-` 是 ㄦ，`` ` `` 是 ˙。
 *   所以「把全形標點換成半形」這種正規化完全救不了，因為問題不在標點，
 *   在於那些鍵在中文模式下被輸入法整個接管了。
 *
 *   ★ 標準解法（Word / Notion / Obsidian / HackMD 都一樣）：
 *     提供「不依賴打字」的入口 —— 快捷鍵與按鈕。
 *     Ctrl/Cmd 組合鍵會繞過輸入法，所以中英文模式都一定能用。
 *
 *   ★ 這裡只算「該做什麼」，實際操作交給 milkdown-editor.js，
 *     理由同 BUG-005 的教訓：把不能測試的部分（接線）縮到最小。
 */

/** 一般清單的 Markdown 前綴。★ 這裡刻意沒有 task ——
 *  待辦清單不能直接寫成 `- [ ] `，理由見 planListFormat 的說明。 */
export const LIST_PREFIX = {
  bullet: "- ",
  ordered: "1. ",
};

/** 認得的清單種類。 */
export const LIST_KINDS = ["bullet", "ordered", "task"];

/**
 * 把一行文字接在清單前綴後面。
 * @param {string} prefix  由 planListFormat 決定（"- " 或 "1. "）
 * @param {string} text    這一段原本的文字（可為空）
 * @returns {string|null}  Markdown 字串；prefix 不合法時回 null（呼叫端不動作）
 */
export function buildListMarkdown(prefix, text) {
  if (typeof prefix !== "string" || !prefix) return null;
  // 只去頭尾空白，內容一字不動 —— 這是「不改使用者內容」的前提。
  return prefix + String(text ?? "").trim();
}

/**
 * 決定這次要走哪一條路。
 *
 *   情況 A：游標不在清單裡 → "markdown"
 *           把目前這個段落整段換成清單的 Markdown（走既有的解析器，最保險）。
 *
 *           ★★ BUG-015：待辦清單這裡**不能**直接產生 `- [ ] `。
 *           容器實測 remark-gfm 的結果：
 *               "- [ ] 未完成"  → checked = false，內文「未完成」   ✅
 *               "- [ ] "        → checked = null， 內文「[ ]」      ❌
 *           GFM 的待辦清單擴充要求方框後面**必須有內容**，空的會退化成
 *           一般清單項、方框變成字面文字。使用者看到的就是「• [ ]」。
 *           → 所以待辦一律先建成**一般清單項**（prefix "- "），
 *             再用 setChecked 改 list_item 的 checked 屬性。
 *             這正是 Milkdown 官方 wrapInTaskListInputRule 的兩段式做法。
 *
 *   情況 B：游標已經在清單項裡，且按的是「待辦清單」→ "toggle-check"
 *           只改 checked 屬性，不重建結構。
 *           null（普通清單項）→ false（未打勾的待辦）
 *           已有值（已是待辦）→ null （變回普通清單項）
 *
 *   情況 C：游標已經在清單裡，按的是一般清單 → "none"
 *           不動作。★ 刻意保守：改變清單型別要動父層節點，
 *           在還沒有實例佐證前不預先做複雜判斷（BUG-009 的原則）。
 *
 * @param {object} p
 * @param {"bullet"|"ordered"|"task"} p.kind
 * @param {boolean} p.inListItem  游標是否在 list_item 內（呼叫端從編輯器狀態算好傳入）
 * @param {boolean|null|undefined} p.checked  該 list_item 目前的 checked 屬性
 * @returns {{action:"markdown"|"toggle-check"|"none", prefix?:string, setChecked?:boolean, checked?:boolean|null}}
 */
export function planListFormat({ kind, inListItem = false, checked = null } = {}) {
  if (!LIST_KINDS.includes(kind)) return { action: "none" };

  if (inListItem) {
    if (kind === "task") {
      return { action: "toggle-check", checked: checked == null ? false : null };
    }
    return { action: "none" };
  }

  return {
    action: "markdown",
    prefix: kind === "ordered" ? LIST_PREFIX.ordered : LIST_PREFIX.bullet,
    setChecked: kind === "task",
  };
}

export default { LIST_PREFIX, LIST_KINDS, buildListMarkdown, planListFormat };
