/******************************** builtins.ts **********************************
 *
 * Purpose: markpage's built-in styles, made by the style editor's own
 *   compiler (STYLE-ALIGNMENT, « Les styles par défaut », variant B): one
 *   source per archetype (archetypes/<name>.mpstyle-src.json) and one
 *   compiled style per page format (src/assets/builtin-styles.json).
 * How: Each archetype is a compact spec (structure + identity) applied over
 *   the editor's default state, or a hand-tuned full state
 *   (scripts/<name>.state.json); the canon re-bakes the geometry for each
 *   format of a compact spec. Pure: scripts/build-builtin-styles.mjs writes
 *   the files, tests/style-editor.test.ts checks them byte for byte.
 *
 *******************************************************************************/

import rapportState from '../../scripts/rapport.state.json';
import lettreState from '../../scripts/lettre.state.json';
import articleState from '../../scripts/article.state.json';
import {
  APPAREIL_PRESETS,
  canon1_9,
  clone,
  compileStyle,
  defaultState,
  PAIRINGS,
  slug,
  type BlockBox,
  type Cran,
  type EditorSource,
  type EditorState,
} from './model';

interface ArchetypeSpec {
  base: string;
  pageFormat: string;
  formats: string[];
  /** A hand-tuned full state, loaded verbatim (its geometry kept). */
  state?: Partial<EditorState>;
  pairing?: string;
  hue?: number;
  hasCover?: boolean;
  duplex?: boolean;
  chapterBreak?: string;
  notesPos?: string;
  numberingOn?: boolean;
  /** Index in APPAREIL_PRESETS. */
  apparatus?: number;
  crans?: Record<string, Cran>;
  blocks?: Record<string, BlockBox>;
  linkColor?: string;
}

const FMT: Record<string, { slug: string; label: string }> = {
  A4: { slug: 'a4', label: 'A4' },
  Letter: { slug: 'letter', label: 'Letter' },
  '16:9': { slug: '16x9', label: '16:9' },
};

// Note's sober ink: every heading black (subtitle / h4 dark grey), no second
// hue; blocks in neutral greys; a quote is a thin bar on its left edge; links
// keep a dark blue (derived from h1, they would be black like the text).
const INK = (g: number): Cran => ({ kind: 'neutral', g });
const NOTE_CRANS: Record<string, Cran> = {
  cover: INK(5), title: INK(5), subtitle: INK(4),
  h1: INK(5), h2: INK(5), h3: INK(5), h4: INK(4),
};
const NOTE_BLOCKS: Record<string, BlockBox> = {
  'code-block': { bgOn: true, bg: '#f5f5f4', bd: { on: false, color: '#d6d6d3', width: 1 }, pad: 0.55, radius: 4 },
  quote: { bgOn: false, bg: '#f5f5f4', bd: { on: true, color: '#c4c4c0', width: 2, sides: 'left' }, pad: 0.2, radius: 0 },
  callout: { bgOn: true, bg: '#f5f5f4', bd: { on: true, color: '#d6d6d3', width: 1 }, pad: 0.7, radius: 4 },
};

export const ARCHETYPES: ArchetypeSpec[] = [
  {
    base: 'Note', pageFormat: 'A4', formats: ['A4', 'Letter'],
    pairing: 'classique', hue: 213, hasCover: false, duplex: false,
    chapterBreak: 'none', notesPos: 'foot', numberingOn: true, apparatus: 2, // folio at the foot
    crans: NOTE_CRANS, blocks: NOTE_BLOCKS, linkColor: '#30588a',
  },
  // Lettre: ET Book, centred title/heading, wide letter margins, date-only footer.
  { base: 'Lettre', pageFormat: 'A4', formats: ['A4', 'Letter'], state: lettreState as Partial<EditorState> },
  // Article: single-sided, no cover, doc title in the header, centred folio.
  { base: 'Article', pageFormat: 'A4', formats: ['A4', 'Letter'], state: articleState as Partial<EditorState> },
  // Rapport: ET Book, marginal chapter numbers, scholarly apparatus.
  { base: 'Rapport', pageFormat: 'A4', formats: ['A4', 'Letter'], state: rapportState as Partial<EditorState> },
  {
    base: 'Livre', pageFormat: 'A4', formats: ['A4', 'Letter'],
    pairing: 'livre', hue: 20, hasCover: true, duplex: true,
    chapterBreak: 'next-recto', notesPos: 'foot', numberingOn: true, apparatus: 1, // scholarly, ET Book
  },
  {
    base: 'Présentation', pageFormat: '16:9', formats: ['16:9'],
    pairing: 'moderne', hue: 265, hasCover: true, duplex: false,
    chapterBreak: 'none', notesPos: 'foot', numberingOn: false, apparatus: 0, // blank
  },
];

