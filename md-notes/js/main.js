/**
 * js/main.js
 * ───────────────────────────────────────────────────────────────
 * 責任：唯一組裝點。初始化各模組、協調 storage I/O 與 canvas。
 * 不做：不放業務邏輯，只接線與「事件 -> storage 呼叫」的協調。
 */

import bus from "./core/bus.js";
import state from "./core/state.js";
import vault from "./core/storage/vault.js";
import { listTree, flattenFiles, readNote } from "./core/storage/reader.js";
import { writeNote } from "./core/storage/writer.js";
import { ensureDir, resolveFile } from "./core/storage/paths.js";
import { renameNote, softDeleteNote, renameFolder, softDeleteFolder } from "./core/storage/fs-ops.js";
import session from "./core/storage/session.js";
import { createSaveGuard } from "./core/save-guard.js";

import shortcuts from "./ui/shortcuts.js";
import tooltip from "./ui/tooltip.js";
import toolbar from "./ui/toolbar.js";
import sidebar from "./ui/sidebar.js";
import resizer from "./ui/resizer.js";
import sourceView from "./ui/source-view.js";
import help from "./ui/help.js";
import outline from "./ui/outline.js";
import titleBar from "./ui/title-bar.js";
import propsPanel from "./ui/props-panel.js";
import modeSwitch from "./ui/mode-switch.js";
import canvas from "./canvas/canvas.js";
import { saveImage } from "./core/storage/images.js";
import milkdownEditor from "./editor/milkdown-editor.js";

let dirHandle = null;
let canvasReady = false;
let canvasVisible = false;

// ★ 換檔前把 Markdown 的未存變更寫回磁碟（BUG-002）。
//   getRoot 用函式取值，因為 dirHandle 是選資料夾後才有的。
const flushNoteSave = createSaveGuard({
  getCurrentNote: () => state.getCurrentNote(),
  getMarkdown: () => state.getMarkdown(),
  isDirty: () => state.isDirty(),
  getRoot: () => dirHandle,
  writeNote,
  markSaved: () => state.markSaved(),
});

async function refreshTree() {
  if (!dirHandle) return;
  try { bus.emit("vault:tree", { tree: await listTree(dirHandle) }); }
  catch (err) { bus.emit("toast", { msg: `讀取清單失敗：${err.message}` }); }
}

async function useVault(handle) {
  dirHandle = handle;
  await refreshTree();
  bus.emit("toast", { msg: "資料夾已就緒" });
}

// ── 文件模型：一份「文件」可能是筆記(.md)或畫布(.canvas)，開啟時依副檔名切換視圖 ──
function ensureCanvasInit() {
  if (!canvasReady) { canvas.init(document.getElementById("canvas"), saveCanvasDebounced); canvasReady = true; }
}
function showCanvasView() {
  ensureCanvasInit();
  document.getElementById("canvas").hidden = false;
  document.getElementById("viewer").hidden = true;
  canvasVisible = true;
}
function showEditorView() {
  document.getElementById("canvas").hidden = true;
  document.getElementById("viewer").hidden = false;
  canvasVisible = false;
}
async function openCanvasFile(path) {
  ensureCanvasInit();
  let json = { nodes: [], edges: [] };
  try { json = JSON.parse(await readNote(dirHandle, path)); } catch {}
  canvas.setData(json);
  state.openNote(path, "");                 // 記住/標題/highlight（編輯器會收到但被隱藏）
}
// 統一開檔入口：依副檔名決定用畫布或編輯器
async function openDocument(path) {
  if (!dirHandle || !path) return;
  await flushCanvasSave();                   // 切換前先把目前畫布存好，避免快速切換遺失/覆蓋

  // ★ BUG-002：切換前把「目前 Markdown 的未存變更」也存好。
  //   存不掉就「不切換」——內容仍留在編輯器裡，使用者可重試或手動存，
  //   總比切過去之後內容從記憶體消失、只剩磁碟舊版好。
  const flushed = await flushNoteSave();
  if (!flushed.ok) {
    bus.emit("toast", { msg: `${flushed.error}（已取消切換，內容仍在編輯器中）` });
    return;
  }

  try {
    if (path.endsWith(".canvas")) { await openCanvasFile(path); return; }
    state.openNote(path, await readNote(dirHandle, path));
  } catch (err) { bus.emit("toast", { msg: `開檔失敗：${err.message}` }); }
}
// 開檔後切換到對應視圖（畫布 or 編輯器）
bus.on("note:opened", ({ name }) => {
  if ((name || "").endsWith(".canvas")) showCanvasView(); else showEditorView();
});

