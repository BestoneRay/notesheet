/**
 * tools/run-tests.mjs
 * ───────────────────────────────────────────────────────────────
 * 責任：在 Node 下跑「不需要瀏覽器」的回歸測試，供改前 / 改後快速確認。
 *
 *   ★ 這不是 build step。專案不需要它也能正常執行；
 *     它只是把 tests/ 底下的純邏輯測試在終端機跑一遍，方便自動驗證。
 *   ★ 需要 DOM 的測試（貼上判斷等）會自動略過，請仍以瀏覽器的
 *     tests/run.html 為完整結果。
 *
 * 跑法：  node tools/run-tests.mjs
 * 結束碼：全過 0；有失敗 1（可接進任何自動化流程）
 */

import { getResults } from "../tests/assert.js";

const FILES = [
  "../tests/regression/save-guard.test.js",
  "../tests/regression/paste-table.test.js",
  "../tests/regression/paste-source.test.js",
  "../tests/regression/preview-lang.test.js",
  "../tests/regression/paste-router.test.js",
  "../tests/regression/table-fill.test.js",
  "../tests/regression/table-row-type.test.js",
  "../tests/regression/list-format.test.js",
  "../tests/regression/katex-clip.test.js",
  "../tests/regression/tree-drop.test.js",
  "../tests/regression/shortcuts.test.js",
];

for (const f of FILES) {
  await import(new URL(f, import.meta.url).href);
}

const { pass, ng, results } = getResults();

for (const r of results) {
  console.log(`  ${r.ok ? "PASS" : "NG  "} ${r.name}${r.ok ? "" : "\n        → " + r.msg}`);
}
console.log(`\n  PASS ${pass} / NG ${ng}\n`);
process.exit(ng ? 1 : 0);
