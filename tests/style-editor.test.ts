import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBuiltins, builtinSourceState } from '../src/style-editor/builtins';
import { compileStyle, defaultState, type EditorSource } from '../src/style-editor/model';
import { validateStyle } from '../src/style-validate';

/**
 * The style editor's model, out of the page (STYLE-EDITOR-SPEC, phase 3): it
 * makes markpage's built-in styles without a browser, and its output is the
 * one shipped — byte for byte.
 */
const builtinFile = readFileSync('src/assets/builtin-styles.json', 'utf8');
const shipped = JSON.parse(builtinFile) as { key: string; style: unknown; meta: { version: string } }[];
const { sources, builtins } = buildBuiltins(shipped[0]!.meta.version);
const archetypes = Object.fromEntries(
  sources.map(({ file, source }) => [file.replace('.mpstyle-src.json', ''), source]),
) as Record<string, EditorSource>;

describe('the built-in styles', () => {
  it('are what the model compiles, byte for byte', () => {
    expect(JSON.stringify(builtins, null, 2) + '\n').toBe(builtinFile);
  });

  it('have their sources in archetypes/, byte for byte', () => {
    for (const { file, source } of sources) {
      expect(JSON.stringify(source, null, 2) + '\n', file).toBe(readFileSync(`archetypes/${file}`, 'utf8'));
    }
  });

  it('all reopen from their source as they ship (Note included)', () => {
    for (const b of shipped) {
      const state = builtinSourceState(b.key, archetypes);
      expect(state, b.key).not.toBeNull();
      expect(compileStyle(state!), b.key).toEqual(b.style);
    }
  });

  it('are valid styles', () => {
    for (const b of shipped) expect(validateStyle(b.style).ok, b.key).toBe(true);
  });
});

describe('the compiler', () => {
  it('compiles the default state into a valid style', () => {
    expect(validateStyle(compileStyle(defaultState())).ok).toBe(true);
  });

  it('borders a quote on its left only when asked, and takes a set link colour', () => {
    const S = defaultState();
    S.blocks.quote!.bd.sides = 'left';
    S.linkColor = '#123456';
    const styles = compileStyle(S).styles as Record<string, Record<string, unknown>>;
    expect(styles.quote).toMatchObject({ borderTop: false, borderRight: false, borderBottom: false, borderLeft: true });
    expect(styles['inline-link']!.color).toBe('#123456');
    const plain = compileStyle(defaultState()).styles as Record<string, Record<string, unknown>>;
    expect(plain.quote).toMatchObject({ borderTop: true, borderLeft: true });
  });
});

describe('the Style page texts', () => {
  it('every key the editor builds at run time exists, in French and in English', async () => {
    const { ts } = await import('../src/i18n/style-strings');
    const { setLanguage } = await import('../src/i18n/locale');
    const M = await import('../src/style-editor/model');
    const keys = [
      ...M.ROSTER.map((r) => `el.${r.key}`),
      ...M.LADDER.filter((k) => k !== 'chapter-number').map((k) => `spec.${k}`),
      ...M.AP_PALETTE.map((m) => `mat.${m}`),
      ...M.PAIRINGS.map((p) => `pair.${p.id}`),
      ...M.NAMED_RATIOS.map((r) => `ratio.${r}`),
      ...M.WEIGHTS.map((w) => `ty.w.${w}`),
      ...M.HARMONIES.map((a) => `col.h.${a}`),
      ...M.CAPS.map((c) => `ty.caps.${c}`),
      ...M.ALIGNS.map((a) => `ty.align.${a}`),
      ...M.APPAREIL_PRESETS.map((p) => `ap.p.${p.id}`),
      ...M.BLOC_KEYS.map((k) => `bl.${k}`),
      ...['couleur', 'polices', 'pages', 'appareil', 'blocs'].flatMap((f) => [`facet.${f}`, `instr.${f}`]),
      ...['note', 'lettre', 'article', 'rapport', 'livre', 'presentation'].map((k) => `arch.${k}`),
    ];
    for (const lang of ['fr', 'en'] as const) {
      setLanguage(lang);
      for (const k of keys) expect(ts(k as never), `${lang}: ${k}`).not.toBe(k);
    }
  });
});