// 啟動時嘗試自動回到「上次開啟的筆記」。
// 這是還原體驗，不是關鍵路徑：任何一步失敗都靜默略過，維持空白、絕不擋啟動。
async function reopenLastNote() {
  if (!dirHandle) return;
  const last = session.getLastNote();
  if (!last) return;                          // 沒記錄：維持空白
  try {
    const paths = flattenFiles(await listTree(dirHandle));
    if (!paths.includes(last)) return;        // 上次的檔案已不在（換了資料夾/檔案不在）→ 略過
    await openDocument(last);
  } catch { /* 開檔失敗就維持空白，不擋啟動、不跳錯誤 */ }
}

// ── 資料夾 ──────────────────────────────────────
bus.on("vault:pick", async () => {
  try { await useVault(await vault.pickVault()); }
  catch (err) { bus.emit("toast", { msg: err.message }); }
});

// ── 開檔（筆記或畫布，依副檔名路由）──────────────
bus.on("note:open", (name) => openDocument(name));

// ── 建立筆記（由側邊欄就地輸入框送來 {parent, name}，不再用 prompt）──
// 立刻在磁碟建立空檔並開啟 → 馬上出現在資料夾樹裡。
// resolveFile create:true 是「非破壞性」：同名檔已存在時不會清空，只會照原樣返回。
bus.on("note:create", async ({ parent = "", name } = {}) => {
  if (!dirHandle) { bus.emit("toast", { msg: "請先選擇資料夾" }); return; }
  const nm = String(name || "").trim();
  if (!nm) return;
  const file = nm.endsWith(".md") ? nm : nm + ".md";
  const path = parent ? `${parent}/${file}` : file;
  try {
    await resolveFile(dirHandle, path, { create: true, makeDirs: true }); // 建空檔（已存在不覆寫）
    await refreshTree();                                                  // 立刻入樹

    // ★ BUG-002：建新檔也是一次「切換」，先把目前筆記的未存變更存好再開新的。
    const flushed = await flushNoteSave();
    if (!flushed.ok) {
      bus.emit("toast", { msg: `${flushed.error}（新筆記已建立，但尚未切換過去）` });
      return;
    }

    state.openNote(path, await readNote(dirHandle, path));                // 開啟（已存在則載入原內容）
  } catch (err) {
    bus.emit("toast", { msg: `建立筆記失敗：${err.message}` });
  }
});

// ── 建立資料夾（由側邊欄就地輸入框送來 {parent, name}）──
bus.on("folder:create", async ({ parent = "", name } = {}) => {
  if (!dirHandle) { bus.emit("toast", { msg: "請先選擇資料夾" }); return; }
  const nm = String(name || "").trim();
  if (!nm) return;
  const path = parent ? `${parent}/${nm}` : nm;
  try {
    await ensureDir(dirHandle, path);        // 冪等：已存在不覆寫、不報錯
    await refreshTree();
    bus.emit("toast", { msg: `已建立資料夾：${path}` });
  } catch (err) {
    bus.emit("toast", { msg: `建立資料夾失敗：${err.message}` });
  }
});

// 由某路徑的舊名換成新名，得到同資料夾下的新路徑（如 a/old.md + new.md -> a/new.md）
function siblingPath(oldPath, newLeaf) {
  const parts = oldPath.split("/"); parts.pop();
  const parent = parts.join("/");
  return parent ? `${parent}/${newLeaf}` : newLeaf;
}

