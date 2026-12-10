/******************************** table-fit.ts ********************************
 *
 * Purpose: Keep over-dense tables readable. A table with several prose columns
 *   squeezed into the text column wraps word-by-word into an unreadable mess;
 *   shrunk too far, it becomes microscopic. Between the two, a table is zoomed
 *   out (CSS `zoom`, which reflows) only as much as it needs to give each
 *   column a comfortable width, and never below a readability floor.
 * How: Measure each table at the final text width, twice: cells free to size
 *   to content (max-content) and as narrow as their longest word allows
 *   (min-content). The comfortable width gives every column its natural width
 *   up to `comfortEm` em, and never less than its longest word: prose columns
 *   are expected to wrap, short columns keep their natural width. If the
 *   comfortable width fits the column, the table is left alone (it wraps);
 *   otherwise it is rendered at `textWidth / scale` and zoomed by `scale`,
 *   clamped to `minScale`. Uniform scaling preserves the column proportions.
 *
 *   The old criterion compared the max-content width — a prose cell on a
 *   single line — with the text width, so nearly every table holding prose
 *   fell to the floor (0.6, i.e. ~5.7 pt for a 10 pt body) even when wrapping
 *   would have fit it at full size.
 *
 *   Before shrinking, a table may borrow the page margins (`bleedPx` per
 *   side, see tableBleedPerSideMm): it widens just enough for its comfortable
 *   width, centred on the text column, and is zoomed only if that is still
 *   not enough. Only a table that would otherwise be shrunk borrows: a table
 *   that fits by wrapping stays in the column.
 *
 *   Numeric cells (digits, units, percentages) never wrap, nor does a cell
 *   that is one short piece of inline code, and cells are not hyphenated: a
 *   number or an expression cut in two, or "lis-seurs" in a header, reads
 *   worse than a slightly taller table. See paginationCss (.mp-num, .mp-code,
 *   td/th hyphens).
 *
 *   Headers are expected to wrap, like prose. A column's natural width is
 *   its BODY's, with room for its header on about two lines (columnBounds),
 *   and a table that does not fit at its natural width is laid out at
 *   planned column widths (fixed layout, planColumnWidths): the browser's
 *   own layout gives a long header phrase over short values as much room as
 *   the prose beside it, and the prose wraps instead. A header phrase breaks
 *   between its words; a header WORD wider than everything below it
 *   ("calculabilité" over `kComp`) would hold its column at its own width,
 *   so it is hyphenated (.mp-hyph, words of ten letters or more, in two
 *   pieces).
 *
 ****************************************************************************/

/** Readability floor — a table is never zoomed smaller than this. */
export const DEFAULT_MIN_TABLE_SCALE = 0.8;

/** Comfortable width of a prose column, in em of the table's own font. */
export const DEFAULT_TABLE_COMFORT_EM = 12;

/** Margin always left beside a table that borrows the margins, in mm. */
export const TABLE_BLEED_MIN_MARGIN_MM = 15;

/**
 * How far (mm, per side) a wide table may extend into the margins. Per side:
 * the larger of the gap between the text and the running band (the "live
 * area" the header already spans) and half the margin, always leaving
 * `minMarginMm`. Symmetric — the smaller of the two sides — because in duplex
 * the page a table lands on, hence which margin is inner, is unknown when it
 * is fitted. Pure.
 */
export function tableBleedPerSideMm(
  text: { inner: number; outer: number },
  running: { inner: number; outer: number },
  minMarginMm = TABLE_BLEED_MIN_MARGIN_MM,
): number {
  const side = (margin: number, band: number): number =>
    Math.min(Math.max(margin - band, margin / 2), margin - minMarginMm);
  return Math.max(0, Math.min(side(text.inner, running.inner), side(text.outer, running.outer)));
}

export interface TableFitResult {
  element: HTMLTableElement;
  /** Applied zoom factor (1 = untouched). */
  scale: number;
  /** Width borrowed from the margins, per side, in px (0 = none). */
  bleed: number;
  /** The table's natural (max-content) width in px, at the text width. */
  natural: number;
  /** The table's comfortable width in px (see comfortableTableWidth). */
  comfortable: number;
}

export interface TableFitOptions {
  minScale?: number;
  comfortEm?: number;
  /** Width a table may borrow from each margin before shrinking, in px. */
  bleedPx?: number;
  onWarning?: (result: TableFitResult) => void;
}

/**
 * Zoom factor for a table of comfortable width `comfortable` to fit
 * `textWidthPx`, clamped to `[minScale, 1]`. 1 means it fits (no zoom); the
 * floor caps how small a very dense table is allowed to get. Pure — the
 * unit-testable core.
 */
