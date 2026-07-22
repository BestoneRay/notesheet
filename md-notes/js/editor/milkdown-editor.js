/**
 * js/editor/milkdown-editor.js
 * ───────────────────────────────────────────────────────────────
 * 責任：用 Milkdown Crepe 當編輯器核心，接回本專案的 state / 存檔。
 *       取代自製的 live-editor（那套手動管焦點/重繪會有「點這裡壞那裡」的 bug）。
 * 依賴：milkdown（打包版）、core/state、core/bus
 * 不做：不自己管區塊/焦點（交給 ProseMirror）；不碰 frontmatter 顯示（props-panel 管）。
 *
 *   ★ Milkdown 是 Markdown 優先的 WYSIWYG：編輯 Markdown、即時渲染。正是 A1 要的。
 *   ★ Crepe 內建：浮動工具列、斜線選單(/)、表格編輯(Excel式)、程式碼(CodeMirror)、
 *     圖片區塊、KaTeX 公式。使用者清單上一堆功能免費得到。
 *   ★ 資料流仍是「Markdown 唯一真相」：Milkdown 的內容變更 -> 取出 Markdown -> state。
 */

import { Crepe, listener, listenerCtx, editorViewCtx, parserCtx } from "milkdown";
import bus from "../core/bus.js";
import state from "../core/state.js";
import * as tableCmd from "./table-commands.js";
import { toMarkdownForPaste } from "./paste-source.js";
import { decidePasteAction } from "./paste-router.js";
import tableUI, { detectTableGrid } from "./table-ui.js";
import { extractImages } from "../core/storage/images.js";
import { detectPreviewKind, needsXmlParsing } from "./preview-lang.js";

let crepe = null;
let root = null;
let suppressChange = false;  // 程式設值時，避免回頭觸發 state 更新造成迴圈
let imageResolver = null;    // 由 main 注入：把 .md 圖片路徑解析成可顯示的 blob URL（見 proxyDomURL）

// main 於啟動時注入圖片來源解析器（讀本機圖檔 → blob URL）。晚綁定：設定前後皆安全。
export function setImageResolver(fn) { imageResolver = fn; }

// ── 表格：把指令跑在「活的 ProseMirror View」上 ─────────────
// withView：同步取得目前 View 執行 fn 並回傳其結果（Milkdown 的 action 是同步的）。
// 讀取的是模組層級的 crepe，換筆記重建編輯器後仍指向最新的 View。
function withView(fn) {
  if (!crepe) return undefined;
  let result;
  crepe.editor.action((ctx) => { result = fn(ctx.get(editorViewCtx), ctx); });
  return result;
}

// 把一段 Markdown（目前只用於表格）解析成節點插到游標處；失敗退回併入 state 重載。
function insertMarkdown(md) {
  if (!crepe || !md) return;
  try {
    crepe.editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const parser = ctx.get(parserCtx);
      const doc = parser(md);
      const node = doc && doc.firstChild;
      if (!node) throw new Error("Markdown 解析失敗");
      const { state: pmState, dispatch } = view;
      dispatch(pmState.tr.replaceSelectionWith(node, false));
    });
  } catch (err) {
    const cur = state.getMarkdown();
    state.setMarkdown(cur ? cur + "\n\n" + md : md, "insert");
  }
}

const DEFAULT_TABLE_MD = "| 欄 1 | 欄 2 | 欄 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |";

// ★ BUG-003：貼上整段 Markdown 用的。與上面的 insertMarkdown 差別是
//   「插入全部區塊」而非只插第一個 —— 貼上通常是好幾段文字＋程式碼＋表格。
//   用 replaceWith(from, to, Fragment) 一次換掉選取範圍，游標位置由 ProseMirror 處理。
//   任何失敗都回傳 false，讓呼叫端放行給原本的貼上流程，絕不吃掉內容。
function insertMarkdownBlocks(md) {
  if (!crepe || !md) return false;
  let done = false;
  try {
    crepe.editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const parser = ctx.get(parserCtx);
      const doc = parser(md);
      if (!doc || !doc.content || doc.content.childCount === 0) return;
      const { state: pmState, dispatch } = view;
      const { from, to } = pmState.selection;
      dispatch(pmState.tr.replaceWith(from, to, doc.content).scrollIntoView());
      done = true;
    });
  } catch (err) {
    console.warn("[md-notes] Markdown 貼上失敗，改用原本的貼上流程：", err);
    return false;
  }
  return done;
}

