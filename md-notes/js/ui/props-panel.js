/**
 * js/ui/props-panel.js
 * ───────────────────────────────────────────────────────────────
 * 責任：可編輯的 YAML 屬性 / 標籤面板（修 Bug 3：標籤沒法編輯）。
 *       版面：標題框（title-bar 另管）下方就是這個標籤欄，再下面是正文。
 * 依賴：core/bus, core/state, editor/blocks, editor/frontmatter
 * 不做：不管正文區塊、不管 title（title 由 title-bar 管，但共用同一份 frontmatter）。
 *
 *   互動：
 *     - 標籤顯示成一顆顆可刪的 chip（點 × 刪除）
 *     - 「+ 標籤」輸入框，Enter 新增
 *     - 其他屬性（非 title/tags）顯示 key: value，可點擊編輯
 *     - 改動 -> 更新 frontmatter 塊 -> 併回 Markdown 真相
 */

import bus from "../core/bus.js";
import state from "../core/state.js";
import { parseBlocks, joinBlocks, frontmatterBody } from "../editor/blocks.js";
import { parseYaml, buildFrontmatter } from "../editor/frontmatter.js";

let el;

function readProps() {
  const blocks = parseBlocks(state.getMarkdown());
  const fm = blocks.find((b) => b.type === "frontmatter");
  if (!fm) return {};
  try { return parseYaml(frontmatterBody(fm)); } catch { return {}; }
}

function writeProps(props) {
  let blocks = parseBlocks(state.getMarkdown());
  let fm = blocks.find((b) => b.type === "frontmatter");
  const newFm = { type: "frontmatter", src: buildFrontmatter(props) };
  if (fm) blocks = blocks.map((b) => (b === fm ? newFm : b));
  else blocks = [newFm, { type: "text", src: "" }, ...blocks];
  state.setMarkdown(joinBlocks(blocks), "props");
}

function getTags(props) {
  const t = props.tags;
  if (Array.isArray(t)) return t;
  if (typeof t === "string" && t) return [t];
  return [];
}

function render() {
  if (!el) return;
  const props = readProps();
  const tags = getTags(props);

  el.innerHTML = `
    <div class="props-panel">
      <div class="tags-row">
        <span class="tags-label">標籤</span>
        <span class="tags-list"></span>
        <input class="tag-input" name="tag-input" autocomplete="off" placeholder="+ 新增標籤，Enter 確認" spellcheck="false">
      </div>
    </div>`;

  // 標籤 chip（textContent 安全填入）
  const list = el.querySelector(".tags-list");
  tags.forEach((tag) => {
    const chip = document.createElement("span");
    chip.className = "tag-chip";
    const label = document.createElement("span");
    label.textContent = tag;
    const del = document.createElement("button");
    del.className = "tag-del";
    del.textContent = "×";
    del.title = "刪除標籤";
    del.onclick = () => removeTag(tag);
    chip.append(label, del);
    list.appendChild(chip);
  });

  // 新增標籤
  const input = el.querySelector(".tag-input");
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && input.value.trim()) {
      addTag(input.value.trim());
    }
  });
}

function addTag(tag) {
  const props = readProps();
  const tags = getTags(props);
  if (!tags.includes(tag)) { tags.push(tag); props.tags = tags; writeProps(props); }
  render();
}

function removeTag(tag) {
  const props = readProps();
  const tags = getTags(props).filter((t) => t !== tag);
  props.tags = tags;
  writeProps(props);
  render();
}

export function init() {
  el = document.getElementById("props-panel");
  if (!el) return;
  bus.on("note:opened", render);
  bus.on("state:changed", ({ origin }) => { if (origin !== "props" && origin !== "edit") render(); });
  render();
}

export default { init };