// ── 改名／移動筆記（sidebar 送 {path, name}）──
bus.on("note:rename", async ({ path, name } = {}) => {
  if (!dirHandle || !path || !name) return;
  const leaf = name.endsWith(".md") ? name : name + ".md";
  const newPath = siblingPath(path, leaf);
  if (newPath === path) return;
  const wasCurrent = state.getCurrentNote() === path;
  const r = await renameNote(dirHandle, path, newPath);
  if (!r.ok && !r.unchanged) { bus.emit("toast", { msg: r.error }); return; }
  await refreshTree();
  if (wasCurrent) { try { state.openNote(newPath, await readNote(dirHandle, newPath)); } catch {} }
  bus.emit("toast", { msg: "已改名" });
});

// ── 改名／移動資料夾（sidebar 送 {path, name}）──
bus.on("folder:rename", async ({ path, name } = {}) => {
  if (!dirHandle || !path || !name) return;
  const newPath = siblingPath(path, name);
  if (newPath === path) return;
  const cur = state.getCurrentNote();
  const curInside = cur && cur.startsWith(path + "/");
  const r = await renameFolder(dirHandle, path, newPath);
  if (!r.ok && !r.unchanged) { bus.emit("toast", { msg: r.error }); return; }
  await refreshTree();
  if (curInside) {
    const moved = newPath + cur.slice(path.length);   // 換掉路徑前綴
    try { state.openNote(moved, await readNote(dirHandle, moved)); } catch {}
  }
  bus.emit("toast", { msg: "資料夾已改名" });
});

// ── 搬移到別的資料夾（sidebar 拖曳送來 {path, newPath, kind}）──
//   ★ 用的是既有的 renameNote / renameFolder：它們本來就支援跨資料夾，
//     而且做法是「先複製到新位置 → 讀回驗證 → 確認無誤才移除舊的」，
//     目標已存在時一律擋下不覆蓋。所以搬移過程中內容永遠有一份完好的副本。
bus.on("item:move", async ({ path, newPath, kind } = {}) => {
  if (!dirHandle || !path || !newPath || path === newPath) return;

  // 先把目前筆記的未存變更寫回磁碟，否則搬移是從磁碟複製，記憶體裡的新編輯會遺失（BUG-002 的原則）。
  const flushed = await flushNoteSave();
  if (!flushed.ok) { bus.emit("toast", { msg: `${flushed.error}（已取消搬移）` }); return; }

  const cur = state.getCurrentNote();
  const curIsIt = cur === path;
  const curInside = cur && cur.startsWith(path + "/");

  const r = kind === "folder"
    ? await renameFolder(dirHandle, path, newPath)
    : await renameNote(dirHandle, path, newPath);
  if (!r.ok && !r.unchanged) { bus.emit("toast", { msg: r.error }); return; }

  await refreshTree();
  const moved = curIsIt ? newPath : (curInside ? newPath + cur.slice(path.length) : null);
  if (moved) { try { state.openNote(moved, await readNote(dirHandle, moved)); } catch {} }
  bus.emit("toast", { msg: `已搬移到 ${newPath}` });
});

// ── 刪除筆記（軟刪除到 .trash）──
bus.on("note:delete", async ({ path } = {}) => {
  if (!dirHandle || !path) return;
  const wasCurrent = state.getCurrentNote() === path;
  const r = await softDeleteNote(dirHandle, path);
  if (!r.ok) { bus.emit("toast", { msg: r.error }); return; }
  await refreshTree();
  if (wasCurrent) state.openNote("", "");   // 目前開的就是它 → 清空編輯器
  bus.emit("toast", { msg: "已刪除（可在 .trash 復原）" });
});

// ── 刪除資料夾（軟刪除到 .trash）──
bus.on("folder:delete", async ({ path } = {}) => {
  if (!dirHandle || !path) return;
  const cur = state.getCurrentNote();
  const curInside = cur && cur.startsWith(path + "/");
  const r = await softDeleteFolder(dirHandle, path);
  if (!r.ok) { bus.emit("toast", { msg: r.error }); return; }
  await refreshTree();
  if (curInside) state.openNote("", "");
  bus.emit("toast", { msg: "資料夾已刪除（可在 .trash 復原）" });
});

