/**
 * js/editor/katex-clip.js
 * ───────────────────────────────────────────────────────────────
 * 責任：把「從 KaTeX 渲染畫面複製過來」的純文字修回正常的 $…$ / $$…$$。
 * 不做：不碰 DOM、不插入內容（純字串處理，故可完整自動測試）。
 *
 * ═══ 根因（BUG-016，容器實測確認）═══
 *
 *   KaTeX 的輸出裡有三層都帶文字：
 *
 *     <span class="katex">
 *       <span class="katex-mathml">            ← MathML，文字是「渲染後的符號」
 *          <annotation encoding="application/x-tex">E = mc^2</annotation>  ← ★原始 LaTeX
 *       </span>
 *       <span class="katex-html" aria-hidden="true">…</span>   ← 字形，文字也是「渲染後的符號」
 *     </span>
 *
 *   瀏覽器產生 text/plain 時會把三層串在一起。用 vendor 的 KaTeX 實測：
 *
 *       katex.renderToString("E = mc^2") 的 textContent
 *         = "E=mc2"  +  "E = mc^2"  +  "E=mc2"
 *            ↑渲染      ↑原始LaTeX     ↑渲染（同一份）
 *
 *   這就是使用者說的「公式複製貼上會重複出現三次」。
 *
 * ═══ 修法（用 KaTeX 官方就有的東西，不自己造輪子）═══
 *
 *   原始 LaTeX 就藏在 <annotation encoding="application/x-tex"> 裡 ——
 *   這是 KaTeX 官方保證會輸出的（官方的 copy-tex 外掛也是讀這個），
 *   所以可以 100% 無損還原，不需要把渲染後的符號反推回 LaTeX。
 *
 *   演算法（刻意做成可驗證的）：
 *     1. 從 text/html 抓出所有 annotation 的 LaTeX（依出現順序）
 *     2. 在純文字裡找到那段 LaTeX
 *     3. 它前後應該各有「一份一模一樣的渲染文字」——
 *        找出這段前後重複的字串，就精準框出了整塊三份結構
 *     4. 整塊換成 $LaTeX$（區塊公式用 $$…$$）
 *
 *   ★ 找不到前後重複的那段就「不動」——寧可維持原樣，不亂猜著改，
 *     這和貼上管線其他部分同一個安全原則。
 */

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };

function decodeEntities(s) {
  return String(s || "")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => (name in ENTITIES ? ENTITIES[name] : m));
}

/**
 * text/html 裡有沒有 KaTeX 的原始 LaTeX 可以救。
 * 只認 annotation —— 沒有它就沒有無損還原的依據，不該接手。
 */
export function hasKatexHTML(html) {
  return /<annotation[^>]*encoding=["']application\/x-tex["']/i.test(String(html || ""));
}

/**
 * 依出現順序抽出每一段 LaTeX，並判斷是不是區塊公式。
 * @returns {{tex:string, display:boolean}[]}
 */
export function extractTexList(html) {
  const s = String(html || "");
  const re = /<annotation[^>]*encoding=["']application\/x-tex["'][^>]*>([\s\S]*?)<\/annotation>/gi;
  const out = [];
  let m;
  let last = 0;
  while ((m = re.exec(s))) {
    // 區塊公式的 KaTeX 會多包一層 .katex-display，位置在這段 annotation 之前。
    const segment = s.slice(last, m.index);
    const tex = decodeEntities(m[1]).trim();
    if (tex) out.push({ tex, display: /katex-display/.test(segment) });
    last = re.lastIndex;
  }
  return out;
}

/**
 * 找出 tex 前後那段「重複兩次的渲染文字」的長度。找不到回 0。
 *
 *   before 的尾巴與 after 的開頭若完全相同，那段就是被複製了兩次的渲染結果。
 *   由長往短找第一個成立的（最長匹配），但長度有上限，避免把不相干的
 *   前後文誤認成渲染文字而砍掉使用者的內容。
 */
export function renditionLength(before, after, texLength) {
  const cap = Math.min(before.length, after.length, texLength * 3 + 16);
  for (let k = cap; k > 0; k--) {
    const tail = before.slice(before.length - k);
    if (tail !== after.slice(0, k)) continue;
    // ★ 純空白不算「渲染文字」。前後剛好各有一個空格是很常見的巧合
    //   （例：使用者自己打的「公式是 E = mc^2 沒錯」），
    //   若採信就會把兩側的空格吃掉並誤包成公式 —— 這個誤判由回歸測試抓到。
    if (/\S/.test(tail)) return k;
  }
  return 0;
}

/**
 * 把純文字裡的「三份重複公式」換回 $…$ / $$…$$。
 * @param {string} plain    剪貼簿的 text/plain
 * @param {{tex:string, display:boolean}[]} texList  由 extractTexList 取得
 * @returns {string} 修好的文字；沒有任何一段對得上就原樣返回
 */
export function repairKatexPlain(plain, texList) {
  let out = String(plain ?? "");
  if (!Array.isArray(texList) || !texList.length) return out;

  for (const item of texList) {
    const tex = item && item.tex;
    if (!tex) continue;

    const i = out.indexOf(tex);
    if (i === -1) continue;                     // 這段沒出現在純文字裡 → 跳過

    const n = renditionLength(out.slice(0, i), out.slice(i + tex.length), tex.length);
    if (n === 0) continue;                      // 前後沒有重複 → 不是三份結構，不動

    const wrapped = item.display ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
    out = out.slice(0, i - n) + wrapped + out.slice(i + tex.length + n);
  }
  return out;
}

export default { hasKatexHTML, extractTexList, renditionLength, repairKatexPlain };
