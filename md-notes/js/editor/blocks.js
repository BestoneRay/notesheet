/**
 * js/editor/blocks.js
 * ───────────────────────────────────────────────────────────────
 * 責任：Markdown 字串 <-> 區塊陣列 的雙向轉換。編輯器的地基。
 * 輸入/輸出：parseBlocks(md) -> Block[]；joinBlocks(Block[]) -> md
 * 依賴：無
 *
 * 不做：不渲染、不碰 DOM、不碰 state。純函數，可測。
 *
 *   ★ 這是「Markdown 唯一真相」的守門員：
 *     切塊只是為了「哪一塊該顯原始碼、哪一塊該渲染」，
 *     joinBlocks(parseBlocks(md)) 必須 === md（往返無損），
 *     否則就會像雙向同步那樣漂移。這條性質有測試守著。
 *
 *   區塊類型（type）：
 *     fence   ```lang ... ```      （含 mermaid / 程式碼）
 *     math    $$ ... $$            （區塊公式）
 *     table   | ... | 連續行
 *     heading # ...
 *     hr      --- / *** / ___
 *     html    <tag> 開頭的原始 HTML 區塊（含 <svg>）
 *     text    其餘（段落、清單、引言……）
 */

// 一個 Block： { type, src }  —— src 是「含原始換行的原始 Markdown 片段」
// 相鄰 text 會被併在同一塊，方便編輯；特殊塊各自獨立，方便渲染。

function isFenceStart(line) {
  return /^(\s*)(`{3,}|~{3,})/.test(line);
}
function fenceMarker(line) {
  const m = line.match(/^(\s*)(`{3,}|~{3,})/);
  return m ? m[2][0].repeat(m[2].length) : null; // 用同種同長的符號收尾
}
function isHeading(line) { return /^#{1,6}\s/.test(line); }
function isHr(line) { return /^(\s*)([-*_])(\s*\2){2,}\s*$/.test(line); }
function isTableRow(line) { return /^\s*\|.*\|\s*$/.test(line) || /^\s*\|/.test(line); }
function isHtmlStart(line) { return /^\s*<([a-zA-Z][\w-]*)/.test(line); }
function isMathStart(line) { return /^\s*\$\$\s*$/.test(line) || /^\s*\$\$[^$]/.test(line); }

/**
 * 把 Markdown 切成區塊。保留每塊的原始文字（含換行），確保可無損併回。
 */
export function parseBlocks(md) {
  const text = String(md ?? "");
  const lines = text.split("\n");
  const blocks = [];
  let i = 0;

  const push = (type, from, to) => {
    // to 為「不含」的結束索引
    blocks.push({ type, src: lines.slice(from, to).join("\n") });
  };

  // 0. YAML frontmatter：只在「檔案第一行就是 ---」時成立，吃到下一個 --- 收尾。
  //    這是 Obsidian / Jekyll 的標準 metadata 區。沒處理它，舊 Obsidian 檔會讀不到內容。
  if (lines[0] === "---") {
    let j = 1;
    while (j < lines.length && lines[j] !== "---") j++;
    if (j < lines.length) {           // 有找到收尾 ---
      push("frontmatter", 0, j + 1);  // 含收尾行
      i = j + 1;
    }
    // 若沒收尾 ---，不當成 frontmatter，讓它照一般規則走（避免把整份文件吃掉）
  }

  while (i < lines.length) {
    const line = lines[i];

    // 1. 圍欄區塊（``` 或 ~~~）—— 內含 mermaid / 程式碼，整塊吃到收尾
    if (isFenceStart(line)) {
      const marker = fenceMarker(line);
      let j = i + 1;
      while (j < lines.length && !new RegExp(`^\\s*${marker.replace(/[`~]/g, "\\$&")}\\s*$`).test(lines[j])) j++;
      j = Math.min(j + 1, lines.length); // 含收尾行
      push("fence", i, j); i = j; continue;
    }

    // 2. 區塊公式 $$ ... $$
    if (isMathStart(line)) {
      let j = i;
      // 單行 $$...$$ 或多行到下一個 $$
      if (/\$\$.*\$\$/.test(line)) { j = i + 1; }
      else {
        j = i + 1;
        while (j < lines.length && !/\$\$/.test(lines[j])) j++;
        j = Math.min(j + 1, lines.length);
      }
      push("math", i, j); i = j; continue;
    }

    // 3. HTML 區塊（含 <svg>）—— 吃到空行為止
    if (isHtmlStart(line)) {
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== "") j++;
      push("html", i, j); i = j; continue;
    }

    // 4. 表格 —— 連續的表格列
    if (isTableRow(line) && i + 1 < lines.length && /^[\s|:-]+$/.test(lines[i + 1])) {
      let j = i;
      while (j < lines.length && isTableRow(lines[j])) j++;
      push("table", i, j); i = j; continue;
    }

    // 5. 標題（單行）
    if (isHeading(line)) { push("heading", i, i + 1); i += 1; continue; }

    // 6. 水平線
    if (isHr(line)) { push("hr", i, i + 1); i += 1; continue; }

    // 7. 空行 —— 自成一塊（保留段落間距，確保無損）
    if (line.trim() === "") { push("text", i, i + 1); i += 1; continue; }

    // 8. 其餘 —— 段落 / 清單 / 引言，吃到「下一個特殊塊或空行」為止
    let j = i;
    while (
      j < lines.length &&
      lines[j].trim() !== "" &&
      !isFenceStart(lines[j]) &&
      !isMathStart(lines[j]) &&
      !isHtmlStart(lines[j]) &&
      !isHeading(lines[j]) &&
      !isHr(lines[j])
    ) j++;
    push("text", i, j); i = j;
  }

  return blocks;
}

/**
 * 把區塊併回 Markdown。必須與 parseBlocks 互為反函數（無損往返）。
 */
export function joinBlocks(blocks) {
  return blocks.map((b) => b.src).join("\n");
}

/** 判斷一個區塊是否為「需要渲染成非文字」的特殊塊（決定要不要進 live preview）。 */
export function isRenderable(block) {
  return ["frontmatter", "fence", "math", "table", "html", "heading", "hr"].includes(block.type);
}

/** 取 frontmatter 區塊的內層 YAML 文字（去掉頭尾的 --- 行）。 */
export function frontmatterBody(block) {
  if (block.type !== "frontmatter") return "";
  const lines = block.src.split("\n");
  return lines.slice(1, lines.length - 1).join("\n"); // 去掉首尾 ---
}

/** 取圍欄區塊的語言標記（```mermaid -> "mermaid"）。 */
export function fenceLang(block) {
  if (block.type !== "fence") return "";
  const m = block.src.match(/^\s*(?:`{3,}|~{3,})\s*([\w+#-]*)/);
  return m ? m[1] : "";
}

export default { parseBlocks, joinBlocks, isRenderable, fenceLang };