// table-ui 透過 run() 觸發指令。除了插入 Markdown 表格，其餘都跑在活的 View 上。
const TABLE_RUNNERS = {
  insertRow: (v, a) => tableCmd.insertRow(v, a && a.dir, a && a.pos),
  insertColumn: (v, a) => tableCmd.insertColumn(v, a && a.dir, a && a.pos),
  deleteRow: (v, a) => tableCmd.deleteRow(v, a && a.pos),
  deleteColumn: (v, a) => tableCmd.deleteColumn(v, a && a.pos),
  deleteTable: (v, a) => tableCmd.deleteTable(v, a && a.pos),
  align: (v, a) => tableCmd.setColumnAlignment(v, a && a.align, a && a.pos),
  clearCells: (v) => tableCmd.clearCells(v),
  moveCell: (v, a) => tableCmd.moveCell(v, a && a.dir),
};

function runTableCommand(name, arg) {
  if (name === "insertTableMarkdown") { insertMarkdown(arg && arg.md); return; }
  const fn = TABLE_RUNNERS[name];
  if (!fn) return;
  withView((v) => fn(v, arg));
}

// frontmatter 由 props-panel/title-bar 專屬管理，不進 Milkdown 正文。
// 拆出 frontmatter 與正文：Milkdown 只吃正文。
function splitFrontmatter(md) {
  const text = String(md ?? "");
  if (text.startsWith("---\n")) {
    const end = text.indexOf("\n---", 4);
    if (end !== -1) {
      const after = end + 4;
      const fm = text.slice(0, after);
      // frontmatter 收尾 --- 後面通常跟著 \n 或 \n\n（空行）。
      // 去掉緊接的換行與空白行，讓正文從實際內容開始（否則 Milkdown 會多空行）。
      const body = text.slice(after).replace(/^\n+/, "");
      return { fm, body };
    }
  }
  return { fm: "", body: text };
}

let currentFm = "";  // 目前的 frontmatter（存檔時要接回正文前）

// 建立 Crepe 編輯器
async function createEditor(body) {
  if (crepe) { await crepe.destroy(); crepe = null; }
  root.innerHTML = "";

  crepe = new Crepe({
    root,
    defaultValue: body || "",
    // ★ Crepe 預設不渲染 mermaid（官方確認）。用 CodeMirror feature 的 renderPreview
    //   攔截 language === "mermaid" 的程式碼區塊，交給我們 vendor 的 mermaid 引擎渲染成 SVG。
    //   這是 Milkdown 官方推薦的接法（discussions #1479）。
    featureConfigs: {
      [Crepe.Feature.CodeMirror]: {
        // ★ Crepe 會傳第三參數 setPreview(node)。非同步渲染時，算完後呼叫它「換上新節點」，
        //   Milkdown 才會重新掛載。原本「回傳 placeholder 再改它的 innerHTML」行不通——
        //   preview 面板是把節點『序列化成 HTML 字串』快照掉的，事後改原節點不會反映，
        //   這正是一直卡在「圖表渲染中…」的真正原因。
        renderPreview: (language, content, setPreview) => {
          const code = (content || "").trim();
          if (!code) return null;

          // ★ BUG-006：不再只認「標籤剛好等於 svg/mermaid」。標籤含糊或沒標時
          //   改看內容特徵，避免 AI 標成 ```xml / ```html / 沒標就整個不渲染。
          const kind = detectPreviewKind(language, code);

          if (kind === "mermaid") {
            const holder = document.createElement("div");
            holder.className = "mermaid-preview";
            holder.textContent = "圖表渲染中…";
            renderMermaidInto(holder, code, setPreview); // 完成 → setPreview 換上新節點
            return holder;                               // 先顯示 placeholder
          }

          if (kind === "svg") {
            return buildSVGPreview(code);
          }

          return null; // 其他語言不預覽，維持正常程式碼區塊
        },
        // ★ 公式 / mermaid / SVG 這類「有預覽」的程式碼區塊，預設只顯示渲染結果、把原始碼收起來
        //   （點區塊上的「Edit」才展開原始碼）。純程式碼區塊（無預覽）不受影響，照常顯示原始碼。
        previewOnlyByDefault: true,
      },
      // ★ 圖片：磁碟 .md 存乾淨的相對路徑；顯示時用 proxyDomURL 把路徑即時讀成 blob URL 給 <img>。
      //   本機圖檔沒透過 HTTP 提供，直接拿路徑當 src 載不到；proxyDomURL 支援回傳 Promise，剛好用來讀本機檔。
      [Crepe.Feature.ImageBlock]: {
        proxyDomURL: (src) => (imageResolver ? imageResolver(src) : src),
      },
    },
  });

  // 監聽內容變更 -> 併回 state（含 frontmatter）
  crepe.editor.config((ctx) => {
    ctx.get(listenerCtx).markdownUpdated((_, markdown) => {
      if (suppressChange) return;
      const full = currentFm ? currentFm + "\n\n" + markdown : markdown;
      state.setMarkdown(full, "edit");
    });
  }).use(listener);

  await crepe.create();

  // ★ BUG-008：改用 ProseMirror 官方的 handlePaste，取代原本的 DOM 貼上攔截器。
  //
  //   為什麼換：DOM 攔截器有三個結構性弱點 ——
  //     1. preventDefault() 是全有全無，沒處理到的內容直接蒸發（BUG-001 就是這樣）
  //     2. 執行順序靠「事件階段＋註冊順序」，是隱性依賴（BUG-005 就是漏了捕獲階段）
  //     3. 多個攔截器互相不知道對方存在
  //   官方 API 解掉前兩個：回傳 false 就繼續正常流程（絕不吃掉內容），
  //   而且呼叫時機由 ProseMirror 的貼上管線定義好，不存在「掛錯階段」這種錯。
  //
  //   順序仍然正確：table-ui（純表格）與 mode-switch（圖片）是掛在外層的
  //   捕獲階段前置過濾，它們接手時會 stopPropagation()，ProseMirror 根本收不到，
  //   所以不會走到這裡。兩者都放行時，才輪到這個 handlePaste。
  //
  //   ★ 每次開檔都會重建編輯器（createEditor），所以這裡要重掛一次。
  applyPasteHandler();
}

