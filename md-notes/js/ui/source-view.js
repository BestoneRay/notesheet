/**
 * js/ui/source-view.js
 * ───────────────────────────────────────────────────────────────
 * 責任：整篇 Markdown 原始碼檢視／編輯。在編輯器上疊一個 textarea，顯示目前筆記的
 *       完整 Markdown（含 frontmatter）。關閉（或失焦）時把變更寫回 state → 編輯器重載。
 * 觸發：工具列「原始碼」按鈕 / Ctrl+E（事件 source:toggle）。
 *
 *   ★ 失焦即套用：點側邊欄切換筆記時，textarea 會先失焦→把原始碼套回「目前」筆記，才換筆記，
 *     避免把 A 的原始碼套到 B。切換後（note:opened）自動退出原始碼模式。
 *   ★ 套用用 origin "source" → 編輯器的 state:changed 會重載，反映原始碼變更。
 */

import bus from "../core/bus.js";
import state from "../core/state.js";

let ta, wrap, on = false;

function applyRaw() {
  if (!on) return;
  if (ta.value !== state.getMarkdown()) state.setMarkdown(ta.value, "source");
}

function show() {
  ta.value = state.getMarkdown();
  wrap.hidden = false;
  on = true;
  document.body.classList.add("source-mode");
  ta.focus();
}

function exit(apply) {
  if (!on) return;
  if (apply) applyRaw();
  on = false;
  wrap.hidden = true;
  document.body.classList.remove("source-mode");
}

function toggle() { on ? exit(true) : show(); }

export function init() {
  const workspace = document.getElementById("workspace");
  if (!workspace) return;
  wrap = document.createElement("div");
  wrap.id = "source-view";
  wrap.hidden = true;
  wrap.innerHTML = `<textarea id="source-textarea" spellcheck="false" placeholder="（此筆記的完整 Markdown 原始碼）"></textarea>`;
  workspace.appendChild(wrap);
  ta = wrap.querySelector("#source-textarea");

  ta.addEventListener("blur", applyRaw);                 // 失焦即套用到目前筆記
  bus.on("source:toggle", toggle);
  bus.on("note:opened", () => exit(false));              // 切到別的筆記後退出（blur 已套用完舊筆記）
}

export default { init };
