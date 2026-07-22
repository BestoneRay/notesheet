/**
 * js/ui/help.js
 * ───────────────────────────────────────────────────────────────
 * 責任：功能說明面板（Modal）。工具列「說明」按鈕開啟；× / Esc / 點背景關閉。
 * 不做：純靜態內容，不碰資料、不碰編輯器狀態。
 *
 *   ★ 內容全部是本檔作者手寫的固定字串（無使用者資料），故用 innerHTML 安全。
 *   ★ 內容須與實際功能一致。有效捷徑：Ctrl+O/N/S/E/M（E＝整篇原始碼，由 source-view 提供）
 *     與「/」（行首插入選單）；程式碼區塊原始碼靠「點區塊的 Edit」展開。
 *   ★ 表格＝Excel 式：右鍵選單（table-ui）＋Enter/Tab 移動＋Excel 貼上。標題收合仍停用，不列入。
 */

import bus from "../core/bus.js";

let overlay;

const CONTENT = `
  <h2>功能說明</h2>
  <p class="help-sub">這份說明介紹目前所有功能與快捷鍵。任何時候點工具列的「說明」都能再打開。</p>

  <h3>資料夾與筆記</h3>
  <ul>
    <li><b>選擇資料夾</b>：工具列「選擇資料夾」（<kbd>Ctrl+O</kbd>），指定一個資料夾當作筆記庫。</li>
    <li><b>瀏覽</b>：左側是資料夾樹，點三角形展開／收合資料夾，點筆記開啟。</li>
    <li><b>新增</b>：側邊欄上方（或把滑鼠移到某個資料夾那一列）的「＋筆記／＋資料夾」，輸入名稱按 <kbd>Enter</kbd> 即建立；下方會即時預覽「將建立的完整路徑」。工具列「新增筆記」（<kbd>Ctrl+N</kbd>）也可以。</li>
    <li><b>調整側邊欄寬度</b>：拖拉側邊欄與內文之間的分界線；<b>雙擊</b>分界線可還原預設寬度。</li>
  </ul>

  <h3>編輯內容</h3>
  <ul>
    <li><b>區塊控制把手</b>：游標停在某段落旁會浮現一個小圖示。<b>＋</b> 可插入新區塊（標題、清單、程式碼、表格、圖片、引言、分隔線…）；按住把手可<b>拖曳重排</b>區塊。</li>
    <li><b>斜線指令</b>：在空行開頭打 <code>/</code>，也會叫出同一個插入選單。</li>
    <li><b>表格（Excel 式操作）</b>：工具列表格鈕在游標處插入表格。之後：
      <ul>
        <li><b>「＝」把手（列／欄的控制點）</b>：滑鼠移到表格<b>最上緣</b>（欄的上方）或<b>最左緣</b>（列的左邊），會浮現一個像<b>等號</b>的小把手。
          <ul>
            <li><b>點一下</b> → 展開該列／該欄的小按鈕列：<b>對齊（左／中／右）</b>、<b>刪除整列／整欄</b>，同時會<b>選取整列／整欄</b>。這是選取一整列或一整欄最快的方式。</li>
            <li><b>按住拖曳</b> → <b>搬移整列／整欄的順序</b>。</li>
          </ul>
          旁邊圓形的 <b>＋</b> 則是在該位置<b>插入一列／一欄</b>。</li>
        <li><b>右鍵選單</b>：在任一儲存格上按<b>滑鼠右鍵</b>，即可<b>上／下插入列</b>、<b>左／右插入欄</b>、<b>刪除該列／欄</b>、<b>欄位對齊（置左／中／右）</b>、<b>清空選取儲存格</b>、<b>刪除整個表格</b>。這是最直覺的增刪欄位方式。</li>
        <li><b>鍵盤</b>：<kbd>Tab</kbd>／<kbd>Shift+Tab</kbd> 移到右／左一格；<kbd>Enter</kbd> 移到下一格。游標在<b>最後一列</b>再按 <kbd>Tab</kbd> 或 <kbd>Enter</kbd> 會<b>自動新增一列</b>，適合連續輸入。（<kbd>Shift+Enter</kbd> 保留為儲存格內換行。）</li>
        <li><b>框選</b>：按住滑鼠<b>拖曳</b>跨越多格，或 <kbd>Shift</kbd>＋點另一格，可選取一整片儲存格；選好後按 <kbd>Delete</kbd> 或右鍵「清空選取儲存格」可一次清空。拖曳欄邊界可<b>調整欄寬</b>。</li>
        <li><b>貼 Excel／Google 試算表</b>：在表格外貼上（<kbd>Ctrl+V</kbd>）一整片複製的儲存格，會自動轉成<b>乾淨的 Markdown 表格</b>，長度不一的列會<b>自動補齊</b>；在表格內貼上則會直接填入儲存格。</li>
      </ul>
    </li>
    <li><b>格式</b>：粗體、斜體、標題、清單、引言、連結等，操作跟一般所見即所得編輯器相同（選取文字會浮出格式列）。</li>
  </ul>

  <h3>公式、流程圖、SVG</h3>
  <p class="help-note">這幾種區塊<b>預設只顯示渲染結果、原始碼收起來</b>。要編輯原始碼，點該區塊右上角的 <b>Edit</b> 展開；再點一次可收合。</p>
  <ul>
    <li><b>LaTeX 公式</b>：用 <code>\`\`\`latex</code> 程式碼區塊，或用 <code>$$</code> 前後包住。</li>
    <li><b>Mermaid 流程圖</b>：用 <code>\`\`\`mermaid</code> 程式碼區塊。</li>
    <li><b>SVG 向量圖</b>：用 <code>\`\`\`svg</code> 程式碼區塊。</li>
  </ul>

  <h3>圖片</h3>
  <ul>
    <li><b>直接貼上</b>（<kbd>Ctrl+V</kbd>）：圖片會自動存成獨立檔（放在筆記庫的 <code>images/</code> 資料夾）並在編輯器顯示。存到磁碟的 <code>.md</code> 只會有乾淨的相對連結，方便日後處理。</li>
  </ul>

  <h3>標題與標籤</h3>
  <ul>
    <li><b>標題</b>：最上方的輸入框，對應筆記檔開頭 YAML 的 <code>title</code>。</li>
    <li><b>標籤</b>：標題下方可新增標籤（<kbd>Enter</kbd> 確認），對應 YAML 的 <code>tags</code>。</li>
  </ul>

  <h3>存檔與還原</h3>
  <ul>
    <li><b>手動存檔</b>：<kbd>Ctrl+S</kbd> 或工具列「存檔」。存檔前會先把舊版備份到 <code>.trash</code>，不會直接覆蓋消失。</li>
    <li><b>自動存檔</b>：有未存變更時，每 10 分鐘自動存一次（狀態列會顯示「已自動存檔」）。</li>
    <li><b>記住上次筆記</b>：下次開啟 App 會自動回到你上次編輯的那份筆記。</li>
  </ul>

  <h3>備份與復原</h3>
  <ul>
    <li>刪除的東西、以及每次存檔覆蓋前的舊版，都會備份到你筆記庫資料夾裡的 <code>.trash</code> 子資料夾（不會真的消失）。</li>
    <li><code>.trash</code> 以點開頭，在檔案總管／Finder 可能被當隱藏資料夾。要看到它：Windows 檔案總管勾「檢視 → 隱藏的項目」；Mac Finder 按 <kbd>⌘⇧.</kbd>（Command+Shift+句點）。</li>
    <li>備份檔名是「原路徑（斜線換成 <code>__</code>）＋時間戳＋deleted」，要復原就把內容複製回新的筆記即可。</li>
  </ul>

  <h3>心智圖畫布</h3>
  <ul>
    <li>畫布是<b>獨立檔案</b>（<code>.canvas</code>），會顯示在左側清單（前面有 ◈），點一下即可開啟；也能開啟別處（例如 AI）產生的 <code>.canvas</code> 檔。</li>
    <li>新增畫布：工具列「心智圖」、或左側「＋畫布」、或資料夾「⋯」選單的「新增畫布」。</li>
    <li>操作：雙擊空白處新增節點、拖動節點、拖節點右側圓點連線、滾輪縮放、拖空白處平移。</li>
    <li>節點：左上「◇」切換形狀（方／圓角／橢圓／菱形）、右下角拖曳調整大小、節點內文字支援 <b>Markdown</b>（點進去編輯原始碼，移開即渲染）。</li>
  </ul>

  <h3>整篇原始碼</h3>
  <ul>
    <li>工具列「原始碼」（<kbd>Ctrl+E</kbd>）可檢視／編輯目前筆記的完整 Markdown（含最上方的 YAML）。編輯後切回或切換筆記時會自動套用。</li>
  </ul>

  <h3>存成圖片</h3>
  <ul>
    <li>工具列「截圖」把目前筆記<b>整篇內容</b>渲染成 PNG 下載——只截內容本體、不含外框，長筆記（捲動看不到的部分）也會完整截到。首次使用會稍微載入一下。</li>
  </ul>

  <h3>Markdown 語法速查</h3>
  <p class="help-note">這個編輯器是「所見即所得」，多半不用手打語法；但存到磁碟是標準 Markdown，了解語法有助於檢視原始碼或給 AI 使用。</p>
  <ul>
    <li><b>標題</b>：<code># 大標</code>、<code>## 次標</code>、<code>### 小標</code>（井號愈多層級愈小）。</li>
    <li><b>強調</b>：<code>**粗體**</code>、<code>*斜體*</code>、<code>~~刪除線~~</code>、<code>\`行內程式碼\`</code>。</li>
    <li><b>清單</b>：<code>- 項目</code>（項目符號）、<code>1. 項目</code>（編號），縮排兩格變子項目。</li>
    <li><b>待辦</b>：<code>- [ ] 未完成</code>、<code>- [x] 已完成</code>。</li>
    <li><b>引言</b>：<code>&gt; 引用文字</code>。</li>
    <li><b>連結／圖片</b>：<code>[文字](網址)</code>；圖片前面多一個驚嘆號 <code>![說明](路徑)</code>。</li>
    <li><b>程式碼區塊</b>：用三個反引號 <code>\`\`\`</code> 包起來，第一行接語言（如 <code>js</code>、<code>python</code>）。</li>
    <li><b>表格</b>：<code>| 欄1 | 欄2 |</code> 換行 <code>| --- | --- |</code> 再接每一列。</li>
    <li><b>分隔線</b>：單獨一行 <code>---</code>。</li>
    <li><b>公式</b>：整塊用 <code>$$</code> 前後包住（LaTeX 語法）。</li>
  </ul>

  <h3>資料夾與筆記管理</h3>
  <ul>
    <li>把滑鼠移到某一列，右側會出現「<b>⋯</b>」按鈕，點開有：新增筆記、新增子資料夾（資料夾才有）、改名、刪除。</li>
    <li><b>改名</b>可同時當「移動」用；採「先複製到新位置驗證、再移除舊的」，不會遺失資料。</li>
    <li><b>刪除</b>一律是<b>軟刪除</b>：內容會先移到筆記庫的 <code>.trash</code> 資料夾，可從那裡復原。</li>
    <li><b>複選刪除</b>：按住 <kbd>Ctrl</kbd>（Mac 為 <kbd>⌘</kbd>）點選多個筆記／資料夾，再按 <kbd>Delete</kbd> 一次刪除（一樣先確認、可復原）。</li>
    <li><b>拖曳排序</b>：在同一層內把項目上下拖曳可自訂顯示順序。此順序只存在瀏覽器本機、<b>不會改動 <code>.md</code> 或資料夾</b>（換電腦／清瀏覽器資料會回到預設字母序）。</li>
  </ul>

  <h3>鍵盤快捷鍵</h3>
  <ul class="help-keys">
    <li><kbd>Ctrl+O</kbd> 選擇資料夾</li>
    <li><kbd>Ctrl+N</kbd> 新增筆記</li>
    <li><kbd>Ctrl+S</kbd> 存檔</li>
    <li><kbd>Ctrl+E</kbd> 整篇原始碼</li>
    <li><kbd>Ctrl+M</kbd> 新增心智圖畫布</li>
    <li><kbd>/</kbd> 插入區塊選單（行首）</li>
  </ul>`;

function open() { if (overlay) overlay.hidden = false; }
function close() { if (overlay) overlay.hidden = true; }

export function init() {
  overlay = document.createElement("div");
  overlay.id = "help-overlay";
  overlay.hidden = true;
  overlay.innerHTML =
    `<div class="help-modal" role="dialog" aria-label="功能說明">` +
      `<button class="help-close" title="關閉（Esc）">×</button>` +
      `<div class="help-body">${CONTENT}</div>` +
    `</div>`;
  document.body.appendChild(overlay);

  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });  // 點背景關閉
  overlay.querySelector(".help-close").addEventListener("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !overlay.hidden) close(); });

  bus.on("help:open", open);
}

export default { init };
