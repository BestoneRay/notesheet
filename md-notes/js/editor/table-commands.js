/**
 * js/editor/table-commands.js
 * ───────────────────────────────────────────────────────────────
 * 責任：對「活的 ProseMirror View」下交易，做 Excel 式表格操作。
 *       增／刪列、增／刪欄、刪表格、清空選取、欄位對齊、移動游標（Enter/Tab）。
 * 依賴：無（只用傳進來的 view 的執行期物件：state / schema / tr / selection）。
 *       ★ 刻意不 import Milkdown 打包檔——它在無 DOM 環境會崩，且我們要 blast radius 最小。
 *
 * 為什麼自己下交易，而不是用 prosemirror-tables 的官方指令：
 *   官方指令沒有從打包檔匯出，要用得重建 vendor（裝 73MB、版本可能漂移、風險是打壞
 *   已驗證的功能）。我們的表格很單純（沒有合併儲存格），自己算座標可控且範圍小。
 *
 * 節點結構（GFM）：table > table_row > (table_cell | table_header) > paragraph > inline
 *   用 spec.tableRole 判斷型別（不寫死節點名稱）：table / row / cell / header_cell。
 *   對齊存在每個 cell 的 alignment 屬性（left/center/right），Milkdown 會序列化成 GFM :---:。
 *
 * 座標備忘（ProseMirror）：
 *   - 節點的 nodeSize = 內容大小 + 2（開/關 token）。
 *   - 父節點若起於位置 P（開 token），其內容起於 P+1；第 i 個子節點的絕對起點 = P+1+offset_i。
 *   - $from.before(d) = 深度 d 節點前的位置；$from.index(d) = $from 落在「深度 d 節點」的第幾個子節點。
 *     表格在 depth td：index(td)=列索引、index(td+1)=欄索引、before(td)=表格起點。
 */

// ── 小工具 ────────────────────────────────────────────────
function tableRoleOf(node) {
  return node && node.type && node.type.spec ? node.type.spec.tableRole : null;
}

// 依 tableRole 找節點型別（不寫死名稱）。找不到回 null，由 cellTypes() 補救。
function roleType(schema, role) {
  for (const name in schema.nodes) {
    const t = schema.nodes[name];
    if (t && t.spec && t.spec.tableRole === role) return t;
  }
  return null;
}

// 取得「表頭 cell 型別」與「內文 cell 型別」，roleType 找不到時從現有表格的 cell 推斷。
function cellTypes(schema, map) {
  let cellType = roleType(schema, "cell");
  let headerType = roleType(schema, "header_cell");
  if (!headerType && map) {
    const first = map.cells[0] && map.cells[0][0];
    if (first) headerType = first.node.type;
  }
  if (!cellType && map) {
    for (let r = 1; r < map.cells.length; r++) {
      const c = map.cells[r] && map.cells[r][0];
      if (c) { cellType = c.node.type; break; }
    }
    if (!cellType) cellType = headerType; // 只有表頭列時
  }
  return { cellType, headerType };
}

/**
 * 走訪表格節點，算出每個 cell 的絕對座標與列/欄索引。純結構計算，可用 mock 測試。
 * @param {Node} table       ProseMirror 表格節點
 * @param {number} tableStart 表格節點前的位置（= $from.before(td)）
 * @returns {{rowCount, colCount, cells:Array<Array<{node,start,end,colIndex}>>, rows:Array<{node,start,end,index}>}}
 */
export function buildCellMap(table, tableStart) {
  const cells = [];
  const rows = [];
  table.forEach((rowNode, rowOffset, rowIndex) => {
    const rowStart = tableStart + 1 + rowOffset; // 列節點前的位置
    const rowCells = [];
    rowNode.forEach((cellNode, cellOffset, colIndex) => {
      const cellStart = rowStart + 1 + cellOffset; // cell 節點前的位置
      const cellEnd = cellStart + cellNode.nodeSize;
      rowCells.push({ node: cellNode, start: cellStart, end: cellEnd, colIndex });
    });
    cells.push(rowCells);
    rows.push({ node: rowNode, start: rowStart, end: rowStart + rowNode.nodeSize, index: rowIndex });
  });
  const colCount = cells.reduce((m, r) => Math.max(m, r.length), 0);
  return { rowCount: cells.length, colCount, cells, rows };
}

// 是否在表格內（用 selection）。
export function isInTable(state) {
  const $from = state.selection.$from;
  for (let d = $from.depth; d > 0; d--) {
    if (tableRoleOf($from.node(d)) === "table") return true;
  }
  return false;
}

