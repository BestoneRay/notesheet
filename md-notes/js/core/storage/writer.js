/**
 * js/core/storage/writer.js
 * ───────────────────────────────────────────────────────────────
 * 責任：原子寫入 .md 檔（支援子資料夾路徑）。全專案風險最高的檔案。
 * 不做：★ 永遠不呼叫 removeEntry()。備份檔只增不刪，由使用者手動清。
 *
 *   ★★ createWritable() 預設「先清空檔案」再寫。若寫入中途失敗，原檔就沒了。
 *      因此順序為：
 *        1. 讀回舊內容
 *        2. 舊內容備份到 .trash/<扁平化路徑>.<timestamp>.bak
 *        3. 寫新內容
 *        4. 讀回驗證
 *        5. 驗證不符 -> 把舊內容寫回（磁碟回到已知良好狀態，備份仍保留）
 *
 *   ★ 支援子資料夾後：實際讀寫落在「路徑的父目錄」；但 .trash 仍統一放在根目錄，
 *     備份檔名把 "/" 換成 "__"，避免不同子資料夾同名檔在 .trash 撞名。
 *   使用者決策（2026-07-18）：每次覆寫都備份，最保守，符合禁刪原則。
 */

import { resolveParent } from "./paths.js";

// 在「已解析的父目錄」內完整覆寫一個檔。
async function writeFileIn(dir, name, content) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();       // ← 預設會先清空；故步驟 2 的備份必須已完成
  await w.write(content);
  await w.close();
}

// 讀回某父目錄內的檔內容；不存在（或讀不到）回 null，代表這是新檔。
async function readFileIn(dir, name) {
  try {
    const fh = await dir.getFileHandle(name);
    return await (await fh.getFile()).text();
  } catch {
    return null;
  }
}

// 把舊內容備份到「根目錄」的 .trash/。回傳備份路徑。不刪任何既有備份。
async function backup(root, path, oldContent) {
  const trash = await root.getDirectoryHandle(".trash", { create: true });
  const flat = String(path).replace(/\//g, "__");          // 扁平化路徑，避免子資料夾同名檔撞名
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupName = `${flat}.${stamp}.bak`;
  const fh = await trash.getFileHandle(backupName, { create: true });
  const w = await fh.createWritable();
  await w.write(oldContent);
  await w.close();
  return `.trash/${backupName}`;
}

/**
 * 原子寫入一份筆記（path 為相對根目錄的路徑，可含子資料夾）。
 * @returns {{ok:boolean, backupPath:string|null, error?:string}}
 */
export async function writeNote(root, path, markdown) {
  const content = String(markdown ?? "");

  // 解析父目錄（父目錄理應已存在；防禦性 create，讓「新資料夾內的新筆記」也能落盤）
  let dir, name;
  try {
    ({ dir, name } = await resolveParent(root, path, { create: true }));
  } catch (err) {
    return { ok: false, backupPath: null, error: `路徑解析失敗：${err.message}` };
  }

  // 1. 讀回舊內容（不存在 -> null）
  const old = await readFileIn(dir, name);

  // 內容完全相同 -> 不做任何事（避免無意義的備份堆積）
  if (old === content) return { ok: true, backupPath: null, unchanged: true };

  // 2. 舊內容存在才備份
  let backupPath = null;
  if (old !== null) {
    try {
      backupPath = await backup(root, path, old);
    } catch (err) {
      // 備份失敗就「絕不」往下寫，寧可整個放棄，保護原檔
      return { ok: false, backupPath: null, error: `備份失敗，已中止寫入：${err.message}` };
    }
  }

  // 3. 寫新內容
  try {
    await writeFileIn(dir, name, content);
  } catch (err) {
    if (old !== null) { try { await writeFileIn(dir, name, old); } catch {} }
    return { ok: false, backupPath, error: `寫入失敗，已嘗試還原：${err.message}` };
  }

  // 4. 讀回驗證（此處用會 throw 的讀法，以便區分「讀不回」與「內容不符」）
  let readBack;
  try {
    const fh = await dir.getFileHandle(name);
    readBack = await (await fh.getFile()).text();
  } catch (err) {
    return { ok: false, backupPath, error: `寫入後無法讀回驗證：${err.message}` };
  }

  // 5. 驗證不符 -> 還原舊內容（磁碟不會比寫入前更糟；未存的新內容仍在 state 記憶體中）
  if (readBack !== content) {
    if (old !== null) { try { await writeFileIn(dir, name, old); } catch {} }
    return { ok: false, backupPath, error: "寫入驗證不符，已還原舊內容。新內容尚未落盤，請重試" };
  }

  return { ok: true, backupPath };
}

export default { writeNote };
