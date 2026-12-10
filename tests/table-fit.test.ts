import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MIN_TABLE_SCALE,
  columnBounds,
  comfortableTableWidth,
  headerBoundColumns,
  planColumnWidths,
  isCodeCell,
  isNumericCell,
  tableBleedPerSideMm,
  tableFitScale,
} from '@orlarey/markpage-render';

describe('tableFitScale', () => {
  const TEXT = 600; // text-column width in px

  it('leaves a table that already fits untouched (scale 1)', () => {
    expect(tableFitScale(500, TEXT)).toBe(1);
    expect(tableFitScale(TEXT, TEXT)).toBe(1);
  });

  it('shrinks a mildly-wide table proportionally, above the floor', () => {
    // comfortable 700 → 600/700 ≈ 0.857, above the 0.8 floor.
    expect(tableFitScale(700, TEXT)).toBeCloseTo(600 / 700, 5);
  });

  it('caps a very dense table at the readability floor', () => {
    // comfortable 2000 → 0.3 raw, clamped up to the floor.
    expect(tableFitScale(2000, TEXT)).toBe(DEFAULT_MIN_TABLE_SCALE);
  });

  it('keeps the floor at a readable size', () => {
    // 0.8 × a 10 pt body ≈ 8 pt: never the ~6 pt the old 0.6 floor gave.
    expect(DEFAULT_MIN_TABLE_SCALE).toBeGreaterThanOrEqual(0.8);
  });

  it('honours a custom floor', () => {
    expect(tableFitScale(2000, TEXT, 0.45)).toBe(0.45);
  });

  it('is defensive about non-positive inputs', () => {
    expect(tableFitScale(0, TEXT)).toBe(1);
    expect(tableFitScale(800, 0)).toBe(1);
    expect(tableFitScale(-5, TEXT)).toBe(1);
  });
});

describe('comfortableTableWidth', () => {
  const CAP = 150;

  it('caps a prose column at the comfortable width', () => {
    // Two prose columns, each 900 px on one line: they will wrap.
    expect(comfortableTableWidth([900, 900], [80, 120], CAP)).toBe(300);
  });

  it('keeps a short column at its natural width', () => {
    expect(comfortableTableWidth([60, 900], [40, 100], CAP)).toBe(60 + 150);
  });

  it('never goes below the longest word of a column', () => {
    // A 400 px unbreakable path cannot be wrapped narrower.
    expect(comfortableTableWidth([400], [400], CAP)).toBe(400);
  });

  it('adds the table chrome once', () => {
    expect(comfortableTableWidth([100, 100], [50, 50], CAP, 12)).toBe(212);
  });

  it('lets a two-column prose table fit without any zoom', () => {
    // The "partie / fichier" case: wide on one line, fine once wrapped.
    const comfortable = comfortableTableWidth([420, 980], [110, 330], 156);
    expect(tableFitScale(comfortable, 610)).toBe(1);
  });
});

describe('headerBoundColumns', () => {
  it('flags a column whose longest word is wider than its whole body', () => {
    // "calculabilité" (90 px) over `kComp` (48 px); "Constructeur" over
    // `hslider`, `vslider`, `nentry` (155 px) is narrower than its body.
    expect(headerBoundColumns([96, 90, 92], [155, 48, 48], 16)).toEqual([1, 2]);
  });

  it('leaves a header within the slack of its body', () => {
    // "booléen" (58 px) over `kNum` (48 px): not worth a hyphen.
    expect(headerBoundColumns([58], [48], 16)).toEqual([]);
  });

  it('leaves a column whose body holds the longest word', () => {
    expect(headerBoundColumns([120], [300], 16)).toEqual([]);
  });
});

describe('columnBounds', () => {
  const PAD = 20;

  it('sizes a column of numbers by its body, its header on two lines', () => {
    // "mêmes instructions, autre ordre" (192 px with padding) over "33" (40).
    const { floor, natural } = columnBounds([100], [40], [192], PAD);
    expect(floor).toEqual([100]);
    expect(natural).toEqual([PAD + (192 - PAD) / 2]);
  });

  it('keeps a prose column at its body width', () => {
    const { natural } = columnBounds([90], [400], [400], PAD);
    expect(natural).toEqual([400]);
  });

  it('keeps 60 % of a hyphenated header word: two pieces, not three', () => {
    // "calculabilité": 110 px whole, 50 px once hyphenated.
    const { floor } = columnBounds([50], [48], [110], PAD, [110]);
    expect(floor[0]).toBeCloseTo(PAD + 0.6 * 90);
  });

  it('never exceeds the natural width with the header on one line', () => {
    const { natural } = columnBounds([30], [30], [60], PAD);
    expect(natural[0]).toBeLessThanOrEqual(60);
  });
});