export function tableFitScale(
  comfortable: number,
  textWidthPx: number,
  minScale = DEFAULT_MIN_TABLE_SCALE,
): number {
  if (!(comfortable > 0) || !(textWidthPx > 0)) return 1;
  if (comfortable <= textWidthPx) return 1;
  return Math.max(minScale, Math.min(1, textWidthPx / comfortable));
}

/**
 * Comfortable width of a table: each column gets its max-content width up to
 * `capPx`, and never less than its min-content width (its longest word);
 * `chromePx` (borders, spacing) is added once. Pure.
 */
export function comfortableTableWidth(
  maxCols: readonly number[],
  minCols: readonly number[],
  capPx: number,
  chromePx = 0,
): number {
  let sum = 0;
  maxCols.forEach((mx, j) => {
    sum += Math.max(minCols[j] ?? 0, Math.min(mx, capPx));
  });
  return sum + Math.max(0, chromePx);
}

/** A cell holding only a number, a percentage, a ratio or a short range. */
const NUMERIC_CELL = /^(?=.*\d)[\d\s.,%()×:/≈~<>±+\-−–]+$/;

/** A cell kept on one line: a number, or a short quantity ("0,6 s", "3 sur 7"). */
export function isNumericCell(text: string): boolean {
  const t = text.trim();
  return NUMERIC_CELL.test(t) || (t.length <= 12 && /\d/.test(t));
}

/**
 * Longest inline code kept on one line in a cell, in characters: about the
 * comfortable width of a column (12 em of text is some 24 monospace
 * characters). Longer code — a command line, a path — may wrap, or a single
 * cell would force the whole table to shrink.
 */
export const MAX_NOWRAP_CODE_CHARS = 24;

/**
 * A cell holding nothing but one short piece of inline code: an identifier, an
 * expression, a flag. Cut in two — "(1 + 2) * (3 +" / "4)" — it reads as two
 * things; the prose columns beside it are the ones meant to wrap.
 */
export function isCodeCell(cell: Element): boolean {
  if (cell.children.length !== 1) return false;
  const code = cell.children[0]!;
  if (code.tagName.toLowerCase() !== 'code') return false;
  const text = (code.textContent ?? '').trim();
  // The code is the whole cell: no text around it.
  if ((cell.textContent ?? '').trim() !== text) return false;
  return text !== '' && [...text].length <= MAX_NOWRAP_CODE_CHARS;
}

/**
 * Lines a header phrase is given at its column's natural width. Greedy line
 * breaking leaves part of each line empty, so two here make two or three
 * lines on the page.
 */
export const HEADER_COMFORT_LINES = 2;

/** Narrowest and natural width of each column, headers wrapping. */
export interface ColumnBounds {
  /** Never narrower: the longest word, and 60 % of a hyphenated header word. */
  floor: number[];
  /**
   * Natural width: the body's on one line, with room for the header on about
   * `HEADER_COMFORT_LINES` lines.
   */
  natural: number[];
}

/**
 * Bounds of each column with its header expected to wrap. `minCols`: the
 * longest word of each column; `bodyCols`: the body's natural width (header
 * excluded); `maxCols`: the natural width, header included; `wordCols`: the
 * longest word before any header hyphenation; `padPx`: a cell's horizontal
 * padding. A hyphenated header word keeps 60 % of its width: two pieces, not
 * three. Pure.
 */
export function columnBounds(
  minCols: readonly number[],
  bodyCols: readonly number[],
  maxCols: readonly number[],
  padPx = 0,
  wordCols: readonly number[] = minCols,
): ColumnBounds {
  const text = (w: number): number => Math.max(0, w - padPx);
  const floor = minCols.map((m, j) => Math.max(m, padPx + 0.6 * text(wordCols[j] ?? 0)));
  const natural = floor.map((f, j) => {
    const head = padPx + text(maxCols[j] ?? 0) / HEADER_COMFORT_LINES;
    return Math.max(f, Math.min(bodyCols[j] ?? 0, maxCols[j] ?? 0), Math.min(head, maxCols[j] ?? 0));
  });
  return { floor, natural };
}

/**
 * Column widths for a table laid out over `total` px (chrome excluded), the
 * way the browser spreads an automatic table, but over the bounds of
 * columnBounds: from `floor` toward `natural` in proportion to the gap
 * between them; past `natural`, toward `maxCols` (the headers on fewer
 * lines) in proportion to what each lacks; below `floor`, down to `minCols`.
 * Pure.
 *
 * The browser itself spreads the width in proportion to every cell's natural
 * width, header included: a column of short numbers under a long header
 * phrase took as much room as the prose beside it, and the prose wrapped
 * ("ocpp -" / "double") while the header stayed on one line.
 */
