/**
 * js/editor/frontmatter.js
 * ───────────────────────────────────────────────────────────────
 * 責任：解析 / 生成 YAML frontmatter（給 Obsidian 風屬性面板用）。
 * 依賴：無
 * 不做：不做完整 YAML（那要引入重庫）。只處理 frontmatter 常見型別：
 *       key: value（字串/數字/布林）、key: [a, b, c]（陣列）、多行清單。
 *
 *   ★ 磁碟上永遠是標準 YAML 文字 —— 這樣舊 Obsidian 檔讀得進來，也能餵 AI。
 *   ★ 屬性面板編輯 -> 生回 YAML -> 併入 frontmatter 塊 src。
 */

// 解析 YAML 文字（不含 --- 圍欄）成 { key: value } 物件。
// value 可能是字串、數字、布林、陣列。
export function parseYaml(text) {
  const obj = {};
  const lines = String(text || "").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) { i++; continue; }

    const m = line.match(/^([^:]+):\s*(.*)$/);
    if (!m) { i++; continue; }
    const key = m[1].trim();
    let rest = m[2].trim();

    // 多行清單：key: 之後為空，接續的 "- item" 行
    if (rest === "") {
      const arr = [];
      let j = i + 1;
      while (j < lines.length && /^\s*-\s+/.test(lines[j])) {
        arr.push(lines[j].replace(/^\s*-\s+/, "").trim());
        j++;
      }
      obj[key] = arr.length ? arr : "";
      i = j;
      continue;
    }

    // 行內陣列 [a, b, c]
    if (rest.startsWith("[") && rest.endsWith("]")) {
      obj[key] = rest.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean);
      i++; continue;
    }

    obj[key] = coerce(rest);
    i++;
  }
  return obj;
}

function coerce(v) {
  const s = v.replace(/^["']|["']$/g, ""); // 去引號
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

// 把物件生回 YAML 文字（不含 --- 圍欄）。陣列用行內 [a, b, c]。
export function stringifyYaml(obj) {
  const lines = [];
  for (const [key, val] of Object.entries(obj)) {
    if (Array.isArray(val)) {
      lines.push(`${key}: [${val.join(", ")}]`);
    } else {
      lines.push(`${key}: ${val}`);
    }
  }
  return lines.join("\n");
}

// 用物件生成完整 frontmatter 區塊（含 --- 圍欄）。
export function buildFrontmatter(obj) {
  return "---\n" + stringifyYaml(obj) + "\n---";
}

export default { parseYaml, stringifyYaml, buildFrontmatter };
