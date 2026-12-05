import { describe, it, expect } from 'vitest';

import { pagedCss } from '../src/preview-paginated';
import { applyNamedStyle, findStyle } from '../src/style-library';
import {
  DEFAULT_SETTINGS,
  SLIDES_16_9_MM,
  SLIDES_MAX_MARGIN_MM,
  clampSlidesGeometry,
  type PageGeometry,
} from '../src/settings';

/**
 * Purpose: Lock the slide page geometry. A slide is 210 × 118.125 mm; its text
 *   block must fit that page, with the documented margin clamp (top / bottom
 *   ≤ 10 mm, left / right ≤ 15 mm). Regression: `presentation-16x9` once carried
 *   a geometry baked for a 297 × 167 mm page, which left ~62 mm of usable height
 *   and spilled every slide onto two or three pages.
 */

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

function expectFitsSlide(g: PageGeometry) {
  close(g.text.inner + g.text.width + g.text.outer, SLIDES_16_9_MM.w);
  close(g.text.top + g.text.height + g.text.bottom, SLIDES_16_9_MM.h);
  expect(g.text.top).toBeLessThanOrEqual(SLIDES_MAX_MARGIN_MM.vertical);
  expect(g.text.bottom).toBeLessThanOrEqual(SLIDES_MAX_MARGIN_MM.vertical);
  expect(g.text.inner).toBeLessThanOrEqual(SLIDES_MAX_MARGIN_MM.horizontal);
  expect(g.text.outer).toBeLessThanOrEqual(SLIDES_MAX_MARGIN_MM.horizontal);
  expect(g.running.inner).toBeLessThanOrEqual(g.text.inner);
  expect(g.running.outer).toBeLessThanOrEqual(g.text.outer);
}

describe('slides geometry', () => {
  it('the built-in presentation-16x9 is authored for the slide page', () => {
    const geo = findStyle('presentation-16x9')!.style.pageGeometry!;
    close(geo.text.inner + geo.text.width + geo.text.outer, SLIDES_16_9_MM.w);
    close(geo.text.top + geo.text.height + geo.text.bottom, SLIDES_16_9_MM.h);
  });

  it('presentation-16x9 resolves to a text block that fits the slide', () => {
    const { settings, found } = applyNamedStyle('presentation-16x9', DEFAULT_SETTINGS);
    expect(found).toBe(true);
    expect(settings.pageSize).toBe('SLIDES_16_9');
    expectFitsSlide(settings.pageGeometry);
  });

  it('clamps a geometry baked for a larger page', () => {
    const big: PageGeometry = {
      text: { top: 18.56, bottom: 37.12, inner: 49.5, outer: 49.5, width: 198, height: 111.37 },
      running: { inner: 24.75, outer: 24.75 },
      header: { top: 9.28 },
      footer: { bottom: 18.56 },
      sidenote: { gap: 3, width: 30 },
    };
    const g = clampSlidesGeometry(big);
    expectFitsSlide(g);
    expect(g.text).toMatchObject({ top: 10, bottom: 10, inner: 15, outer: 15, width: 180 });
    close(g.text.height, 98.125);
    expect(g.header.top).toBe(9.28);
    expect(g.footer.bottom).toBe(10);
    expect(g.sidenote).toEqual(big.sidenote);
  });

  it('keeps margins that are already narrower than the clamp', () => {
    const small: PageGeometry = {
      text: { top: 6, bottom: 8, inner: 12, outer: 10, width: 0, height: 0 },
      running: { inner: 12, outer: 10 },
      header: { top: 6 },
      footer: { bottom: 8 },
      sidenote: { gap: 3, width: 5 },
    };
    const g = clampSlidesGeometry(small);
    expectFitsSlide(g);
    expect(g.text).toMatchObject({ top: 6, bottom: 8, inner: 12, outer: 10, width: 188 });
  });

  it('leaves paged styles untouched', () => {
    const note = findStyle('note-a4')!.style.pageGeometry!;
    const { settings } = applyNamedStyle('note-a4', DEFAULT_SETTINGS);
    expect(settings.pageGeometry).toEqual(note);
  });

  it('keeps a columns block on one slide, and only on slides', () => {
    const slides = applyNamedStyle('presentation-16x9', DEFAULT_SETTINGS).settings;
    const a4 = applyNamedStyle('note-a4', DEFAULT_SETTINGS).settings;
    const css = pagedCss(slides);
    const keep = css.lastIndexOf('.columns-block { break-inside: avoid; }');
    expect(keep).toBeGreaterThan(css.lastIndexOf('.columns-block, figure.captioned { break-inside: auto; }'));
    expect(pagedCss(a4)).not.toContain('.columns-block { break-inside: avoid; }');
  });

  it('starts every column flush, through a ::: style wrapper', () => {
    // Regression: the body of a `::: style` (after its <style> rule) kept its top
    // margin, which collapsed through the wrapper and was truncated at a page top
    // for the first column only — the big numbers of a stats row sat misaligned.
    const css = pagedCss(applyNamedStyle('presentation-16x9', DEFAULT_SETTINGS).settings);
    expect(css).toContain('.columns-block > .column > .mp-style:first-child > style:first-child + * { margin-top: 0; }');
    expect(css).toMatch(/\.columns-block > \.column > \.mp-style:last-child > :last-child \{ margin-bottom: 0; \}/);
  });
});