/**
 * 取得目前（或指定位置 pos）所在表格的完整脈絡：表格節點、起點、cell map、列/欄索引。
 * pos 給定時用 doc.resolve(pos)，否則用目前選取的 $from。找不到表格回 null。
 */
function getContext(state, pos) {
  let $from = null;
  if (typeof pos === "number") {
    try { $from = state.doc.resolve(pos); } catch (e) { $from = null; }
  }
  if (!$from) $from = state.selection.$from;

  let td = -1;
  for (let d = $from.depth; d >= 0; d--) {
    if (tableRoleOf($from.node(d)) === "table") { td = d; break; }
  }
  if (td < 0) return null;

  const table = $from.node(td);
  const tableStart = $from.before(td);
  const map = buildCellMap(table, tableStart);

  let rowIndex = 0, colIndex = 0;
  try { rowIndex = $from.index(td); } catch (e) { rowIndex = 0; }
  try { colIndex = $from.index(td + 1); } catch (e) { colIndex = 0; }
  rowIndex = Math.max(0, Math.min(rowIndex, map.rowCount - 1));
  colIndex = Math.max(0, Math.min(colIndex, map.colCount - 1));

  return { table, tableStart, map, rowIndex, colIndex };
}

// ── 操作：增／刪欄 ────────────────────────────────────────
export function insertColumn(view, dir, pos) {
  const ctx = getContext(view.state, pos);
  if (!ctx) return false;
  const { map, colIndex } = ctx;
  const at = dir === "left" ? colIndex : colIndex + 1;
  const { cellType, headerType } = cellTypes(view.state.schema, map);

  const inserts = [];
  for (const row of map.cells) {
    const refIdx = Math.max(0, Math.min(at, row.length - 1));
    const ref = row[refIdx] || row[0];
    const rowIsHeader = !!(ref && headerType && ref.node.type === headerType);
    const type = rowIsHeader ? headerType : cellType;
    if (!type) return false;
    const alignment = ref && ref.node.attrs ? ref.node.attrs.alignment : undefined;
    const newCell = type.createAndFill(alignment ? { alignment } : null);
    if (!newCell) return false;
    const insPos = at < row.length ? row[at].start : row[row.length - 1].end;
    inserts.push({ pos: insPos, node: newCell });
  }
  inserts.sort((a, b) => b.pos - a.pos); // 由後往前插，前面座標不受影響
  let tr = view.state.tr;
  for (const ins of inserts) tr = tr.insert(ins.pos, ins.node);
  view.dispatch(tr);
  return true;
}

export function deleteColumn(view, pos) {
  const ctx = getContext(view.state, pos);
  if (!ctx) return false;
  const { map, colIndex } = ctx;
  if (map.colCount <= 1) return false; // 至少保留一欄
  const ranges = [];
  for (const row of map.cells) {
    const cell = row[colIndex];
    if (cell) ranges.push([cell.start, cell.end]);
  }
  if (!ranges.length) return false;
  ranges.sort((a, b) => b[0] - a[0]);
  let tr = view.state.tr;
  for (const [s, e] of ranges) tr = tr.delete(s, e);
  view.dispatch(tr);
  return true;
}

// ── 操作：增／刪列 ────────────────────────────────────────
/**
 * 挑出「內文列」的節點型別。
 *
 *   ★ 為什麼不能直接用 roleType(schema, "row")（BUG-012 的根因）：
 *     Milkdown GFM 的 table_header_row 是這樣定義的 ——
 *         $nodeSchema("table_header_row", () => ({ ...originalSchema.table_row, … }))
 *     它「展開了 prosemirror-tables 的 table_row spec」，所以**身上也帶著
 *     tableRole: "row"**。而 roleType() 是回傳「第一個符合的」，很可能挑到表頭列。
 *     於是插入列時建出來的是「第二個表頭列」，違反表格的內容規則
 *         table  =  table_header_row table_row+
 *     ProseMirror 為了讓它合法，就把表格拆成兩個 —— 使用者看到的「表格被分開」。
 *
 *   判斷方式：名稱明確者優先；否則排除「內容只允許表頭儲存格」的那一個。
 */
export function pickBodyRowType(schema) {
  if (!schema || !schema.nodes) return null;
  const candidates = [];
  for (const name in schema.nodes) {
    const t = schema.nodes[name];
    if (t && t.spec && t.spec.tableRole === "row") candidates.push(t);
  }
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];

  const named = candidates.find((t) => t.name === "table_row");
  if (named) return named;

  // 內容只允許 table_header → 那是表頭列，排除掉
  const body = candidates.filter((t) => {
    const content = String((t.spec && t.spec.content) || "");
    return !(/table_header/.test(content) && !/table_cell/.test(content));
  });
  return body[0] || candidates[0];
}

