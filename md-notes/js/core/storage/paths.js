/**
 * js/core/storage/paths.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把「相對路徑字串」對應到 File System Access API 的 handle。
 *       筆記改用「相對筆記庫根目錄的路徑」當身分（如 "專案/想法/note.md"），
 *       reader/writer 都靠這裡把路徑走到正確的子資料夾。
 * 不做：不讀寫檔案內容、不列目錄（那是 reader/writer）。
 *
 *   ★ root 一律是「筆記庫根目錄」的 handle，全程不變。子資料夾只在這裡逐段走下去。
 *   ★ create=true 才會建立不存在的資料夾；讀取一律 create=false（不存在就讓它 throw）。
 *   ★ 這裡是純結構操作，不碰內容，所以可在 Node 用記憶體版 handle 完整測試。
 */

// 把路徑切成乾淨的段（去掉空字串，容忍前後與重複的 "/"）。
function segments(path) {
  return String(path ?? "").split("/").filter(Boolean);
}

// 走到 path 指向的「目錄」handle。create=true 時逐段建立不存在的目錄（mkdir -p）。
export async function resolveDir(root, path, { create = false } = {}) {
  let dir = root;
  for (const seg of segments(path)) {
    dir = await dir.getDirectoryHandle(seg, { create });
  }
  return dir;
}

// 解析出某「檔案路徑」的父目錄 handle 與檔名。create=true 時逐段建立父目錄。
// 例：resolveParent(root, "a/b/note.md") -> { dir: <a/b 的 handle>, name: "note.md" }
export async function resolveParent(root, path, { create = false } = {}) {
  const parts = segments(path);
  const name = parts.pop();
  if (!name) throw new Error(`路徑沒有檔名：${path}`);
  let dir = root;
  for (const seg of parts) {
    dir = await dir.getDirectoryHandle(seg, { create });
  }
  return { dir, name };
}

// 取得某檔案路徑的 file handle。create=true 建立檔案；makeDirs=true 連父目錄一起建立。
export async function resolveFile(root, path, { create = false, makeDirs = false } = {}) {
  const { dir, name } = await resolveParent(root, path, { create: makeDirs });
  return dir.getFileHandle(name, { create });
}

// mkdir -p：確保 path 這個資料夾存在（已存在則無動作，冪等、不覆寫）。
export async function ensureDir(root, path) {
  return resolveDir(root, path, { create: true });
}

export default { resolveDir, resolveParent, resolveFile, ensureDir };