/** The editor state of an archetype at one page format. */
export function archetypeState(spec: ArchetypeSpec, pageFormat: string, meta: Partial<EditorState['meta']>): EditorState {
  const S = defaultState();
  if (spec.state) {
    // A hand-tuned state: verbatim, its `geo` included (a hand-dragged text
    // block the canon cannot reproduce, reused as-is across formats).
    Object.assign(S, clone(spec.state));
    S.pageFormat = pageFormat;
  } else {
    const P = PAIRINGS.find((p) => p.id === spec.pairing);
    if (P) {
      S.pairing = P.id;
      S.fam = { head: P.head, body: P.body, code: P.code };
      S.ratio = P.ratio;
      S.mset = P.math;
    }
    if (spec.hue != null) S.hue1 = spec.hue;
    S.hasCover = !!spec.hasCover;
    S.duplex = !!spec.duplex;
    S.chapterBreak = spec.chapterBreak || 'none';
    S.notesPos = spec.notesPos || 'foot';
    if (spec.numberingOn != null) S.numbering.on = !!spec.numberingOn;
    if (spec.apparatus != null) S.running = clone(APPAREIL_PRESETS[spec.apparatus]!.running);
    S.pageFormat = pageFormat;
    S.geo = canon1_9(S); // re-bake the canon for THIS format
    if (spec.crans) Object.assign(S.crans, clone(spec.crans));
    if (spec.blocks) Object.assign(S.blocks, clone(spec.blocks));
    if (spec.linkColor) S.linkColor = spec.linkColor;
  }
  S.meta = { ...S.meta, ...meta };
  return S;
}

export interface BuiltinStyle {
  key: string;
  name: string;
  style: Record<string, unknown>;
  meta: { author: string; version: string };
}

/**
 * Purpose: Every archetype's source (home format) and every built-in style.
 * How: `version` is the markpage version stamped in their metadata.
 */
export function buildBuiltins(version: string): {
  sources: { file: string; source: EditorSource }[];
  builtins: BuiltinStyle[];
} {
  const META = { author: 'markpage', version };
  const sources: { file: string; source: EditorSource }[] = [];
  const builtins: BuiltinStyle[] = [];
  for (const spec of ARCHETYPES) {
    const baseSlug = slug(spec.base);
    const S = archetypeState(spec, spec.pageFormat, { name: spec.base, ...META });
    sources.push({ file: `${baseSlug}.mpstyle-src.json`, source: { 'markpage-style-src': 1, meta: { ...S.meta }, state: S } });
    for (const fmt of spec.formats) {
      const f = FMT[fmt]!;
      const name = `${spec.base} ${f.label}`;
      builtins.push({
        key: `${baseSlug}-${f.slug}`,
        name,
        style: compileStyle(archetypeState(spec, fmt, { name, ...META })),
        meta: { ...META },
      });
    }
  }
  return { sources, builtins };
}

/** Built-in key suffix → the editor's page format. */
const FORMAT_OF_SUFFIX: Record<string, string> = { a4: 'A4', letter: 'Letter', '16x9': '16:9' };

/**
 * Purpose: The editor state that reopens a built-in style (`rapport-a4`): its
 *   archetype's source at the style's page format.
 * How: A canon-derived geometry is re-baked for the format, as the build does;
 *   a hand-tuned one is kept. Null when the key names no archetype.
 */
export function builtinSourceState(
  key: string,
  sources: Record<string, EditorSource>,
): EditorState | null {
  const m = /^([a-z]+)-([a-z0-9]+)$/.exec(key);
  const source = m ? sources[m[1]!] : undefined;
  const format = m ? FORMAT_OF_SUFFIX[m[2]!] : undefined;
  if (!source || !format) return null;
  const state = { ...defaultState(), ...clone(source.state) };
  if (state.pageFormat !== format) {
    const canonical = JSON.stringify(canon1_9(state)) === JSON.stringify(state.geo);
    state.pageFormat = format;
    if (canonical) state.geo = canon1_9(state);
  }
  return state;
}
