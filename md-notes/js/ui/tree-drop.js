/**
 * js/ui/tree-drop.js
 * ───────────────────────────────────────────────────────────────
 * 責任：判斷「這一次拖放要做什麼」。同層排序？搬進資料夾？還是不該動？
 * 不做：不碰 DOM、不發事件、不做 I/O（純函式，故可完整自動測試）。
 *
 * ═══ 為什麼需要（BUG-018）═══
 *
 *   使用者回報「大綱中的檔案無法上下移動，並且無法在檔案夾中加入筆記或檔案夾」。
 *   查證後是兩件事：
 *     1. 同層拖曳排序其實「有」，但沒有任何 UI 提示、說明書也沒寫
 *     2. **把既有的筆記／資料夾搬進別的資料夾，完全做不到** ——
 *        sidebar 的 dragover 直接擋掉跨層（`parentOf(path) !== parentOf(dragPath)` 就 return），
 *        改名也寫死同層（main.js 的 siblingPath）
 *
 *   ★ 底層其實早就支援：fs-ops 的 renameNote / renameFolder 註解就寫著
 *     「newPath 為相對根目錄的新路徑（可換資料夾）」，而且做法是
 *     「先複製到新位置 → 讀回驗證 → 才移除舊的」，完全符合禁刪原則。
 *     所以這裡只是把 UI 接上去，不碰任何危險的檔案操作。
 *
 * ═══ 三個放置區（zone）═══
 *
 *   跟 Obsidian 一樣，一列分成三段：
 *     上緣 → "before"：排到這一項前面（同層排序）
 *     中間 → "inside"：放進這個資料夾（只有資料夾列才有）
 *     下緣 → "after" ：排到這一項後面（同層排序）
 *   檔案列沒有「裡面」，所以只分上下兩半。
 */

const baseName = (p) => String(p).split("/").pop();
const parentOf = (p) => { const a = String(p).split("/"); a.pop(); return a.join("/"); };

/**
 * 依滑鼠在該列的垂直位置決定放置區。
 * @param {number} ratio      0 = 該列頂端，1 = 該列底端
 * @param {boolean} isFolder  目標是不是資料夾
 * @returns {"before"|"inside"|"after"}
 */
export function dropZone(ratio, isFolder) {
  const r = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0.5;
  if (!isFolder) return r < 0.5 ? "before" : "after";
  if (r < 0.25) return "before";
  if (r > 0.75) return "after";
  return "inside";
}

/**
 * 決定這次拖放的動作。
 *
 * @param {object} p
 * @param {string} p.dragPath    被拖曳的項目路徑
 * @param {string} p.targetPath  放置目標的路徑
 * @param {"folder"|"note"} p.targetKind
 * @param {"before"|"inside"|"after"} p.zone
 * @returns {{action:"none"}|{action:"reorder", below:boolean}|{action:"move", newPath:string}}
 */
export function planTreeDrop({ dragPath, targetPath, targetKind, zone } = {}) {
  const from = String(dragPath ?? "");
  const to = String(targetPath ?? "");
  if (!from || !to) return { action: "none" };
  if (from === to) return { action: "none" };

  // ★ 絕不允許把資料夾搬進它自己底下 —— 那會做出一個接不回來的迴圈。
  //   （fs-ops.renameFolder 也有同樣的守衛，這裡先擋是為了連拖曳提示都不要出現。）
  if ((to + "/").startsWith(from + "/")) return { action: "none" };

  if (zone === "inside") {
    if (targetKind !== "folder") return { action: "none" };   // 檔案沒有「裡面」
    if (parentOf(from) === to) return { action: "none" };     // 已經在這個資料夾裡了
    const newPath = `${to}/${baseName(from)}`;
    if (newPath === from) return { action: "none" };
    return { action: "move", newPath };
  }

  // before / after ＝ 同層排序。跨層的排序沒有意義（順序是存在「同一個父層」底下的）。
  if (parentOf(from) !== parentOf(to)) return { action: "none" };
  return { action: "reorder", below: zone === "after" };
}

/**
 * 在同一層的順序清單裡，把某一項往上／往下移一格。
 *
 *   ★ 為什麼要有這個（BUG-025）：拖曳雖然做好了，但**沒有任何看得見的入口** ——
 *     使用者根本不會知道那一列可以拖。所以「⋯」選單要有明確的「上移／下移」。
 *     這是純陣列運算，所以可以完整測試。
 *
 * @param {string[]} names  該層所有項目的名稱（已排好序）
 * @param {string} name     要移動的項目
 * @param {-1|1} dir        -1 往上、1 往下
 * @returns {string[]|null} 新的順序；移不動（已在頂/底、找不到）回 null
 */
export function moveInList(names, name, dir) {
  if (!Array.isArray(names)) return null;
  const list = names.slice();
  const i = list.indexOf(name);
  if (i === -1) return null;
  const j = i + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= list.length) return null;    // 已經在最上/最下 → 不動作
  [list[i], list[j]] = [list[j], list[i]];
  return list;
}

/**
 * 這個項目可以被搬到哪些資料夾？（給「⋯ → 移到…」的清單用）
 *
 *   排除三種目標：自己、自己底下的資料夾（會做出迴圈）、目前所在的資料夾（搬了等於沒搬）。
 *
 * @param {{folders:Array}} tree  vault 樹（reader.listTree 的輸出）
 * @param {string} path           要搬的項目路徑
 * @returns {{path:string, label:string}[]}  path "" 代表根目錄
 */
export function collectMoveTargets(tree, path) {
  const from = String(path ?? "");
  const parent = parentOf(from);
  const out = [];

  const push = (p, label) => {
    if (p === from) return;                             // 不能搬到自己
    if ((p + "/").startsWith(from + "/")) return;        // 不能搬進自己底下
    if (p === parent) return;                            // 已經在裡面了
    out.push({ path: p, label });
  };

  push("", "（根目錄）");
  (function walk(node, depth) {
    for (const f of (node && node.folders) || []) {
      push(f.path, "　".repeat(depth) + f.name);
      walk(f, depth + 1);
    }
  })(tree || { folders: [] }, 0);

  return out;
}

export default { dropZone, planTreeDrop, moveInList, collectMoveTargets };
