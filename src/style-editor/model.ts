/********************************* model.ts ************************************
 *
 * Purpose: The style editor's MODEL and COMPILER, without the DOM
 *   (STYLE-EDITOR-SPEC, « Sur markpage.org », phase 3): the generative state
 *   (colour crans, type scale, page geometry, running apparatus, block boxes),
 *   its rules, and `compileStyle`, which resolves the state into the flat
 *   FundamentalStyle markpage renders (docs/STYLE-ALIGNMENT).
 * How: Pure functions of an explicit state `S`. Three clients: the Style page
 *   (ui.ts), the built-in styles (builtins.ts, run by build:styles in Node)
 *   and the tests. Ported verbatim from the former prototype's script: the
 *   arithmetic and the key orders are those that produced
 *   src/assets/builtin-styles.json, which the tests check byte for byte.
 *
 *******************************************************************************/

// ---- colour primitives (mirror style-vocabulary.ts) ------------------------
export const SAT = [0.06, 0.18, 0.32, 0.48, 0.65, 0.82];
export const VAL = [0.98, 0.85, 0.7, 0.54, 0.38, 0.2];
export const GRAY = [1, 0.82, 0.62, 0.42, 0.22, 0];
const clampIdx = (n: number): number => Math.max(0, Math.min(5, Math.round(n)));