// ── 批次刪除複選的多個項目（皆軟刪除）──
bus.on("items:delete", async ({ items } = {}) => {
  if (!dirHandle || !items || !items.length) return;
  const cur = state.getCurrentNote();
  let curGone = false, okCount = 0;
  for (const it of items) {
    const r = it.kind === "folder" ? await softDeleteFolder(dirHandle, it.path) : await softDeleteNote(dirHandle, it.path);
    if (r.ok) { okCount++; if (cur && (cur === it.path || cur.startsWith(it.path + "/"))) curGone = true; }
  }
  await refreshTree();
  if (curGone) state.openNote("", "");
  bus.emit("toast", { msg: `已刪除 ${okCount} 項（可在 .trash 復原）` });
});
bus.on("note:opened", ({ name }) => session.setLastNote(name));

// ── 存檔（.md 與 canvas .canvas 分開）────────────
bus.on("note:save", async () => {
  if (!dirHandle) { bus.emit("toast", { msg: "請先選擇資料夾" }); return; }
  const name = state.getCurrentNote();
  if (!name) { bus.emit("toast", { msg: "沒有開啟中的筆記或畫布" }); return; }
  if (name.endsWith(".canvas")) {         // 畫布：存 JSON
    try { await writeNote(dirHandle, name, JSON.stringify(canvas.getData(), null, 2)); bus.emit("toast", { msg: "畫布已存檔" }); }
    catch (err) { bus.emit("toast", { msg: `存檔失敗：${err.message}` }); }
    return;
  }
  try {
    const r = await writeNote(dirHandle, name, state.getMarkdown());
    if (r.ok) { state.markSaved(); await refreshTree(); }
    else bus.emit("toast", { msg: r.error });
  } catch (err) { bus.emit("toast", { msg: `存檔失敗：${err.message}` }); }
});

// ── 自動存檔（每 10 分鐘）────────────────────────
// 只在「有選資料夾 + 有開筆記 + 有未存變更」三者都成立時才寫。
// 沿用 writeNote 的安全路徑（先備份 .trash → 寫 → 讀回驗證 → 不符還原 → 永不刪檔）；
// markSaved() 發的是 state:saved（非 state:changed），所以不會觸發編輯器重載、不打斷打字。
const AUTOSAVE_INTERVAL_MS = 10 * 60 * 1000; // 10 分鐘；要調頻率改這個常數即可

async function autoSave() {
  if (!dirHandle) return;             // 沒選資料夾：靜默略過（不跳提示）
  const name = state.getCurrentNote();
  if (!name) return;                  // 沒開筆記：略過
  if (name.endsWith(".canvas")) return;  // 畫布由 saveCanvasDebounced 即時存，這裡略過
  if (!state.isDirty()) return;       // 沒有未存變更：不重寫，避免無謂的 .trash 備份堆積
  try {
    const r = await writeNote(dirHandle, name, state.getMarkdown());
    if (r.ok) {
      state.markSaved();
      await refreshTree();
      const t = new Date().toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false });
      bus.emit("toast", { msg: `已自動存檔（${t}）` });
    } else {
      bus.emit("toast", { msg: `自動存檔失敗：${r.error}` });
    }
  } catch (err) {
    bus.emit("toast", { msg: `自動存檔失敗：${err.message}` });
  }
}

// ── 心智圖畫布 ──────────────────────────────────
// 存檔在「編輯當下」就捕捉畫布路徑與資料快照，避免使用者在 800ms 內切換到別的
// 文件時，把 A 畫布的存檔寫成 B 的內容、或漏存。
function saveCanvasDebounced() {
  const name = state.getCurrentNote();
  if (!dirHandle || !name || !name.endsWith(".canvas")) return;
  const snapshot = JSON.stringify(canvas.getData(), null, 2);
  clearTimeout(saveCanvasDebounced._t);
  saveCanvasDebounced._t = setTimeout(async () => {
    try { await writeNote(dirHandle, name, snapshot); }
    catch (err) { bus.emit("toast", { msg: `畫布存檔失敗：${err.message}` }); }
  }, 800);
}
// 切換文件前，把目前畫布（若有）立即存好，並取消待處理的延遲存檔。
async function flushCanvasSave() {
  const name = state.getCurrentNote();
  if (!dirHandle || !name || !name.endsWith(".canvas")) return;
  clearTimeout(saveCanvasDebounced._t);
  try { await writeNote(dirHandle, name, JSON.stringify(canvas.getData(), null, 2)); }
  catch (err) { bus.emit("toast", { msg: `畫布存檔失敗：${err.message}` }); }
}