export function planColumnWidths(
  minCols: readonly number[],
  bounds: ColumnBounds,
  maxCols: readonly number[],
  total: number,
): number[] {
  const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
  const lerp = (from: readonly number[], to: readonly number[], room: number): number[] => {
    const gap = from.map((f, j) => (to[j] ?? f) - f);
    const span = sum(gap);
    const t = span > 0 ? Math.max(0, Math.min(1, room / span)) : 0;
    return from.map((f, j) => f + gap[j]! * t);
  };
  const { floor, natural } = bounds;
  if (sum(floor) > total) return lerp([...minCols], floor, total - sum(minCols));
  if (sum(natural) >= total) return lerp(floor, natural, total - sum(floor));
  const top = natural.map((n, j) => Math.max(n, maxCols[j] ?? n));
  return lerp(natural, top, total - sum(natural));
}

/**
 * Lay the table out at the planned column widths: fixed layout, widths on the
 * first row's cells (border-box). False, nothing applied, when the first row
 * does not hold one cell per column.
 */
function applyColumnWidths(
  table: HTMLTableElement,
  widths: readonly number[],
  chrome: number,
): boolean {
  const first = table.rows[0];
  if (!first || first.cells.length !== widths.length) return false;
  if ([...first.cells].some((c) => c.colSpan > 1)) return false;
  [...first.cells].forEach((cell, j) => {
    cell.style.boxSizing = 'border-box';
    cell.style.width = `${widths[j]!}px`;
  });
  table.style.tableLayout = 'fixed';
  table.style.width = `${widths.reduce((a, b) => a + b, 0) + chrome}px`;
  table.style.maxWidth = 'none';
  return true;
}

/** Clear any fit this pass applied before (keeps the pass idempotent). */
function resetTable(table: HTMLTableElement): void {
  table.style.removeProperty('width');
  table.style.removeProperty('max-width');
  table.style.removeProperty('zoom');
  table.style.removeProperty('margin-left');
  table.style.removeProperty('margin-right');
  table.style.removeProperty('table-layout');
  for (const cell of table.rows[0]?.cells ?? []) {
    cell.style.removeProperty('width');
    cell.style.removeProperty('box-sizing');
  }
  delete table.dataset.mpTableScale;
}

/** The header cells of a table: its <th> (a Markdown table's head row). */
function headerCells(table: HTMLTableElement): HTMLTableCellElement[] {
  return [...table.querySelectorAll<HTMLTableCellElement>('th')].filter(
    (th) => th.closest('table') === table,
  );
}

/**
 * Column widths of the table's BODY at max-content: the header text is set to
 * a zero font size for the measure, so a column is as wide as its cells need
 * (plus their padding), whatever its header says.
 */
function measureBody(table: HTMLTableElement): number[] {
  const heads = headerCells(table);
  const saved = heads.map((th) => th.style.fontSize);
  for (const th of heads) th.style.fontSize = '0';
  try {
    return measure(table, 'max-content').cols;
  } finally {
    heads.forEach((th, i) => {
      th.style.fontSize = saved[i]!;
    });
  }
}

/**
 * Columns whose header holds a word wider than the column's body by more than
 * `slackPx`: `minCols` (min-content, the longest word of each column) against
 * `bodyCols` (the body's max-content). Only the header can make a column's
 * longest word exceed everything in its body. Pure.
 */
export function headerBoundColumns(
  minCols: readonly number[],
  bodyCols: readonly number[],
  slackPx: number,
): number[] {
  const out: number[] = [];
  minCols.forEach((mn, j) => {
    if (mn > (bodyCols[j] ?? 0) + slackPx) out.push(j);
  });
  return out;
}

/** The row with the most cells: its cells' widths are the column widths. */
function widestRow(table: HTMLTableElement): HTMLTableRowElement | undefined {
  let best: HTMLTableRowElement | undefined;
  for (const row of table.rows) {
    if (!best || row.cells.length > best.cells.length) best = row;
  }
  return best;
}

/** Table and column widths with the table laid out at `mode`. */
function measure(
  table: HTMLTableElement,
  mode: 'max-content' | 'min-content',
): { width: number; cols: number[] } {
  table.style.width = mode;
  table.style.maxWidth = 'none';
  const row = widestRow(table);
  return {
    width: table.getBoundingClientRect().width,
    cols: row ? [...row.cells].map((c) => c.getBoundingClientRect().width) : [],
  };
}