function buildRow(schema, map, refRowIndex) {
  const rowType = pickBodyRowType(schema);
  const { cellType } = cellTypes(schema, map);
  if (!rowType || !cellType) return null;
  const cols = map.colCount;
  const refRow = map.cells[Math.max(0, Math.min(refRowIndex, map.cells.length - 1))] || [];
  const newCells = [];
  for (let c = 0; c < cols; c++) {
    const refCell = refRow[c];
    const alignment = refCell && refCell.node.attrs ? refCell.node.attrs.alignment : undefined;
    const cell = cellType.createAndFill(alignment ? { alignment } : null);
    if (!cell) return null;
    newCells.push(cell);
  }
  return rowType.create(null, newCells); // 一律建「內文列」，避免 GFM 出現兩個表頭列
}

export function insertRow(view, dir, pos) {
  const ctx = getContext(view.state, pos);
  if (!ctx) return false;
  const { map, rowIndex } = ctx;
  const newRow = buildRow(view.state.schema, map, rowIndex);
  if (!newRow) return false;
  const rInfo = map.rows[rowIndex];
  let insPos;
  if (dir === "below") insPos = rInfo.end;
  else insPos = rowIndex === 0 ? map.rows[0].end : rInfo.start; // 不能把內文列插到表頭之上
  view.dispatch(view.state.tr.insert(insPos, newRow));
  return true;
}

export function deleteRow(view, pos) {
  const ctx = getContext(view.state, pos);
  if (!ctx) return false;
  const { map, rowIndex, tableStart } = ctx;
  if (map.rowCount <= 1) return false; // 至少保留一列
  const rInfo = map.rows[rowIndex];
  let tr = view.state.tr.delete(rInfo.start, rInfo.end);

  // 表頭安全：刪掉第一列（表頭）且還有其他列時，把新的第一列升格為表頭，維持 GFM 合法。
  if (rowIndex === 0) {
    const { headerType } = cellTypes(view.state.schema, map);
    const table2 = tr.doc.nodeAt(tableStart);
    if (table2 && headerType) {
      const map2 = buildCellMap(table2, tableStart);
      const firstRow = map2.cells[0] || [];
      // 型別轉換不改內容大小 → 座標不位移，由前往後套即可。
      for (const cell of firstRow) {
        if (cell.node.type !== headerType) {
          tr = tr.setNodeMarkup(cell.start, headerType, cell.node.attrs);
        }
      }
    }
  }
  view.dispatch(tr);
  return true;
}

// ── 操作：刪整表 ──────────────────────────────────────────
export function deleteTable(view, pos) {
  const ctx = getContext(view.state, pos);
  if (!ctx) return false;
  const start = ctx.tableStart;
  const end = start + ctx.table.nodeSize;
  view.dispatch(view.state.tr.delete(start, end));
  return true;
}

// ── 操作：欄位對齊 ────────────────────────────────────────
export function setColumnAlignment(view, align, pos) {
  const ctx = getContext(view.state, pos);
  if (!ctx) return false;
  const { map, colIndex } = ctx;
  let tr = view.state.tr;
  for (const row of map.cells) {
    const cell = row[colIndex];
    if (cell) tr = tr.setNodeMarkup(cell.start, null, { ...cell.node.attrs, alignment: align });
  }
  view.dispatch(tr);
  return true;
}

// ── 操作：清空選取儲存格內容 ──────────────────────────────
export function clearCells(view) {
  const state = view.state;
  const sel = state.selection;
  const ranges = [];
  if (sel && sel.$anchorCell && typeof sel.forEachCell === "function") {
    // CellSelection：清空每個選取 cell 內段落的文字
    sel.forEachCell((cellNode, cellPos) => {
      const from = cellPos + 2;
      const to = cellPos + cellNode.nodeSize - 2;
      if (to > from) ranges.push([from, to]);
    });
  } else {
    const ctx = getContext(state);
    if (!ctx) return false;
    const cell = ctx.map.cells[ctx.rowIndex] && ctx.map.cells[ctx.rowIndex][ctx.colIndex];
    if (cell) {
      const from = cell.start + 2;
      const to = cell.end - 2;
      if (to > from) ranges.push([from, to]);
    }
  }
  if (!ranges.length) return false;
  ranges.sort((a, b) => b[0] - a[0]);
  let tr = state.tr;
  for (const [f, t] of ranges) tr = tr.delete(f, t);
  view.dispatch(tr);
  return true;
}

