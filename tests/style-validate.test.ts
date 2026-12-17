import { beforeEach, describe, expect, it } from 'vitest';

import { materialToCss } from '../packages/markpage-render/src/running-apparatus';
import {
  BUILTIN_STYLES,
  loadUserStyles,
  readStyleFile,
  saveUserStyle,
  serializeStyleFile,
  USER_STYLES_STORAGE_KEY,
} from '../src/style-library';
import { validateStyle } from '../src/style-validate';

/**
 * Purpose: Lock the style validation (STYLE-EDITOR-SPEC, « La validation des
 *   styles »): a style is data; a value that could leave its CSS declaration,
 *   its CSS string, or load a foreign stylesheet refuses the whole style, with
 *   the path of the faulty value. Valid styles come back unchanged.
 */

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const base = (): Record<string, unknown> => clone(BUILTIN_STYLES[0]!.style) as Record<string, unknown>;

function refused(style: unknown): { path: string; reason: string } {
  const v = validateStyle(style);
  if (v.ok) throw new Error('expected a refusal');
  return { path: v.path, reason: v.reason };
}

describe('validateStyle', () => {
  it('accepts every built-in style and returns it byte-identical', () => {
    for (const s of BUILTIN_STYLES) {
      const v = validateStyle(s.style);
      expect(v.ok, s.key).toBe(true);
      if (v.ok) expect(JSON.stringify(v.style)).toBe(JSON.stringify(s.style));
    }
  });

  it('drops unknown keys, at the top and inside an element', () => {
    const s = base();
    s['injected'] = 'x';
    (s['styles'] as Record<string, Record<string, unknown>>)['h1']!['cssText'] = 'color:red';
    const v = validateStyle(s);
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.style).not.toHaveProperty('injected');
    expect((v.style['styles'] as Record<string, object>)['h1']).not.toHaveProperty('cssText');
  });

  it('refuses a colour that would leave its declaration', () => {
    const s = base();
    (s['styles'] as Record<string, Record<string, unknown>>)['h1']!['color'] =
      'red; background: url(https://example.org/track)';
    expect(refused(s).path).toBe('style.styles.h1.color');
  });

  it('refuses a page background that is not a colour', () => {
    const s = base();
    s['pageBackground'] = 'url(x)';
    expect(refused(s).path).toBe('style.pageBackground');
  });

  it('refuses a font family carrying CSS punctuation', () => {
    const s = base();
    (s['fonts'] as Record<string, unknown>)['body'] = "Inter', sans-serif; } body { color: red; } x {'";
    expect(refused(s).path).toBe('style.fonts.body');
  });

  it('refuses a custom font outside fonts.googleapis.com', () => {
    const s = base();
    s['customFonts'] = [{ name: 'Evil', url: 'https://example.org/evil.css' }];
    expect(refused(s).path).toBe('style.customFonts[0].url');
    s['customFonts'] = [{ name: 'Inter', url: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap' }];
    expect(validateStyle(s).ok).toBe(true);
    s['customFonts'] = [{ name: 'Inter', url: 'https://fonts.googleapis.com/css2?family=Inter")' }];
    expect(refused(s).path).toBe('style.customFonts[0].url');
  });

  it('refuses a running text with a control character', () => {
    const s = base();
    s['runningApparatus'] = {
      header: { verso: { inner: [], center: [{ text: 'a\n} body { color: red }' }], outer: [] }, recto: { inner: [], center: [], outer: [] } },
      footer: { verso: { inner: [], center: [], outer: [] }, recto: { inner: [], center: [], outer: [] } },
    };
    expect(refused(s).path).toBe('style.runningApparatus.header.verso.center[0].text');
  });

  it('refuses a number out of its bounds or of the wrong type', () => {
    const s = base();
    (s['styles'] as Record<string, Record<string, unknown>>)['body']!['fontSize'] = 1e6;
    expect(refused(s).path).toBe('style.styles.body.fontSize');
    (s['styles'] as Record<string, Record<string, unknown>>)['body']!['fontSize'] = '12pt';
    expect(refused(s).reason).toBe('nombre attendu');
  });

  it('refuses an incomplete page geometry', () => {
    const s = base();
    delete (s['pageGeometry'] as Record<string, unknown>)['text'];
    expect(refused(s).path).toBe('style.pageGeometry.text');
  });

  it('refuses an unknown enumeration value', () => {
    const s = base();
    s['pageSize'] = 'A4; x';
    expect(refused(s).path).toBe('style.pageSize');
  });
});

describe('the library validates what it reads and stores', () => {
  beforeEach(() => localStorage.clear());

  it('readStyleFile gives the path of the invalid value', () => {
    const style = base();
    style['coverBackground'] = 'red;}';
    const r = readStyleFile(serializeStyleFile({ key: 'x', name: 'X', style }));
    expect(r).toEqual({ error: 'invalid', path: 'style.coverBackground', reason: expect.any(String) });
    expect(readStyleFile('{"hello":1}')).toEqual({ error: 'not-a-style' });
  });

  it('loadUserStyles drops an invalid entry and keeps the valid ones', () => {
    const bad = base();
    (bad['fonts'] as Record<string, unknown>)['headings'] = 'x";}';
    localStorage.setItem(
      USER_STYLES_STORAGE_KEY,
      JSON.stringify([
        { key: 'good', name: 'Good', style: base() },
        { key: 'bad', name: 'Bad', style: bad },
        { key: 'a/b/c', name: 'Qualified', style: base() },
      ]),
    );
    expect(loadUserStyles().map((s) => s.key)).toEqual(['good']);
  });

  it('saveUserStyle refuses an invalid style and keeps the source of a valid one', () => {
    const bad = base();
    bad['pageBackground'] = 'url(x)';
    expect(() => saveUserStyle({ key: 'bad', name: 'Bad', style: bad })).toThrow(/pageBackground/);
    expect(loadUserStyles()).toEqual([]);
    const source = { 'markpage-style-src': 1, state: { hue1: 213 } };
    saveUserStyle({ key: 'mine', name: 'Mine', style: base(), source });
    expect(loadUserStyles()[0]?.source).toEqual(source);
  });

  it('a style file never carries the editor source', () => {
    const file = serializeStyleFile({ key: 'mine', name: 'Mine', style: base(), source: { state: {} } });
    expect(JSON.parse(file)).not.toHaveProperty('source');
  });
});

describe('running-content CSS strings', () => {
  it('escape control characters, so a newline cannot end the string', () => {
    const css = materialToCss({ text: 'a\nb"c\\d' });
    expect(css).not.toMatch(/\n/);
    expect(css).toBe('"a\\a b\\"c\\\\d"');
  });
});
