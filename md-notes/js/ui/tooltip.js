/**
 * js/ui/tooltip.js
 * ───────────────────────────────────────────────────────────────
 * 責任：滑鼠靠上按鈕時，顯示「功能名稱 + 快捷鍵 + 簡介」的浮動說明。
 * 依賴：無
 * 不做：不決定按鈕有哪些（那是各 ui 模組用 data-* 宣告的）。
 *
 *   用法：任何元素加上這些屬性即可自動有 tooltip：
 *     data-tip-name="存檔"  data-tip-key="Ctrl+S"  data-tip-desc="把目前筆記寫入磁碟"
 */

let tip;

function ensureTip() {
  if (tip) return tip;
  tip = document.createElement("div");
  tip.className = "tooltip";
  tip.hidden = true;
  document.body.appendChild(tip);
  return tip;
}

function show(target) {
  const name = target.dataset.tipName;
  if (!name) return;
  const key = target.dataset.tipKey;
  const desc = target.dataset.tipDesc;
  const t = ensureTip();
  t.innerHTML =
    `<div class="tip-head"><span class="tip-name"></span>` +
    (key ? `<kbd class="tip-key"></kbd>` : "") + `</div>` +
    (desc ? `<div class="tip-desc"></div>` : "");
  t.querySelector(".tip-name").textContent = name;
  if (key) t.querySelector(".tip-key").textContent = key;
  if (desc) t.querySelector(".tip-desc").textContent = desc;

  const r = target.getBoundingClientRect();
  t.hidden = false;
  // 預設顯示在下方；貼齊左緣
  t.style.left = Math.min(r.left, window.innerWidth - t.offsetWidth - 8) + "px";
  t.style.top = (r.bottom + 6) + "px";
}

function hide() { if (tip) tip.hidden = true; }

export function init() {
  // 事件委派：整個 document 的 data-tip-name 元素都自動生效
  document.addEventListener("mouseover", (e) => {
    const target = e.target.closest("[data-tip-name]");
    if (target) show(target);
  });
  document.addEventListener("mouseout", (e) => {
    if (e.target.closest("[data-tip-name]")) hide();
  });
  // 捲動 / 點擊時收起，避免殘留
  document.addEventListener("click", hide, true);
  window.addEventListener("scroll", hide, true);
}

export default { init };
