/**
 * js/ui/resizer.js
 * ───────────────────────────────────────────────────────────────
 * 責任：側邊欄與工作區之間的可拖拉分界線。拖動調整側邊欄寬度，並記住（localStorage）。
 * 不做：不碰側邊欄內容、不碰編輯器。只調整 #sidebar 的寬度。
 *
 *   ★ #sidebar 是 flex 項目，拖動時直接設 inline flex-basis 覆蓋預設寬度；寬度夾在 MIN~MAX。
 *   ★ 寬度存 localStorage（純數字），啟動時套用；localStorage 不可用一律靜默失敗。
 */

const WIDTH_KEY = "md-notes:sidebarWidth";
const MIN = 140;
const MAX = 560;

function clamp(w) { return Math.max(MIN, Math.min(MAX, w)); }

function loadWidth() {
  try {
    const v = parseInt(localStorage.getItem(WIDTH_KEY), 10);
    return Number.isFinite(v) ? v : null;
  } catch { return null; }
}

function saveWidth(w) {
  try { localStorage.setItem(WIDTH_KEY, String(Math.round(w))); } catch {}
}

export function init() {
  const layout = document.getElementById("layout");
  const sidebar = document.getElementById("sidebar");
  const resizer = document.getElementById("sidebar-resizer");
  if (!layout || !sidebar || !resizer) return;

  // 套用上次記住的寬度
  const saved = loadWidth();
  if (saved) sidebar.style.flexBasis = clamp(saved) + "px";

  let dragging = false;

  const onMove = (e) => {
    if (!dragging) return;
    const left = layout.getBoundingClientRect().left;
    sidebar.style.flexBasis = clamp(e.clientX - left) + "px";
  };

  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    document.body.classList.remove("resizing");
    saveWidth(sidebar.getBoundingClientRect().width);
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
  };

  resizer.addEventListener("mousedown", (e) => {
    e.preventDefault();               // 避免拖動時選取文字
    dragging = true;
    document.body.classList.add("resizing");
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  });

  // 雙擊分界線 → 還原預設寬度（220px）
  resizer.addEventListener("dblclick", () => {
    sidebar.style.flexBasis = "220px";
    saveWidth(220);
  });
}

export default { init };