// ── 操作：移動游標（Enter=下移／Tab=右移，到底自動加列）──
// dir: 'down' | 'up' | 'right' | 'left'。呼叫端須確保目前是「表格內的文字游標」。
export function moveCell(view, dir) {
  const state = view.state;
  const ctx = getContext(state);
  if (!ctx) return false;
  const { map, rowIndex, colIndex, tableStart } = ctx;
  const cellAt = (r, c) => (map.cells[r] && map.cells[r][c]) ? map.cells[r][c] : null;
  const rowLen = (r) => (map.cells[r] ? map.cells[r].length : 0);

  let target = null;   // 原 doc 座標下的目標 cell
  let addRow = false;

  if (dir === "down") {
    if (rowIndex < map.rowCount - 1) target = cellAt(rowIndex + 1, colIndex) || cellAt(rowIndex + 1, 0);
    else addRow = true;
  } else if (dir === "up") {
    if (rowIndex > 0) target = cellAt(rowIndex - 1, colIndex) || cellAt(rowIndex - 1, 0);
    else return false;
  } else if (dir === "right") {
    if (colIndex < rowLen(rowIndex) - 1) target = cellAt(rowIndex, colIndex + 1);
    else if (rowIndex < map.rowCount - 1) target = cellAt(rowIndex + 1, 0);
    else addRow = true;
  } else if (dir === "left") {
    if (colIndex > 0) target = cellAt(rowIndex, colIndex - 1);
    else if (rowIndex > 0) { const prev = map.cells[rowIndex - 1]; target = prev ? prev[prev.length - 1] : null; }
    else return false;
  }

  const TextSel = state.selection.constructor; // 呼叫端保證是 TextSelection
  let tr = state.tr;

  if (addRow) {
    const newRow = buildRow(state.schema, map, rowIndex);
    if (!newRow) return false;
    const insPos = map.rows[map.rowCount - 1].end;
    tr = tr.insert(insPos, newRow);
    // 插入後重新算座標，找新列的目標 cell（比硬算 cell 大小穩）
    const table2 = tr.doc.nodeAt(tableStart);
    if (!table2) return false;
    const map2 = buildCellMap(table2, tableStart);
    const lastRow = map2.cells[map2.cells.length - 1] || [];
    const wantCol = dir === "right" ? 0 : Math.max(0, Math.min(colIndex, lastRow.length - 1));
    const t2 = lastRow[wantCol] || lastRow[0];
    if (!t2) return false;
    tr = tr.setSelection(TextSel.create(tr.doc, t2.start + 2));
    view.dispatch(tr);
    return true;
  }

  if (!target) return false;
  tr = tr.setSelection(TextSel.create(tr.doc, target.start + 2)); // +2 = 進到 cell 內段落
  view.dispatch(tr);
  return true;
}

// ── 貼上：把格線填進既有表格（BUG-011）────────────────────

/**
 * 規劃「把一份格線填進既有表格」需要擴充多少列／欄。純計算，可測試。
 *
 *   ★ 為什麼是擴充而不是裁掉：
 *     裁掉＝把使用者貼上的資料默默丟掉，違反本專案「絕不遺失資料」的原則。
 *     不夠就補列補欄，一格都不能少。
 */
export function planGridFill({ rowCount = 0, colCount = 0, startRow = 0, startCol = 0, gridRows = 0, gridCols = 0 } = {}) {
  const endRow = startRow + gridRows;
  const endCol = startCol + gridCols;
  return {
    needRows: Math.max(0, endRow - rowCount),
    needCols: Math.max(0, endCol - colCount),
    endRow,
    endCol,
  };
}

// 依既有列的結構造一個同欄數的空列（保留 cell 型別與屬性）。
function emptyRowLike(rowNode) {
  const cells = [];
  rowNode.forEach((cell) => {
    const empty = cell.type.createAndFill(cell.attrs);
    if (empty) cells.push(empty);
  });
  return cells.length ? rowNode.type.create(rowNode.attrs, cells) : null;
}

/**
 * 把一份格線從游標所在的儲存格開始「填進」既有表格。
 * 列／欄不夠會自動補，絕不裁掉資料。游標不在表格內回 false（呼叫端改插入新表格）。
 *
 *   ★ 位置運算原則：所有插入都「由後往前」做，這樣先算好的位置不會被後續修改弄失效。
 *     表格節點本身的起點 tableStart 不會移動（所有插入都發生在它之後）。
 *
 * @returns {boolean} true = 已處理
 */