// 把 handlePaste 掛到目前這個編輯器實例上。
// 用 setProps 而非重建 vendor bundle：setProps 會與既有 props 合併，不影響 Milkdown 其他設定。
function applyPasteHandler() {
  try {
    crepe.editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      if (!view || typeof view.setProps !== "function") {
        console.warn("[md-notes] 無法掛上 handlePaste（view.setProps 不存在）");
        return;
      }
      view.setProps({ handlePaste: handleEditorPaste });
    });
  } catch (err) {
    console.warn("[md-notes] 掛上 handlePaste 失敗：", err);
  }
}

/**
 * ProseMirror 的 handlePaste：回傳 true 代表「我處理掉了」，false／undefined 代表
 * 「交回原本流程」。★ 任何一步不確定就回 false —— 這樣最壞情況是維持原本行為，
 * 絕不會發生「攔下來卻沒貼進去」的內容遺失。
 *
 *   ★ BUG-010：圖片、表格、Markdown 三條路現在統一在這一個入口，
 *     優先順序由 paste-router.js 的 decidePasteAction() 決定（有測試釘住）。
 *     以前它們是三個各自掛的 DOM 監聽，順序靠事件階段與註冊次序，是隱性依賴。
 */
function handleEditorPaste(view, event) {
  try {
    const cd = event && event.clipboardData;
    if (!cd) return false;

    const plain = cd.getData("text/plain") || "";
    const html = cd.getData("text/html") || "";
    const fileCount = (cd.files && cd.files.length) || 0;
    const hasFileItem = !!(cd.items && Array.from(cd.items).some((it) => it.kind === "file"));

    // 需要 DOM／編輯器狀態才能算的，先算好再交給純判斷函式
    const tableGrid = detectTableGrid(plain, html);
    const inTable = !!withView((v) => tableCmd.isInTable(v.state));

    switch (decidePasteAction({ fileCount, hasFileItem, plain, html, inTable, tableGrid })) {
      case "image": {
        const imgs = extractImages(cd);
        if (!imgs.length) return false;              // 抓不到就交回原流程，不吃掉內容
        bus.emit("images:paste", { images: imgs });
        return true;
      }
      case "table-fill":
        // 填進既有表格。失敗（結構不符等）就退回插入新表格，絕不讓資料消失。
        if (withView((v) => tableCmd.fillCells(v, tableGrid))) return true;
        return insertMarkdownBlocks(tableCmd.gridToMarkdown(tableGrid));

      case "table":
        return insertMarkdownBlocks(tableCmd.gridToMarkdown(tableGrid));
      case "markdown":
        return insertMarkdownBlocks(toMarkdownForPaste(plain));  // 裸 SVG 會先被包成 ```svg 圍欄
      default:
        return false;                                 // 交回 ProseMirror 原本行為
    }
  } catch (err) {
    console.warn("[md-notes] 貼上處理失敗，改用原本流程：", err);
    return false;
  }
}

