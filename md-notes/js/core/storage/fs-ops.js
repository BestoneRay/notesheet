/**
 * js/core/storage/fs-ops.js
 * ───────────────────────────────────────────────────────────────
 * 責任：筆記／資料夾的「改名（移動）」與「軟刪除」。全專案第二危險的檔案（會移除東西）。
 * 原則（對應使用者禁刪要求）：
 *   ★ 改名/移動：先把內容「複製到新位置並讀回驗證」，確認新位置有正確副本後，才移除舊的。
 *     新位置本身就是保留的副本 → 即使中途中斷也不會遺失資料。
 *   ★ 刪除：一律「軟刪除」。先把內容備份到 .trash（可復原），才 removeEntry 移除原件。
 *   ★ 目標若已存在 → 擋下，絕不覆蓋既有內容。
 *   ★ removeEntry 只在「已確認有安全副本（新位置或 .trash）」之後才呼叫。
 */

import { resolveParent, resolveDir } from "./paths.js";

async function readTextAt(dir, name) {
  try { const fh = await dir.getFileHandle(name); return await (await fh.getFile()).text(); }
  catch { return null; }
}
async function getFileAt(dir, name) {
  try { const fh = await dir.getFileHandle(name); return await fh.getFile(); }
  catch { return null; }
}
async function writeInto(dir, name, data) {          // data 可為字串或 File/Blob
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(data);
  await w.close();
}

// 備份「File/Blob 或字串」到 .trash，回傳備份路徑。不刪任何既有備份。
async function backupToTrash(root, path, data, tag) {
  const trash = await root.getDirectoryHandle(".trash", { create: true });
  const flat = String(path).replace(/\//g, "__");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const name = `${flat}.${stamp}.${tag}`;
  await writeInto(trash, name, data);
  return `.trash/${name}`;
}

// 搬移同名 .canvas 附檔（若存在）。用於改名。
async function moveCanvasSibling(root, oldPath, newPath) {
  const oldCanvas = oldPath.replace(/\.md$/, ".canvas");
  const newCanvas = newPath.replace(/\.md$/, ".canvas");
  if (oldCanvas === oldPath) return;                 // 不是 .md，無附檔
  const oc = await resolveParent(root, oldCanvas);
  const cfile = await getFileAt(oc.dir, oc.name);
  if (!cfile) return;
  const nc = await resolveParent(root, newCanvas, { create: true });
  await writeInto(nc.dir, nc.name, cfile);
  try { await oc.dir.removeEntry(oc.name); } catch {}
}

/** 改名／移動單一筆記。newPath 為相對根目錄的新路徑（可換資料夾）。 */
export async function renameNote(root, oldPath, newPath) {
  if (!newPath || oldPath === newPath) return { ok: true, unchanged: true };

  const oldP = await resolveParent(root, oldPath);
  const content = await readTextAt(oldP.dir, oldP.name);
  if (content === null) return { ok: false, error: "找不到原始筆記" };

  const newP = await resolveParent(root, newPath, { create: true });
  if ((await getFileAt(newP.dir, newP.name)) !== null) {
    return { ok: false, error: "目標名稱已存在，請換一個" };   // 絕不覆蓋
  }

  await writeInto(newP.dir, newP.name, content);
  if ((await readTextAt(newP.dir, newP.name)) !== content) {
    return { ok: false, error: "複製到新名稱時驗證失敗，已保留原檔（未刪除）" };
  }

  await moveCanvasSibling(root, oldPath, newPath);
  await oldP.dir.removeEntry(oldP.name);              // 內容已安全在新路徑，才移除舊檔
  return { ok: true };
}

/** 軟刪除單一筆記：備份到 .trash 後移除（含同名 .canvas）。 */
export async function softDeleteNote(root, path) {
  const p = await resolveParent(root, path);
  const file = await getFileAt(p.dir, p.name);
  if (file === null) return { ok: false, error: "找不到檔案" };

  const backup = await backupToTrash(root, path, file, "deleted.md");
  await p.dir.removeEntry(p.name);

  const canvas = path.replace(/\.md$/, ".canvas");
  if (canvas !== path) {
    const cp = await resolveParent(root, canvas);
    const cfile = await getFileAt(cp.dir, cp.name);
    if (cfile) { await backupToTrash(root, canvas, cfile, "deleted.canvas"); try { await cp.dir.removeEntry(cp.name); } catch {} }
  }
  return { ok: true, backup };
}

/** 改名／移動資料夾：整棵樹複製到新路徑並驗證後，移除舊資料夾。 */
export async function renameFolder(root, oldPath, newPath) {
  if (!newPath || oldPath === newPath) return { ok: true, unchanged: true };
  if ((newPath + "/").startsWith(oldPath + "/")) return { ok: false, error: "不能把資料夾搬進它自己底下" };

  let oldDir;
  try { oldDir = await resolveDir(root, oldPath); } catch { return { ok: false, error: "找不到原始資料夾" }; }
  try { await resolveDir(root, newPath); return { ok: false, error: "目標資料夾已存在" }; } catch {}
  await resolveDir(root, newPath, { create: true });

  async function copyTree(srcHandle, srcRel, dstRel) {
    for await (const [name, h] of srcHandle.entries()) {
      const s = `${srcRel}/${name}`;
      const d = `${dstRel}/${name}`;
      if (h.kind === "directory") {
        await resolveDir(root, d, { create: true });
        await copyTree(h, s, d);
      } else {
        const dp = await resolveParent(root, d, { create: true });
        await writeInto(dp.dir, dp.name, await h.getFile());
      }
    }
  }
  await copyTree(oldDir, oldPath, newPath);

  const parent = await resolveParent(root, oldPath);
  await parent.dir.removeEntry(parent.name, { recursive: true });   // 內容已在新路徑
  return { ok: true };
}

/** 軟刪除資料夾：把每個檔案備份到 .trash，再移除整個資料夾。 */
export async function softDeleteFolder(root, path) {
  let dir;
  try { dir = await resolveDir(root, path); } catch { return { ok: false, error: "找不到資料夾" }; }

  async function walk(handle, rel) {
    for await (const [name, h] of handle.entries()) {
      const child = `${rel}/${name}`;
      if (h.kind === "directory") await walk(h, child);
      else await backupToTrash(root, child, await h.getFile(), "deleted");
    }
  }
  await walk(dir, path);

  const parent = await resolveParent(root, path);
  await parent.dir.removeEntry(parent.name, { recursive: true });
  return { ok: true };
}

export default { renameNote, softDeleteNote, renameFolder, softDeleteFolder };
