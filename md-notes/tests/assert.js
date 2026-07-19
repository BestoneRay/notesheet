/**
 * tests/assert.js
 * ───────────────────────────────────────────────────────────────
 * 責任：極簡斷言工具。不引入任何測試框架，維持零 build step。
 * 結果寫進 window.__results，由 run.html 顯示。
 */

const results = [];

export function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, msg: err.message });
  }
}

export function ok(cond, msg) {
  if (!cond) throw new Error(msg || "expected truthy");
}

export function contains(haystack, needle) {
  if (!String(haystack).includes(needle))
    throw new Error(`expected to contain: ${JSON.stringify(needle)}\n  got: ${JSON.stringify(String(haystack).slice(0, 200))}`);
}

export function notContains(haystack, needle) {
  if (String(haystack).includes(needle))
    throw new Error(`expected NOT to contain: ${JSON.stringify(needle)}`);
}

export function eq(a, b) {
  if (a !== b) throw new Error(`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

export function report(container) {
  const pass = results.filter((r) => r.ok).length;
  const ng = results.length - pass;
  const rows = results
    .map(
      (r) =>
        `<div style="padding:4px 0;color:${r.ok ? "#0f6e56" : "#a32d2d"}">` +
        `${r.ok ? "PASS" : "NG  "} ${r.name}` +
        (r.ok ? "" : `<pre style="margin:4px 0 0 32px;color:#a32d2d;font-size:12px">${r.msg}</pre>`) +
        `</div>`
    )
    .join("");
  container.innerHTML =
    `<h2 style="color:${ng ? "#a32d2d" : "#0f6e56"}">PASS ${pass} / NG ${ng}</h2>` + rows;
  window.__results = { pass, ng, results };
}