export function hsvToHex(h: number, s: number, v: number): string {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const hx = (u: number): string =>
    Math.round((u + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hx(r)}${hx(g)}${hx(b)}`;
}

export const isLight = (hex: string): boolean => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 140;
};

/** A colour cran: a grey step, or a (saturation, value) cell of family A or B. */
export type Cran =
  | { kind: 'neutral'; g: number }
  | { kind: 'tint'; family: 'A' | 'B'; s: number; v: number };

export const cranKey = (c: Cran): string => (c.kind === 'neutral' ? `n${c.g}` : `${c.family}${c.s},${c.v}`);

// ---- the roster: colour cran + type step + role, per element ---------------
export type Role = 'head' | 'body' | 'code' | null;
export type Ctrl = 'align' | 'rule' | 'caps';
export interface RosterEntry {
  key: string;
  role: Role;
  step?: number;
  ctrls?: Ctrl[];
  surface?: boolean;
  scale?: boolean;
  noColor?: boolean;
  multi?: boolean;
}

export const ROSTER: RosterEntry[] = [
  { key: 'page', role: null, surface: true },
  { key: 'cover', role: null, surface: true },
  { key: 'running-content', role: 'body', step: -1, ctrls: ['rule', 'caps'] },
  { key: 'title', role: 'head', step: 5, ctrls: ['align', 'rule', 'caps'] },
  { key: 'subtitle', role: 'head', step: 3, ctrls: ['align', 'rule', 'caps'] },
  { key: 'h1', role: 'head', step: 4, ctrls: ['align', 'rule', 'caps'] },
  { key: 'h2', role: 'head', step: 3, ctrls: ['align', 'rule', 'caps'] },
  { key: 'h3', role: 'head', step: 2, ctrls: ['align', 'rule', 'caps'] },
  { key: 'h4', role: 'head', step: 1, ctrls: ['align', 'rule', 'caps'] },
  { key: 'chapter-number', role: 'head', step: 8, noColor: true }, // size only (colour inherits h1)
  { key: 'body', role: 'body', step: 0, multi: true },
  { key: 'code', role: 'code', scale: true },
  { key: 'math', role: 'body', scale: true },
  { key: 'caption', role: 'body', step: -1 },
  { key: 'note', role: 'body', step: -1 },
  { key: 'metadata', role: 'body', step: 0, ctrls: ['align', 'rule', 'caps'] },
];
export const rosterEntry = (k: string): RosterEntry => ROSTER.find((e) => e.key === k) ?? { key: k, role: null };

/** Ladder order = top-to-bottom reading order on the page. */
export const LADDER = [
  'running-content', 'title', 'subtitle', 'metadata', 'chapter-number',
  'h1', 'h2', 'h3', 'h4', 'body', 'caption', 'note',
];

// ---- page formats and the canon of proportions -----------------------------
export const FORMATS: Record<string, { w: number; h: number; land?: boolean }> = {
  A4: { w: 210, h: 297 },
  A5: { w: 148, h: 210 },
  B5: { w: 176, h: 250 },
  Letter: { w: 215.9, h: 279.4 },
  '16:9': { w: 210, h: 118.125, land: true },
};

export interface Geometry {
  textTop: number;
  textBottom: number;
  textInner: number;
  textOuter: number;
  runInner: number;
  runOuter: number;
  headerTop: number;
  footerBottom: number;
  noteGap: number;
  noteWidth: number;
  titleY: number;
}

export type Material = 'folio' | 'folioRoman' | 'doctitle' | 'chapter' | 'section' | 'author' | 'date' | 'text';
export interface Zones {
  inner: Material[];
  center: Material[];
  outer: Material[];
}
export interface Band {
  verso: Zones;
  recto: Zones;
}

export interface BlockBox {
  bgOn: boolean;
  bg: string;
  /** `sides: 'left'`: a bar on the left edge only (a quote); else four sides. */
  bd: { on: boolean; color: string; width: number; sides?: 'all' | 'left' };
  pad: number;
  radius: number;
}

export type Facet = 'couleur' | 'polices' | 'pages' | 'appareil' | 'blocs';
export type CapsMode = 'none' | 'small' | 'all';

/** The editor's state: data only (a source file carries it verbatim). */
export interface EditorState {
  facet: Facet;
  meta: { name: string; author: string; version: string; date: string };
  hue1: number;
  angle: number;
  crans: Record<string, Cran>;
  fam: { head: string; body: string; code: string };
  base: number;
  ratio: number;
  lh: number;
  wHead: number;
  wBody: number;
  codeScale: number;
  mscale: number;
  mset: string;
  pairing: string;
  steps: Record<string, number>;
  align: Record<string, string>;
  rule: Record<string, string>;
  smallcaps: Record<string, CapsMode>;
  tracking: number;
  justify: boolean;
  coverScale: number;
  coverAlign: string;
  numbering: { on: boolean; depth: number; chapter: { format: 'numeric' | 'chapter' } };
  pageFormat: string;
  landscape: boolean;
  duplex: boolean;
  hasCover: boolean;
  chapterBreak: string;
  notesPos: string;
  geo: Geometry;
  pgLayers: { diag: boolean; bands: boolean; notes: boolean; title: boolean };
  running: { header: Band; footer: Band };
  customText: string;
  blocSel: string;
  blocks: Record<string, BlockBox>;
  view: string;
  /** The link colour; absent: the h1 colour (links track the heading tint). */
  linkColor?: string;
}

export function pageMm(S: EditorState): { w: number; h: number } {
  const f = FORMATS[S.pageFormat] ?? FORMATS.A4!;
  if (f.land) return { w: f.w, h: f.h };
  return S.landscape ? { w: f.h, h: f.w } : { w: f.w, h: f.h };
}

/**
 * The 1/9 – 2/9 inner/outer split is a FACING-PAGES rule (narrow at the spine,
 * mirrored verso/recto). A single-sided page has no spine: the same horizontal
 * blank is shared equally, so left = right on every page.
 */
export function canon1_9(S: EditorState): Geometry {
  const p = pageMm(S);
  const w = p.w;
  const h = p.h;
  const facing = S.duplex !== false;
  const tIn = facing ? w / 9 : (1.5 * w) / 9;
  const tOut = facing ? (2 * w) / 9 : (1.5 * w) / 9;
  const rIn = facing ? w / 18 : (0.75 * w) / 9;
  const rOut = facing ? w / 9 : (0.75 * w) / 9;
  return {
    textTop: h / 9, textBottom: (2 * h) / 9, textInner: tIn, textOuter: tOut,
    runInner: rIn, runOuter: rOut, headerTop: h / 18, footerBottom: h / 9,
    noteGap: 3, noteWidth: Math.max(5, w / 9 - 3), titleY: h / 9 + ((2 * h) / 3) * 0.22,
  };
}

// ---- type catalogues -------------------------------------------------------
export interface Pairing {
  id: string;
  head: string;
  body: string;
  code: string;
  math: string;
  ratio: number;
}
export const PAIRINGS: Pairing[] = [
  { id: 'moderne', head: 'Inter', body: 'Inter', code: 'JetBrains Mono', math: 'fira', ratio: 1.22 },
  { id: 'classique', head: 'Source Serif 4', body: 'Source Serif 4', code: 'IBM Plex Mono', math: 'stix2', ratio: 1.25 },
  { id: 'editorial', head: 'Inter', body: 'Lora', code: 'JetBrains Mono', math: 'stix2', ratio: 1.28 },
  { id: 'elegant', head: 'EB Garamond', body: 'EB Garamond', code: 'IBM Plex Mono', math: 'newcm', ratio: 1.3 },
  { id: 'livre', head: 'ET Book', body: 'ET Book', code: 'IBM Plex Mono', math: 'newcm', ratio: 1.28 },
  { id: 'technique', head: 'Roboto Condensed', body: 'Roboto', code: 'Roboto Mono', math: 'fira', ratio: 1.2 },
  { id: 'contraste', head: 'Poppins', body: 'PT Serif', code: 'Source Code Pro', math: 'stix2', ratio: 1.34 },
];
export const WEIGHTS = [300, 400, 500, 600, 700];
export const MATH_SETS = ['stix2', 'fira', 'newcm', 'asana', 'tex'];
export const NAMED_RATIOS = [1.125, 1.2, 1.25, 1.333, 1.414, 1.5, 1.618];
export const ALIGNS = ['left', 'center', 'right'];
export const RULES = ['none', 'below', 'above'];
export const CAPS: CapsMode[] = ['none', 'small', 'all'];
export const HARMONIES = [30, 120, 150, 180];

// ---- running apparatus -----------------------------------------------------
export const AP_PALETTE: Material[] = ['folio', 'folioRoman', 'doctitle', 'chapter', 'section', 'author', 'date', 'text'];
const apZ = (i: Material | 'none', c: Material | 'none', o: Material | 'none'): Zones => ({
  inner: i === 'none' ? [] : [i],
  center: c === 'none' ? [] : [c],
  outer: o === 'none' ? [] : [o],
});
const apPair = (v: Zones, r: Zones): Band => ({ verso: v, recto: r });
/** Generative presets: one click composes the whole apparatus. */
export const APPAREIL_PRESETS: { id: string; running: { header: Band; footer: Band } }[] = [
  { id: 'blank', running: { header: apPair(apZ('none', 'none', 'none'), apZ('none', 'none', 'none')), footer: apPair(apZ('none', 'none', 'none'), apZ('none', 'none', 'none')) } },
  { id: 'scholarly', running: { header: apPair(apZ('none', 'doctitle', 'folio'), apZ('none', 'chapter', 'folio')), footer: apPair(apZ('none', 'none', 'none'), apZ('none', 'none', 'none')) } },
  { id: 'foot-folio', running: { header: apPair(apZ('none', 'none', 'none'), apZ('none', 'none', 'none')), footer: apPair(apZ('none', 'folio', 'none'), apZ('none', 'folio', 'none')) } },
  { id: 'titles-head', running: { header: apPair(apZ('none', 'doctitle', 'none'), apZ('none', 'chapter', 'none')), footer: apPair(apZ('none', 'folio', 'none'), apZ('none', 'folio', 'none')) } },
  { id: 'edges', running: { header: apPair(apZ('none', 'none', 'doctitle'), apZ('none', 'none', 'chapter')), footer: apPair(apZ('none', 'none', 'folio'), apZ('none', 'none', 'folio')) } },
];

export const BLOC_KEYS = ['callout', 'code-block', 'quote'];

// ---- the default state -----------------------------------------------------
/** A fresh state, as the editor opens (the canon baked for A4). */
export function defaultState(): EditorState {
  const S: EditorState = {
    facet: 'couleur',
    meta: { name: 'Mon style', author: '', version: '1.0', date: '' },
    hue1: 213,
    angle: 150,
    crans: {
      page: { kind: 'neutral', g: 0 }, cover: { kind: 'tint', family: 'A', s: 4, v: 4 }, 'running-content': { kind: 'neutral', g: 2 },
      title: { kind: 'tint', family: 'A', s: 4, v: 4 }, subtitle: { kind: 'tint', family: 'A', s: 3, v: 3 },
      h1: { kind: 'tint', family: 'A', s: 4, v: 3 }, h2: { kind: 'tint', family: 'B', s: 3, v: 2 },
      h3: { kind: 'tint', family: 'A', s: 3, v: 2 }, h4: { kind: 'tint', family: 'A', s: 2, v: 1 },
      body: { kind: 'neutral', g: 5 }, code: { kind: 'neutral', g: 4 }, math: { kind: 'neutral', g: 5 },
      caption: { kind: 'neutral', g: 3 }, note: { kind: 'neutral', g: 3 }, metadata: { kind: 'neutral', g: 3 },
    },
    fam: { head: 'Source Serif 4', body: 'Source Serif 4', code: 'IBM Plex Mono' },
    base: 11, ratio: 1.25, lh: 1.4, wHead: 600, wBody: 400, codeScale: 0.9, mscale: 1, mset: 'stix2', pairing: 'classique',
    steps: {}, align: {}, rule: {}, smallcaps: {}, tracking: 0, justify: true,
    coverScale: 1.4, coverAlign: 'center',
    numbering: { on: true, depth: 2, chapter: { format: 'numeric' } },
    pageFormat: 'A4', landscape: false, duplex: false, hasCover: true, chapterBreak: 'none', notesPos: 'foot',
    geo: null as unknown as Geometry,
    pgLayers: { diag: true, bands: true, notes: true, title: true },
    running: {
      header: { verso: { inner: [], center: ['doctitle'], outer: ['folio'] }, recto: { inner: [], center: ['chapter'], outer: ['folio'] } },
      footer: { verso: { inner: [], center: [], outer: [] }, recto: { inner: [], center: [], outer: [] } },
    },
    customText: 'Notes de travail',
    blocSel: 'callout',
    blocks: {
      'code-block': { bgOn: true, bg: '#f4f6f9', bd: { on: false, color: '#d0d7de', width: 1 }, pad: 0.55, radius: 6 },
      quote: { bgOn: false, bg: '#f4f6f9', bd: { on: true, color: '#3f9d78', width: 3 }, pad: 0.5, radius: 3 },
      callout: { bgOn: true, bg: '#eef4ff', bd: { on: true, color: '#4a8cf0', width: 1 }, pad: 0.7, radius: 8 },
    },
    view: 'recto',
  };
  for (const r of ROSTER) if (r.step !== undefined) S.steps[r.key] = r.step;
  for (const k of LADDER) {
    const c = rosterEntry(k).ctrls ?? [];
    if (c.includes('align')) S.align[k] = k === 'title' || k === 'subtitle' || k === 'metadata' ? 'center' : 'left';
    if (c.includes('rule')) S.rule[k] = 'none';
    if (c.includes('caps')) S.smallcaps[k] = 'none';
  }
  S.geo = canon1_9(S);
  return S;
}

// ---- derived values --------------------------------------------------------
export const hueA = (S: EditorState): number => S.hue1;
export const hueB = (S: EditorState): number => (S.hue1 + S.angle) % 360;
export const hueFor = (S: EditorState, f: 'A' | 'B'): number => (f === 'B' ? hueB(S) : hueA(S));
export const cranToHex = (S: EditorState, c: Cran): string =>
  c.kind === 'neutral'
    ? hsvToHex(0, 0, GRAY[clampIdx(c.g)]!)
    : hsvToHex(hueFor(S, c.family), SAT[clampIdx(c.s)]!, VAL[clampIdx(c.v)]!);
export const colOf = (S: EditorState, k: string): string => cranToHex(S, S.crans[k]!);
export const round2 = (x: number): number => Math.round(x * 2) / 2;
export const sizePt = (S: EditorState, step: number): number => round2(S.base * Math.pow(S.ratio, step));
export const ptOf = (S: EditorState, k: string): number => {
  const r = rosterEntry(k);
  return r.scale ? round2(S.base * (k === 'code' ? S.codeScale : S.mscale)) : sizePt(S, S.steps[k]!);
};

// ---- the compiler: editor S → markpage flat style --------------------------
const MP_ELEM: Record<string, string> = {
  title: 'title', subtitle: 'subtitle', metadata: 'metadata', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4',
  body: 'body', code: 'code-block', math: 'math-block', caption: 'caption', note: 'footnote',
  'running-content': 'running-content',
};
// Canonical order — MUST mirror markpage's ELEMENT_KEYS / FUNDAMENTAL_STYLE_KEYS
// so a compiled file equals markpage's own re-export byte-for-byte.
const MP_ELEMENT_ORDER = ['body', 'title', 'subtitle', 'h1', 'h2', 'h3', 'h4', 'code-inline', 'inline-link', 'metadata',
  'code-block', 'quote', 'math-block', 'mermaid', 'callout', 'table', 'caption', 'footnote', 'running-content'];
const MP_KEY_ORDER = ['pageSize', 'pageGeometry', 'duplex', 'chapterBreak', 'chapter', 'notes', 'numbering',
  'header', 'footer', 'runningApparatus', 'fonts', 'styles', 'mathScale', 'mathFontSet', 'pageBackground',
  'coverBackground', 'customFonts'];

type Obj = Record<string, unknown>;
function canonicalOrder(obj: Obj, order: string[]): Obj {
  const o: Obj = {};
  for (const k of order) if (obj[k] !== undefined) o[k] = obj[k];
  for (const k of Object.keys(obj)) if (!(k in o)) o[k] = obj[k];
  return o;
}

function mpStyleForElement(S: EditorState, key: string): Obj {
  const r = rosterEntry(key);
  const st: Obj = { color: colOf(S, key), fontSize: ptOf(S, key) };
  if (r.role === 'head') st.weight = S.wHead;
  else if (key === 'body') st.weight = S.wBody;
  const c = r.ctrls ?? [];
  if (c.includes('align') && S.align[key]) st.align = S.align[key];
  if (c.includes('rule') && S.rule[key] && S.rule[key] !== 'none') st.rule = { position: S.rule[key], color: colOf(S, key), width: 1 };
  if (c.includes('caps') && S.smallcaps[key] && S.smallcaps[key] !== 'none') {
    st.smallCaps = S.smallcaps[key];
    if (S.tracking) st.letterSpacing = S.tracking;
  }
  return st;
}

const PSIZE: Record<string, string> = { A4: 'A4', A5: 'A5', B5: 'B5', Letter: 'LETTER', '16:9': 'SLIDES_16_9' };

/**
 * Purpose: Resolve every generative rule of the state (crans → hex,
 *   base × ratio → pt, coverScale, numbering, apparatus, geometry) into the
 *   flat style markpage loads verbatim.
 * How: Values only, in markpage's canonical key order (a byte-identical fixed
 *   point with markpage's own re-export).
 */
export function compileStyle(S: EditorState): Obj {
  const styles: Record<string, Obj> = {};
  for (const r of ROSTER) {
    if (r.surface || r.key === 'chapter-number') continue;
    const mp = MP_ELEM[r.key];
    if (mp) styles[mp] = mpStyleForElement(S, r.key);
  }
  if (styles['code-block']) styles['code-inline'] = { color: styles['code-block'].color, fontSize: styles['code-block'].fontSize };
  // Rule-derived entries the instruments don't expose (the matrix stays complete).
  styles['inline-link'] = { color: S.linkColor ?? colOf(S, 'h1'), underline: true };
  styles.mermaid = { align: 'center' };
  styles.table = { fontSize: ptOf(S, 'body') };
  // cover-only zoom: bake coverScale into title + metadata sizes + align
  for (const k of ['title', 'metadata']) {
    if (styles[k]) styles[k] = { ...styles[k], fontSize: round2((styles[k].fontSize as number) * S.coverScale), align: S.coverAlign };
  }
  // block box styling (Blocs facet) → styles.<block>
  for (const k of BLOC_KEYS) {
    const b = S.blocks[k]!;
    const left = b.bd.sides === 'left';
    styles[k] = {
      ...(styles[k] ?? {}),
      padding: b.pad,
      borderRadius: b.radius,
      ...(b.bgOn ? { background: b.bg } : {}),
      ...(b.bd.on
        ? { borderTop: !left, borderRight: !left, borderBottom: !left, borderLeft: true, borderColor: b.bd.color, borderWidth: b.bd.width }
        : {}),
    };
  }
  // running apparatus: S.running → RunningApparatus (materials; 'text' → {text})
  const zone = (a: Material[]): unknown[] => a.map((m) => (m === 'text' ? { text: S.customText } : m));
  const band = (b: Band): Obj => ({
    verso: { inner: zone(b.verso.inner), center: zone(b.verso.center), outer: zone(b.verso.outer) },
    recto: { inner: zone(b.recto.inner), center: zone(b.recto.center), outer: zone(b.recto.outer) },
  });
  // RESOLVED page geometry (mm), emitted verbatim from the geometry instrument.
  const PGm = pageMm(S);
  const G = S.geo;
  const pageGeometry = {
    text: {
      top: G.textTop, bottom: G.textBottom, inner: G.textInner, outer: G.textOuter,
      width: PGm.w - G.textInner - G.textOuter, height: PGm.h - G.textTop - G.textBottom,
    },
    running: { inner: G.runInner, outer: G.runOuter },
    header: { top: G.headerTop },
    footer: { bottom: G.footerBottom },
    sidenote: { gap: G.noteGap, width: G.noteWidth },
  };
  const out: Obj = {
    fonts: { headings: S.fam.head, body: S.fam.body, code: S.fam.code },
    mathFontSet: S.mset,
    mathScale: S.mscale,
    pageSize: PSIZE[S.pageFormat] ?? 'A4',
    pageGeometry,
    duplex: S.duplex,
    chapterBreak: S.chapterBreak,
    notes: { position: S.notesPos },
    customFonts: [],
    // chapter opening "drop": the title line sinks (titleY − textTop) below the top.
    chapter: { drop: Math.round(Math.max(0, S.geo.titleY - S.geo.textTop) * 10) / 10 },
    pageBackground: colOf(S, 'page'),
    ...(S.hasCover ? { coverBackground: colOf(S, 'cover') } : {}),
    styles: canonicalOrder(styles, MP_ELEMENT_ORDER),
    numbering: {
      on: S.numbering.on, depth: S.numbering.depth, chapterFormat: S.numbering.chapter.format,
      chapterNumeralPt: sizePt(S, S.steps['chapter-number']!), chapterStyle: 'marginal',
    },
    runningApparatus: { header: band(S.running.header), footer: band(S.running.footer) },
  };
  return canonicalOrder(out, MP_KEY_ORDER);
}

/** A style key from a name (lowercase ASCII, dashes). */
export function slug(s: string): string {
  return (
    (s || 'style')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'style'
  );
}

/** The source file of a state: what reopens it in the editor. */
export interface EditorSource {
  'markpage-style-src': number;
  meta: EditorState['meta'];
  state: EditorState;
}

/** Load a state into `S`, in place (S holds only data). */
export function applyState(S: EditorState, st: Partial<EditorState>): void {
  Object.assign(S, st);
}

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