// 用 mermaid 引擎把語法渲染成 SVG，算完後透過 setPreview 交付「新節點」給 Milkdown 掛載。
// ★ 這裡一次處理三個雷：
//   1. 交付方式：不能改 placeholder 的 innerHTML（preview 面板已快照，改了不反映）→ 用 setPreview 換節點。
//   2. 量測：mermaid.render 需要目標暫掛「真實 DOM」量測尺寸 → 用已掛 document.body 的隱藏 sandbox。
//   3. 保險：render 逾時就顯示錯誤框，任何情況都不讓 UI 卡死在「圖表渲染中…」。
let mermaidMod = null;
let mermaidInitDone = false;
let mermaidSandbox = null;

function getMermaidSandbox() {
  if (mermaidSandbox && document.body.contains(mermaidSandbox)) return mermaidSandbox;
  mermaidSandbox = document.createElement("div");
  mermaidSandbox.style.cssText = "position:absolute;left:-99999px;top:0;width:800px;visibility:hidden;";
  document.body.appendChild(mermaidSandbox);
  return mermaidSandbox;
}

// 交付結果：優先用 setPreview（換節點，觸發 Milkdown 重新渲染）；沒有才退回改 placeholder。
function deliverPreview(setPreview, placeholder, node) {
  if (typeof setPreview === "function") setPreview(node);
  else { placeholder.innerHTML = ""; placeholder.appendChild(node); }
}

function makeErrorBox(msg) {
  const box = document.createElement("div");
  box.className = "block-error";
  box.textContent = msg;
  return box;
}

async function renderMermaidInto(placeholder, code, setPreview) {
  try {
    if (!mermaidMod) {
      mermaidMod = (await import("mermaid")).default;
    }
    if (!mermaidMod) {
      deliverPreview(setPreview, placeholder, makeErrorBox("mermaid 未載入（請確認 vendor/mermaid.min.js）"));
      return;
    }
    if (!mermaidInitDone) {
      mermaidMod.initialize({ startOnLoad: false, securityLevel: "strict", fontFamily: "inherit" });
      mermaidInitDone = true;
    }
    const id = "mmd-" + Math.random().toString(36).slice(2, 8);
    // 第三參數傳「已在 DOM 的容器」給 mermaid 量測；再加逾時保險，避免任何情況下無限卡住。
    const rendered = mermaidMod.render(id, code, getMermaidSandbox());
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("渲染逾時（8 秒）")), 8000));
    const { svg } = await Promise.race([rendered, timeout]);

    const box = document.createElement("div");
    box.className = "mermaid-preview";
    box.innerHTML = svg;
    deliverPreview(setPreview, placeholder, box);
  } catch (err) {
    deliverPreview(setPreview, placeholder, makeErrorBox("Mermaid 語法錯誤：" + ((err && err.message) || err)));
  }
}

// 用目前 state 內容重建編輯器（開檔、外部變更時）
async function loadFromState() {
  const { fm, body } = splitFrontmatter(state.getMarkdown());
  currentFm = fm;
  suppressChange = true;
  await createEditor(body);
  suppressChange = false;
}

// ★ BUG-007：SVG 預覽的建構。
//   之前用 holder.innerHTML = code，走的是「HTML 解析」，會把 feDropShadow 這類
//   camelCase 標籤轉成小寫而完全失效（濾鏡失效 → 套用該濾鏡的整個群組變透明，
//   看起來就像整張圖沒出來）。網路上的標準解法是改用 DOMParser 的 image/svg+xml
//   （XML 解析，大小寫敏感），順便還能用 parsererror 抓出格式錯誤。
//
//   策略：
//     1. 一律先用 XML 解析驗證 → 壞掉就顯示明確訊息，不再靜靜空白
//     2. 含 feDropShadow 這類「HTML 解析會壞」的標籤 → 用 <img> 內嵌 data URL
//        （瀏覽器會用 XML 解析該 data URL，大小寫保留；img 內的 SVG 不執行腳本、
//        不載外部資源，本身就是安全的呈現方式）
//     3. 其餘維持原本的行內渲染，不動已經正常的東西
function stripUnsafeSVG(el) {
  if (!el || el.nodeType !== 1) return;
  for (const child of Array.from(el.children)) {
    if (String(child.localName).toLowerCase() === "script") { child.remove(); continue; }
    stripUnsafeSVG(child);
  }
  for (const attr of Array.from(el.attributes || [])) {
    const name = attr.name.toLowerCase();
    if (name.startsWith("on")) el.removeAttribute(attr.name);                    // 事件處理器
    else if ((name === "href" || name === "xlink:href") &&
             !String(attr.value).trim().startsWith("#")) {
      el.removeAttribute(attr.name);                                             // 外部連結（離線環境載不到）
    }
  }
}