// 新增（或開啟已存在的）獨立畫布檔。sidebar 送 {parent, name}。
bus.on("canvas:create", async ({ parent = "", name } = {}) => {
  if (!dirHandle) { bus.emit("toast", { msg: "請先選擇資料夾" }); return; }
  const nm = String(name || "").trim();
  if (!nm) return;
  const leaf = nm.endsWith(".canvas") ? nm : nm + ".canvas";
  const path = parent ? `${parent}/${leaf}` : leaf;
  try {
    let exists = false;
    try { await readNote(dirHandle, path); exists = true; } catch {}     // 已存在就直接開、不覆蓋
    if (!exists) await writeNote(dirHandle, path, JSON.stringify({ nodes: [], edges: [] }, null, 2));
    await refreshTree();
    await openCanvasFile(path);
    bus.emit("toast", { msg: exists ? "已開啟畫布" : `已建立畫布：${path}` });
  } catch (err) { bus.emit("toast", { msg: `建立畫布失敗：${err.message}` }); }
});

// ── 貼圖 + 圖片顯示解析 ──────────────────────────
// 圖片統一存根目錄 images/。.md 裡連結相對「筆記所在資料夾」（子資料夾筆記補 ../ 前綴），
// 例：a/b/note.md → "../../images/xxx.png"；根目錄筆記 → "images/xxx.png"。
// 顯示時本機圖檔沒走 HTTP，直接拿路徑當 <img src> 載不到 → 用 proxyDomURL 讀檔轉成 blob URL。
const imageBlobCache = new Map();   // 「相對根目錄的路徑」-> blobURL（顯示用）

function imageLinkPrefix() {
  const note = state.getCurrentNote() || "";
  const depth = note.split("/").length - 1;     // 資料夾層數
  return "../".repeat(Math.max(0, depth));
}

// 目前筆記所在的資料夾路徑（"a/b/note.md" -> "a/b"；根目錄筆記 -> ""）
function noteFolderPath() {
  const parts = (state.getCurrentNote() || "").split("/");
  parts.pop();
  return parts.join("/");
}

// 把「相對目前筆記的連結」正規化成「相對根目錄的路徑」（處理 ../ 與 ./）
function toRootRelative(src) {
  const base = noteFolderPath();
  const combined = base ? `${base}/${src}` : src;
  const stack = [];
  for (const seg of combined.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") stack.pop();
    else stack.push(seg);
  }
  return stack.join("/");
}

// proxyDomURL 用：把 .md 圖片連結解析成可顯示的 blob URL（外部網址原樣返回）。
async function resolveImageSrc(src) {
  if (!src || /^(https?:|data:|blob:)/i.test(src)) return src;   // 外部/已可載入 → 原樣
  if (!dirHandle) return src;
  const rootRel = toRootRelative(src);
  const cached = imageBlobCache.get(rootRel);
  if (cached) return cached;
  try {
    const fh = await resolveFile(dirHandle, rootRel);           // create:false，不存在就 throw
    const url = URL.createObjectURL(await fh.getFile());
    imageBlobCache.set(rootRel, url);
    return url;
  } catch {
    return src;   // 讀不到就原樣（顯示破圖，不擋）
  }
}

bus.on("images:paste", async ({ images }) => {
  if (!dirHandle) { bus.emit("toast", { msg: "請先選擇資料夾才能貼圖" }); return; }
  const prefix = imageLinkPrefix();
  const links = [];
  for (const img of images) {
    try {
      const rel = await saveImage(dirHandle, img.blob, img.ext);  // "images/xxx.png"（存根目錄）
      imageBlobCache.set(rel, URL.createObjectURL(img.blob));      // 先快取 blobURL，貼上即可顯示
      links.push(prefix + rel);                                    // 子資料夾筆記 → 補上 ../ 前綴
    } catch (err) {
      bus.emit("toast", { msg: `圖片儲存失敗：${err.message}` });
    }
  }
  if (links.length) bus.emit("images:inserted", { links });
});

