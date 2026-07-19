#!/usr/bin/env node
/**
 * tools/build-milkdown.mjs — 把 Milkdown Crepe 打包成離線可用的單檔。
 *
 * 為什麼需要這支：
 *   Milkdown Crepe 有 117 個相依套件（73MB），用「一大堆互相依賴的 ESM 模組」
 *   分散發佈。這在「連不到 CDN 的內網」無法直接使用（缺任何一個就壞）。
 *   解法是用 esbuild 把整包壓成「一個自足的 .mjs + 一份合併 CSS」，放進 vendor/。
 *
 * 這是本專案唯一的 build step。平常不用碰它 —— 只有「更新 Milkdown 版本」時重跑。
 *
 * 前置：需要先在有網路的機器上安裝相依（見 package-milkdown.json）：
 *   cd tools && npm install --prefix . @milkdown/crepe@7.21.3 esbuild
 *   node build-milkdown.mjs
 *
 * 產出：
 *   vendor/milkdown/milkdown.mjs   打包後的 JS（含 Crepe 及其所有相依）
 *   vendor/milkdown/milkdown.css   合併後的樣式
 */

import * as esbuild from "esbuild";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const outDir = join(root, "vendor", "milkdown");
const nodeModules = join(here, "node_modules");

mkdirSync(outDir, { recursive: true });

// ── 1. 打包 JS ──────────────────────────────────────────────
// 入口：匯出 Crepe 與我們會用到的 Milkdown API（供自訂外掛 / 監聽變更）。
const entry = `
export { Crepe } from '@milkdown/crepe';
export { editorViewCtx, parserCtx, serializerCtx, rootCtx, defaultValueCtx } from '@milkdown/kit/core';
export { listener, listenerCtx } from '@milkdown/kit/plugin/listener';
export { getMarkdown, replaceAll } from '@milkdown/kit/utils';
`;
const entryFile = join(here, "_milkdown-entry.mjs");
writeFileSync(entryFile, entry, "utf8");

console.log("[build] 打包 Milkdown JS…");
await esbuild.build({
  entryPoints: [entryFile],
  bundle: true,
  format: "esm",
  outfile: join(outDir, "milkdown.mjs"),
  minify: true,
  // 讓 esbuild 從 tools/node_modules 解析相依
  nodePaths: [nodeModules],
  loader: { ".css": "empty" },  // CSS 另外合併，JS 裡的 css import 忽略
  logLevel: "info",
});

// ── 2. 合併 CSS ─────────────────────────────────────────────
// Crepe 的樣式分散在 lib/theme/ 底下。合併 common + crepe 主題成一份。
console.log("[build] 合併 Milkdown CSS…");
const themeDir = join(nodeModules, "@milkdown/crepe/lib/theme");
const cssParts = [];

function collectCss(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name.endsWith(".css")) {
      cssParts.push(`/* ${p.replace(nodeModules, "")} */\n` + readFileSync(p, "utf8"));
    }
  }
}
// common（共用）+ crepe（預設亮色主題）+ frame
collectCss(join(themeDir, "common"));
collectCss(join(themeDir, "crepe"));
collectCss(join(themeDir, "frame"));

writeFileSync(join(outDir, "milkdown.css"), cssParts.join("\n\n"), "utf8");

console.log(`[build] 完成。輸出到 ${outDir}`);
console.log("  - milkdown.mjs");
console.log("  - milkdown.css");
