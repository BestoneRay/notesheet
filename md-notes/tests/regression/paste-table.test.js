/**
 * tests/regression/paste-table.test.js
 * ───────────────────────────────────────────────────────────────
 * 對應錯題：BUG-001「貼上文字+表格的混排內容，只留下表格，其他全消失」
 *
 * 根因：table-ui.js 的貼上攔截器只要 HTML「含」<table> 就 preventDefault
 * 並只插入第一個表格，把其餘內容全部丟棄。
 *
 * 這支測試守住的規則：
 *   「整份剪貼簿就是一個表格」→ 才可以接手
 *   「表格只是夾在其他內容之間」→ 必須放行，交給 Milkdown 保留全部內容
 *
 * 註：這裡測的是判斷邏輯本身（需要 DOMParser，故在瀏覽器跑）。
 *     Node 下會自動略過，不會誤報失敗。
 */

import { test, ok } from "../assert.js";

const hasDOM = typeof DOMParser !== "undefined";

// 與 table-ui.js 中 htmlOnlyTableGrid 相同的判斷規則。
// ★ 這裡刻意複寫一份而非 import：table-ui.js 內含 DOM 事件綁定，
//   直接 import 會在測試環境產生副作用。若 table-ui.js 的規則改了，
//   這份也要同步改 —— 這正是錯題本要求「改前改後都比對」的原因。
function isPureSingleTable(html) {
  if (!hasDOM) return null;
  let doc;
  try { doc = new DOMParser().parseFromString(html, "text/html"); } catch { return false; }
  if (!doc || !doc.body) return false;
  const tables = doc.body.querySelectorAll("table");
  if (tables.length !== 1) return false;
  const probe = doc.body.cloneNode(true);
  probe.querySelectorAll("table, style, script, meta, link, title, colgroup, col").forEach((el) => el.remove());
  const leftoverText = (probe.textContent || "").replace(/\u00a0/g, " ").trim();
  const leftoverEl = probe.querySelector("img, hr, pre, blockquote, h1, h2, h3, h4, h5, h6, ul, ol");
  return !(leftoverText || leftoverEl);
}

if (!hasDOM) {
  test("BUG-001 貼上判斷（需要瀏覽器 DOM，Node 下略過）", () => { ok(true); });
} else {
  test("BUG-001 純單一表格 → 接手轉表格", () => {
    ok(isPureSingleTable(`<table><tr><td>a</td><td>b</td></tr></table>`) === true);
  });

  test("BUG-001 文字+表格+文字 → 必須放行（否則文字會消失）", () => {
    const html = `<p>前面說明</p><table><tr><td>a</td></tr></table><p>後面結論</p>`;
    ok(isPureSingleTable(html) === false, "混排內容不可被接手");
  });

  test("BUG-001 多個表格 → 必須放行（否則只剩第一個）", () => {
    const html = `<table><tr><td>a</td></tr></table><table><tr><td>b</td></tr></table>`;
    ok(isPureSingleTable(html) === false);
  });

  test("BUG-001 Google Sheets 外殼包純表格 → 仍要接手", () => {
    const html = `<google-sheets-html-origin><table><tr><td>x</td></tr></table></google-sheets-html-origin>`;
    ok(isPureSingleTable(html) === true);
  });

  test("BUG-001 表格+圖片 → 必須放行（否則圖片消失）", () => {
    const html = `<table><tr><td>a</td></tr></table><img src="x.png">`;
    ok(isPureSingleTable(html) === false);
  });

  test("BUG-001 表格+程式碼區塊 → 必須放行", () => {
    const html = `<pre><code>console.log(1)</code></pre><table><tr><td>a</td></tr></table>`;
    ok(isPureSingleTable(html) === false);
  });
}