// ── 全文截圖：把編輯區渲染成 PNG 下載（html-to-image 延遲載入，首次截圖才載）──
//   改用 html-to-image：它靠瀏覽器自身渲染（foreignObject），不會有 html2canvas 自寫 CSS 解析
//   遇到 color() 函式就爆掉的問題，對 mermaid/公式也較準。
let htiPromise = null;
function loadHtmlToImage() {
  if (globalThis.htmlToImage) return Promise.resolve(globalThis.htmlToImage);
  if (htiPromise) return htiPromise;
  htiPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "./vendor/html-to-image.js";
    s.onload = () => resolve(globalThis.htmlToImage);
    s.onerror = () => reject(new Error("html-to-image 載入失敗（確認 vendor/html-to-image.js）"));
    document.head.appendChild(s);
  });
  return htiPromise;
}

bus.on("note:screenshot", async () => {
  const viewer = document.getElementById("viewer");
  if (!viewer) return;
  // 只截「內容本體」：抓內層 ProseMirror（沒有就退回 .milkdown / #viewer），避開外層邊框與多餘留白
  const target = viewer.querySelector(".ProseMirror") || viewer.querySelector(".milkdown") || viewer;
  try {
    bus.emit("toast", { msg: "產生截圖中…" });
    const hti = await loadHtmlToImage();
    const bg = getComputedStyle(document.body).backgroundColor || "#ffffff";
    // 暫時解除捲動限制 + 統一乾淨內距，讓整篇內容都截到且四周留白一致；截完還原
    const prev = { height: target.style.height, maxHeight: target.style.maxHeight, overflow: target.style.overflow, padding: target.style.padding };
    target.style.height = "auto";
    target.style.maxHeight = "none";
    target.style.overflow = "visible";
    target.style.padding = "20px 24px";
    let dataUrl;
    try {
      dataUrl = await hti.toPng(target, {
        backgroundColor: bg, pixelRatio: 2,
        width: target.scrollWidth, height: target.scrollHeight,
      });
    } finally {
      target.style.height = prev.height;
      target.style.maxHeight = prev.maxHeight;
      target.style.overflow = prev.overflow;
      target.style.padding = prev.padding;
    }
    const a = document.createElement("a");
    const base = (state.getCurrentNote() || "note").replace(/\.(md|canvas)$/, "").replace(/[\\/]/g, "_") || "note";
    a.href = dataUrl;
    a.download = `${base}.png`;
    a.click();
    bus.emit("toast", { msg: "截圖已下載" });
  } catch (err) {
    bus.emit("toast", { msg: `截圖失敗：${err.message}` });
  }
});

// ── 啟動 ────────────────────────────────────────
async function boot() {
  milkdownEditor.setImageResolver(resolveImageSrc);   // 讓編輯器能把圖片路徑讀成 blob URL 顯示
  shortcuts.init();
  tooltip.init();
  toolbar.init();
  sidebar.init();
  resizer.init();
  sourceView.init();
  help.init();
  outline.init();
  titleBar.init();
  propsPanel.init();
  await modeSwitch.init();

  // 大綱點擊 -> 捲到對應區塊
  bus.on("outline:goto", (index) => {
    const viewer = document.getElementById("viewer");
    const el = viewer && viewer.children[index];
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // 每 10 分鐘自動存檔（內部自行判斷是否該寫；沒開檔/沒變更就靜默略過）
  setInterval(autoSave, AUTOSAVE_INTERVAL_MS);

  if (!vault.isSupported()) {
    bus.emit("toast", { msg: "此瀏覽器不支援資料夾存取，請用 Chrome / Edge 並以 localhost 開啟" });
    return;
  }
  const stored = await vault.getStoredVault();
  if (stored) {
    const perm = await vault.ensurePermission(stored, false);
    if (perm === "granted") { await useVault(stored); await reopenLastNote(); }
    else bus.emit("toast", { msg: "點「選擇資料夾」以恢復上次的位置" });
  }
}

boot();