/**
 * Fit over-wide tables to `textWidthPx`: borrow up to `bleedPx` of each
 * margin, then zoom out, down to a floor.
 * `root` must be mounted and styled at the final text width when called.
 */
export function fitWideTables(
  root: HTMLElement,
  textWidthPx: number,
  options: TableFitOptions = {},
): TableFitResult[] {
  const minScale = options.minScale ?? DEFAULT_MIN_TABLE_SCALE;
  const comfortEm = options.comfortEm ?? DEFAULT_TABLE_COMFORT_EM;
  const bleedPx = Math.max(0, options.bleedPx ?? 0);
  const results: TableFitResult[] = [];
  if (!(textWidthPx > 0)) return results;

  for (const table of root.querySelectorAll<HTMLTableElement>('table')) {
    // A table living inside an already-scaled atomic block (or a nested table
    // we just fitted) is handled by that outer scale — don't compound it.
    if (
      table.parentElement?.closest('.mp-atomic-fitted, [data-mp-table-scale]')
    ) {
      continue;
    }
    resetTable(table);
    for (const cell of table.querySelectorAll('td')) {
      cell.classList.toggle('mp-num', isNumericCell(cell.textContent ?? ''));
      cell.classList.toggle('mp-code', isCodeCell(cell));
    }
    for (const th of headerCells(table)) th.classList.remove('mp-hyph');

    const max = measure(table, 'max-content');
    // A ~1px slack avoids re-fitting a table that already fits exactly.
    if (!(max.width > textWidthPx + 1)) {
      resetTable(table);
      continue;
    }
    let min = measure(table, 'min-content');
    const words = min.cols;
    const sample = table.querySelector('td, th') ?? table;
    const view = table.ownerDocument.defaultView;
    const sampleStyle = view?.getComputedStyle(sample);
    const em = Number.parseFloat(sampleStyle?.fontSize ?? '') || 16;
    const pad =
      (Number.parseFloat(sampleStyle?.paddingLeft ?? '') || 0) +
      (Number.parseFloat(sampleStyle?.paddingRight ?? '') || 0);
    const chrome = max.width - max.cols.reduce((s, w) => s + w, 0);
    // Headers wrap: a column's natural width is its body's. A header word
    // wider than everything below it is hyphenated, and the longest words
    // are measured again (`words` keeps them as they were).
    const body = headerCells(table).length > 0 ? measureBody(table) : max.cols;
    const bound = headerBoundColumns(min.cols, body, em);
    if (bound.length > 0) {
      const headRow = [...table.rows].find((r) => r.cells[0]?.tagName === 'TH');
      for (const j of bound) headRow?.cells[j]?.classList.add('mp-hyph');
      min = measure(table, 'min-content');
    }
    const bounds = columnBounds(min.cols, body, max.cols, pad, words);
    const cap = comfortEm * em;
    const comfortable = comfortableTableWidth(bounds.natural, bounds.floor, cap, chrome);
    const plan = (total: number): number[] =>
      planColumnWidths(min.cols, bounds, max.cols, total - chrome);

    if (!(comfortable > textWidthPx + 1)) {
      // Fits once its prose columns and its headers wrap: full size, in the
      // column, at the planned widths.
      resetTable(table);
      applyColumnWidths(table, plan(textWidthPx), chrome);
      continue;
    }
    // Borrow the margins first, just as much as the comfortable width needs.
    const extra = Math.min(2 * bleedPx, comfortable - textWidthPx);
    const available = textWidthPx + extra;
    const scale = tableFitScale(comfortable, available, minScale);
    // Lay out at the width the zoom brings back to `available`, centred on
    // the text column. `zoom` scales the table's own margins too, hence the
    // division by `scale`.
    if (!applyColumnWidths(table, plan(available / scale), chrome)) {
      table.style.width = `${available / scale}px`;
      table.style.maxWidth = 'none';
    }
    if (scale < 0.999) table.style.zoom = String(scale);
    if (extra >= 1) {
      table.style.marginLeft = `${-extra / 2 / scale}px`;
      table.style.marginRight = `${-extra / 2 / scale}px`;
    }
    table.dataset.mpTableScale = scale.toFixed(4);

    const result: TableFitResult = {
      element: table,
      scale,
      bleed: extra / 2,
      natural: max.width,
      comfortable,
    };
    results.push(result);
    options.onWarning?.(result);
  }
  return results;
}