function buildSVGPreview(code) {
  const holder = document.createElement("div");
  holder.className = "svg-preview";

  // 1. 先用 XML 解析驗證（大小寫敏感，且能抓出格式錯誤）
  let doc = null;
  try { doc = new DOMParser().parseFromString(code, "image/svg+xml"); } catch (e) { doc = null; }
  const parseErr = doc && doc.querySelector("parsererror");
  const rootSvg = doc && doc.documentElement;
  if (!rootSvg || parseErr || String(rootSvg.localName).toLowerCase() !== "svg") {
    const why = (parseErr && parseErr.textContent) || "根元素不是 <svg>";
    console.warn("[md-notes] SVG 解析失敗：", why, "｜前 200 字：", code.slice(0, 200));
    holder.textContent = "SVG 無法解析（請確認標籤完整、有收尾的 </svg>）";
    return holder;
  }

  stripUnsafeSVG(rootSvg);

  // 2. 含「HTML 解析會壞」的標籤 → 走 img data URL，確保瀏覽器用 XML 解析
  if (needsXmlParsing(code)) {
    try {
      const xml = new XMLSerializer().serializeToString(rootSvg);
      const img = document.createElement("img");
      img.alt = "SVG";
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
      img.style.maxWidth = "100%";
      holder.appendChild(img);
      return holder;
    } catch (e) {
      console.warn("[md-notes] SVG 內嵌失敗，改用行內渲染：", e);
      // 失敗就往下走行內渲染，不讓圖整個消失
    }
  }

  // 3. 一般情況：維持原本的行內渲染
  holder.innerHTML = code;
  const svg = holder.querySelector("svg");
  if (!svg) {
    holder.textContent = "SVG 無法顯示（內容已通過解析，但無法建立節點）";
    return holder;
  }
  // 尺寸保險：沒有 viewBox 又沒給高度時，瀏覽器可能算成 0 高度＝看起來沒渲染。
  if (!svg.getAttribute("viewBox") && !svg.getAttribute("height")) {
    svg.setAttribute("height", "200");
  }
  svg.style.maxWidth = "100%";
  return holder;
}

export async function init(container) {
  root = container;

  // 開檔 -> 重建
  bus.on("note:opened", () => { loadFromState(); });

  // 插入表格（工具列「表格」按鈕）：插入預設空表格。
  bus.on("editor:insert-table", () => insertMarkdown(DEFAULT_TABLE_MD));

  // 表格 Excel 式操作介面（右鍵選單／鍵盤／貼上）。只掛一次 DOM 監聽。
  tableUI.init({ run: runTableCommand, query: withView });

  // 圖片存好後 -> 在編輯器插入 Markdown 圖片語法
  bus.on("images:inserted", ({ links }) => {
    if (!crepe) return;
    // ★ 插入「真正的圖片節點」，而不是純文字。之前用 insertText 插入 `![](...)` 字串，
    //   ProseMirror 只當成字面文字顯示（就是畫面看到 ![]() 的原因）。
    try {
      crepe.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const { state: pmState, dispatch } = view;
        const imageType = pmState.schema.nodes.image;
        if (!imageType) throw new Error("schema 無 image 節點");
        let tr = pmState.tr;
        for (const src of links) {
          tr = tr.replaceSelectionWith(imageType.create({ src }), false);
        }
        dispatch(tr);
      });
    } catch (err) {
      // 退路：併入 state 以 Markdown 重載，Milkdown 會把 ![](...) 解析成正式圖片節點（至少 .md 正確）。
      const md = links.map((l) => `![](${l})`).join("\n\n");
      const cur = state.getMarkdown();
      state.setMarkdown(cur ? cur + "\n\n" + md : md, "paste");
    }
  });

  // 外部變更（貼上、標籤/標題改動）-> 更新編輯器內容
  bus.on("state:changed", ({ origin }) => {
    if (origin === "edit") return;
    if (origin === "title" || origin === "props") {
      currentFm = splitFrontmatter(state.getMarkdown()).fm;
      return;
    }
    loadFromState();
  });

  await loadFromState();
}

export default { init, setImageResolver };
