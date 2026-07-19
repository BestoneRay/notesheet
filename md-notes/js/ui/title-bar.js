/**
 * js/ui/title-bar.js
 * ───────────────────────────────────────────────────────────────
 * 責任：編輯區頂部的標題輸入框。讀/寫 YAML frontmatter 的 title 欄位。
 * 依賴：core/bus, core/state, editor/blocks, editor/frontmatter
 * 不做：不碰內文區塊，只管 title 這個 metadata。
 *
 *   ★ title 存在 YAML frontmatter 裡（磁碟乾淨、可餵 AI），不是額外檔案。
 *     改標題 -> 更新 frontmatter 塊 -> 併回 Markdown 真相。
 */

import bus from "../core/bus.js";
import state from "../core/state.js";
import { parseBlocks, joinBlocks, frontmatterBody } from "../editor/blocks.js";
import { parseYaml, buildFrontmatter } from "../editor/frontmatter.js";

let input;

function readTitle() {
  const blocks = parseBlocks(state.getMarkdown());
  const fm = blocks.find((b) => b.type === "frontmatter");
  if (!fm) return "";
  try { return parseYaml(frontmatterBody(fm)).title || ""; } catch { return ""; }
}

function writeTitle(title) {
  let blocks = parseBlocks(state.getMarkdown());
  let fm = blocks.find((b) => b.type === "frontmatter");
  let props = {};
  if (fm) { try { props = parseYaml(frontmatterBody(fm)); } catch { props = {}; } }
  props.title = title;

  const newFm = { type: "frontmatter", src: buildFrontmatter(props) };
  if (fm) {
    blocks = blocks.map((b) => (b === fm ? newFm : b));
  } else {
    // 沒有 frontmatter -> 插到最前面，後面補一個空行
    blocks = [newFm, { type: "text", src: "" }, ...blocks];
  }
  state.setMarkdown(joinBlocks(blocks), "title");
}

export function init() {
  input = document.getElementById("note-title");
  if (!input) return;

  input.addEventListener("change", () => writeTitle(input.value.trim()));
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });

  const refresh = () => { input.value = readTitle(); };
  bus.on("note:opened", refresh);
  // title 來源的變更由自己觸發，不需回頭再讀，避免游標跳動
  bus.on("state:changed", ({ origin }) => { if (origin !== "title" && origin !== "edit") refresh(); });
  refresh();
}

export default { init };