export function fillCells(view, grid) {
  if (!view || !Array.isArray(grid) || !grid.length) return false;
  const { state, dispatch } = view;
  const ctx = getContext(state);
  if (!ctx) return false;                       // 不在表格內

  const g = padGrid(grid);
  if (!g.length || !g[0].length) return false;

  const paraType = state.schema.nodes.paragraph;
  if (!paraType) return false;

  const plan = planGridFill({
    rowCount: ctx.map.rowCount, colCount: ctx.map.colCount,
    startRow: ctx.rowIndex, startCol: ctx.colIndex,
    gridRows: g.length, gridCols: g[0].length,
  });

  const tableStart = ctx.tableStart;
  let tr = state.tr;

  // 1) 補欄：每列尾端加 cell。由最後一列往前做。
  if (plan.needCols > 0) {
    for (let r = ctx.map.rowCount - 1; r >= 0; r--) {
      const row = ctx.map.rows[r];
      const rowCells = ctx.map.cells[r];
      const template = rowCells[rowCells.length - 1];
      if (!row || !template) continue;
      const added = [];
      for (let i = 0; i < plan.needCols; i++) {
        const cell = template.node.type.createAndFill(template.node.attrs);
        if (cell) added.push(cell);
      }
      if (added.length) tr = tr.insert(row.end - 1, added);   // 插在列結尾標記之前
    }
  }

  // 2) 補列：接在表格內容尾端（用補欄後的結構重算）。
  if (plan.needRows > 0) {
    const t1 = tr.doc.nodeAt(tableStart);
    if (t1) {
      const m1 = buildCellMap(t1, tableStart);
      const template = m1.rows[m1.rowCount - 1];
      if (template) {
        const added = [];
        for (let i = 0; i < plan.needRows; i++) {
          const row = emptyRowLike(template.node);
          if (row) added.push(row);
        }
        if (added.length) tr = tr.insert(tableStart + 1 + t1.content.size, added);
      }
    }
  }

  // 3) 填格：用最終結構重算位置，由後往前寫入。
  const t2 = tr.doc.nodeAt(tableStart);
  if (!t2) return false;
  const m2 = buildCellMap(t2, tableStart);

  const writes = [];
  for (let r = 0; r < g.length; r++) {
    const rowCells = m2.cells[ctx.rowIndex + r];
    if (!rowCells) continue;
    for (let c = 0; c < g[r].length; c++) {
      const cell = rowCells[ctx.colIndex + c];
      if (!cell) continue;
      writes.push({ cell, text: String(g[r][c] ?? "") });
    }
  }
  if (!writes.length) return false;

  writes.sort((a, b) => b.cell.start - a.cell.start);
  for (const w of writes) {
    const para = w.text ? paraType.create(null, state.schema.text(w.text)) : paraType.create();
    tr = tr.replaceWith(w.cell.start + 1, w.cell.end - 1, para);
  }

  dispatch(tr.scrollIntoView());
  return true;
}

// ── 貼上用純函數（可在 Node 測試，無 DOM 依賴）────────────
export function parseTSV(text) {
  const raw = String(text).replace(/\r\n?/g, "\n");
  const lines = raw.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.map((line) => line.split("\t"));
}

// 是否像「表格」的 TSV：至少一列含 tab（≥2 欄）。
export function looksLikeTSVGrid(text) {
  const rows = parseTSV(text);
  return rows.length >= 1 && rows.some((r) => r.length >= 2);
}

// 把二維陣列補成矩形（短列補空字串）。
export function padGrid(grid) {
  const cols = grid.reduce((m, r) => Math.max(m, r.length), 0);
  return grid.map((r) => {
    const c = r.slice();
    while (c.length < cols) c.push("");
    return c;
  });
}

function escapeCell(s) {
  return String(s).replace(/\r\n?|\n/g, " ").replace(/\|/g, "\\|").trim();
}

// 二維陣列 → 乾淨 GFM Markdown 表格（第一列為表頭）。
export function gridToMarkdown(grid) {
  const g = padGrid(grid);
  if (!g.length) return "";
  const cols = g[0].length;
  const line = (cells) => "| " + cells.join(" | ") + " |";
  const header = g[0].map(escapeCell);
  const sep = new Array(cols).fill("---");
  const body = g.slice(1).map((r) => r.map(escapeCell));
  return [line(header), line(sep), ...body.map(line)].join("\n");
}