describe('planColumnWidths', () => {
  const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
  const bounds = { floor: [100, 60, 60], natural: [300, 100, 80] };
  const max = [300, 200, 160];
  const min = [80, 50, 40];

  it('fills the width exactly', () => {
    for (const total of [170, 200, 300, 480, 600]) {
      expect(sum(planColumnWidths(min, bounds, max, total))).toBeCloseTo(total);
    }
  });

  it('stops at the longest words when even they do not fit', () => {
    expect(planColumnWidths(min, bounds, max, 150)).toEqual(min);
  });

  it('spreads like the browser between floor and natural width', () => {
    // 380 px: 160 above the floors, out of 260 between floor and natural.
    const w = planColumnWidths(min, bounds, max, 380);
    const t = 160 / 260;
    expect(w[0]).toBeCloseTo(100 + 200 * t);
    expect(w[1]).toBeCloseTo(60 + 40 * t);
    expect(w[2]).toBeCloseTo(60 + 20 * t);
  });

  it('gives the room past the natural widths to the headers', () => {
    // 600 px: 120 past the natural widths, wanted by columns 2 and 3 only.
    const w = planColumnWidths(min, bounds, max, 600);
    expect(w[0]).toBeCloseTo(300);
    expect(w[1]! - 100).toBeCloseTo((120 * 100) / 180);
    expect(w[2]! - 80).toBeCloseTo((120 * 80) / 180);
  });

  it('goes below the floors, down to the longest words, only when it must', () => {
    const w = planColumnWidths(min, bounds, max, 200);
    w.forEach((x, j) => {
      expect(x).toBeGreaterThanOrEqual(min[j]! - 1e-9);
      expect(x).toBeLessThanOrEqual(bounds.floor[j]! + 1e-9);
    });
  });
});

describe('isNumericCell', () => {
  it('recognises numbers, percentages and short quantities', () => {
    for (const t of ['127', '1 341', '123 (97 %)', '-12,5', '0,6 s', '3 sur 7', '×2,3']) {
      expect(isNumericCell(t), t).toBe(true);
    }
  });

  it('leaves prose and labels alone', () => {
    for (const t of ['vocal', '—', 'cible nulle, double précision', 'compiler/global.cpp, -st et -nost']) {
      expect(isNumericCell(t), t).toBe(false);
    }
  });
});

describe('isCodeCell', () => {
  const cell = (html: string): Element => {
    const td = document.createElement('td');
    td.innerHTML = html;
    return td;
  };

  it('recognises a cell that is one short piece of inline code', () => {
    for (const h of ['<code>(1 + 2) * (3 + 4)</code>', ' <code>--scale</code> ', '<code>hoa_octo</code>']) {
      expect(isCodeCell(cell(h)), h).toBe(true);
    }
  });

  it('leaves long code free to wrap', () => {
    expect(isCodeCell(cell('<code>npx -y @orlarey/markpage check note.md</code>'))).toBe(false);
  });

  it('leaves prose alone, with or without code in it', () => {
    for (const h of ['stable', 'voir <code>-st</code>', '<code>-st</code> et <code>-nost</code>', '<em>x</em>', '<code></code>']) {
      expect(isCodeCell(cell(h)), h).toBe(false);
    }
  });
});

describe('tableBleedPerSideMm', () => {
  it('reaches the running band when it is wider than the text (Note A4)', () => {
    expect(tableBleedPerSideMm({ inner: 35, outer: 35 }, { inner: 17.5, outer: 17.5 })).toBeCloseTo(17.5, 5);
  });

  it('takes half the margin when the band is as wide as the text (Article A4)', () => {
    const b = tableBleedPerSideMm(
      { inner: 39.64147263024685, outer: 39.59930419921875 },
      { inner: 40.24548231497319, outer: 39.90138488408377 },
    );
    expect(b).toBeCloseTo(39.59930419921875 / 2, 5);
  });

  it('is symmetric: the narrow inner margin of a book limits both sides', () => {
    const b = tableBleedPerSideMm({ inner: 23.33, outer: 46.67 }, { inner: 11.67, outer: 23.33 });
    expect(b).toBeCloseTo(23.33 - 15, 5);
  });

  it('always leaves the minimum margin, and never goes negative', () => {
    expect(tableBleedPerSideMm({ inner: 20, outer: 20 }, { inner: 5, outer: 5 })).toBeCloseTo(5, 5);
    expect(tableBleedPerSideMm({ inner: 12, outer: 12 }, { inner: 12, outer: 12 })).toBe(0);
  });
});
