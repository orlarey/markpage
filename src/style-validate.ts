/******************************** style-validate.ts **************************
 *
 * Purpose: Validate a style before markpage uses it (STYLE-EDITOR-SPEC, « La
 *   validation des styles » ; STYLE-STORE-SPEC, « Sécurité »). A style is DATA,
 *   never code — yet its values are written into CSS (inlineCss, pagedCss, the
 *   running apparatus) and a custom font URL into a <link>. A file from someone
 *   else must not be able to break out of a declaration (`red; background:
 *   url(…)`), out of a CSS string (a newline), or load a foreign stylesheet.
 * How: A schema per FUNDAMENTAL_STYLE key. Unknown keys are dropped (at every
 *   level); a known key with a value of the wrong type, out of its bounds or
 *   outside its pattern refuses the WHOLE style, with the path of the faulty
 *   value (`styles.h1.color`). The result is a fresh copy holding the known keys
 *   only, in the input's key order — a valid canonical style comes back
 *   identical (the round-trip of tests/style-roundtrip.test.ts holds).
 *
 *******************************************************************************/

import { ELEMENT_KEYS, FUNDAMENTAL_STYLE_KEYS, type FundamentalStyle } from './settings';

export type StyleValidation =
  | { ok: true; style: FundamentalStyle }
  | { ok: false; path: string; reason: string };

/** Thrown inside the walk; turned into `{ ok: false }` at the top. */
class Invalid extends Error {
  constructor(
    readonly path: string,
    readonly reason: string,
  ) {
    super(`${path}: ${reason}`);
  }
}

type Check = (v: unknown, path: string) => unknown;

const fail = (path: string, reason: string): never => {
  throw new Invalid(path, reason);
};

const num =
  (min: number, max: number, integer = false): Check =>
  (v, p) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) fail(p, 'nombre attendu');
    const n = v as number;
    if (n < min || n > max) fail(p, `hors de l'intervalle [${min}, ${max}]`);
    if (integer && !Number.isInteger(n)) fail(p, 'entier attendu');
    return n;
  };

const bool: Check = (v, p) => (typeof v === 'boolean' ? v : fail(p, 'booléen attendu'));

const oneOf =
  (...values: string[]): Check =>
  (v, p) =>
    typeof v === 'string' && values.includes(v)
      ? v
      : fail(p, `une valeur parmi ${values.join(', ')}`);

/** #rgb, #rgba, #rrggbb, #rrggbbaa, or `transparent` — nothing else reaches CSS. */
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const color: Check = (v, p) =>
  typeof v === 'string' && (COLOR.test(v) || v === 'transparent')
    ? v
    : fail(p, 'couleur attendue (#rrggbb ou transparent)');

/** A font family: letters, digits, spaces and hyphens — no CSS punctuation. */
const FAMILY = /^[\p{L}\p{N}][\p{L}\p{N} -]{0,63}$/u;
const family: Check = (v, p) =>
  typeof v === 'string' && FAMILY.test(v)
    ? v
    : fail(p, 'nom de police attendu (lettres, chiffres, espaces, tirets)');

/** Printed text (running material, legacy header/footer): bounded, no control
 *  character — a newline would end a CSS string early. */
const text =
  (max: number): Check =>
  (v, p) => {
    if (typeof v !== 'string') fail(p, 'texte attendu');
    const s = v as string;
    if (s.length > max) fail(p, `texte de plus de ${max} caractères`);
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f]/.test(s)) fail(p, 'caractère de contrôle interdit');
    return s;
  };

/** A custom font is a Google Fonts stylesheet, injected as a <link>: its
 *  address must stay on fonts.googleapis.com and carry no quote, bracket,
 *  backslash or space. */
const GOOGLE_FONTS = /^https:\/\/fonts\.googleapis\.com\/[A-Za-z0-9._~:/?#@!$&*+,;=%-]*$/;
const fontUrl: Check = (v, p) =>
  typeof v === 'string' && GOOGLE_FONTS.test(v) && v.length <= 2000
    ? v
    : fail(p, 'adresse https://fonts.googleapis.com/… attendue');

/** An object: known keys checked, unknown keys dropped, `required` enforced. */
const obj =
  (shape: Record<string, Check>, required: string[] = []): Check =>
  (v, p) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) fail(p, 'objet attendu');
    const src = v as Record<string, unknown>;
    for (const k of required) if (src[k] === undefined) fail(`${p}.${k}`, 'valeur manquante');
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(src)) {
      const check = shape[k];
      if (check && x !== undefined) out[k] = check(x, `${p}.${k}`);
    }
    return out;
  };

const list =
  (item: Check, max: number): Check =>
  (v, p) => {
    if (!Array.isArray(v)) fail(p, 'liste attendue');
    const a = v as unknown[];
    if (a.length > max) fail(p, `plus de ${max} éléments`);
    return a.map((x, i) => item(x, `${p}[${i}]`));
  };

// ── The schema ───────────────────────────────────────────────────────────────

const mm = num(-1000, 1000);

const elementStyle = obj({
  family,
  fontSize: num(1, 400),
  color,
  weight: num(100, 900),
  italic: bool,
  underline: bool,
  rule: obj(
    {
      position: oneOf('below', 'above'),
      color,
      width: num(0, 50),
      style: oneOf('solid', 'dashed', 'dotted'),
    },
    ['position'],
  ),
  smallCaps: oneOf('none', 'small', 'all'),
  letterSpacing: num(-1, 2),
  align: oneOf('left', 'center', 'right', 'justify'),
  marginAbove: num(-20, 50),
  marginBelow: num(-20, 50),
  firstLineIndent: num(-20, 20),
  lineHeight: num(0.5, 5),
  padding: num(0, 20),
  background: color,
  borderTop: bool,
  borderRight: bool,
  borderBottom: bool,
  borderLeft: bool,
  borderColor: color,
  borderWidth: num(0, 50),
  borderRadius: num(0, 200),
});

const elements: Check = (v, p) => {
  const shape: Record<string, Check> = {};
  for (const k of ELEMENT_KEYS) shape[k] = elementStyle;
  return obj(shape)(v, p);
};

const MATERIALS = ['folio', 'folioRoman', 'chapter', 'section', 'doctitle', 'author', 'date'];
const material: Check = (v, p) =>
  typeof v === 'string'
    ? oneOf(...MATERIALS)(v, p)
    : obj({ text: text(200) }, ['text'])(v, p);
const zones = obj({
  inner: list(material, 12),
  center: list(material, 12),
  outer: list(material, 12),
});
const band = obj({ verso: zones, recto: zones });

const SCHEMA: Record<string, Check> = {
  pageSize: oneOf('A3', 'A4', 'A5', 'B5', 'LETTER', 'LEGAL', 'SLIDES_16_9'),
  pageGeometry: obj(
    {
      text: obj(
        { top: mm, bottom: mm, inner: mm, outer: mm, width: mm, height: mm },
        ['top', 'bottom', 'inner', 'outer', 'width', 'height'],
      ),
      running: obj({ inner: mm, outer: mm }, ['inner', 'outer']),
      header: obj({ top: mm }, ['top']),
      footer: obj({ bottom: mm }, ['bottom']),
      sidenote: obj({ gap: mm, width: mm }, ['gap', 'width']),
    },
    ['text', 'running', 'header', 'footer', 'sidenote'],
  ),
  duplex: bool,
  chapterBreak: oneOf('none', 'next-page', 'next-recto'),
  chapter: obj({ drop: num(0, 500) }),
  notes: obj({ position: oneOf('foot', 'side', 'end') }, ['position']),
  numbering: obj(
    {
      on: bool,
      depth: num(0, 6, true),
      chapterFormat: oneOf('numeric', 'chapter'),
      chapterNumeralPt: num(1, 500),
      chapterStyle: oneOf('numeral', 'marginal'),
    },
    ['on', 'depth'],
  ),
  header: text(1000),
  footer: text(1000),
  runningApparatus: obj({ header: band, footer: band }, ['header', 'footer']),
  fonts: obj({ headings: family, body: family, code: family }, ['headings', 'body', 'code']),
  styles: elements,
  mathScale: num(0.2, 5),
  mathFontSet: oneOf('newcm', 'fira', 'stix2', 'asana', 'tex'),
  pageBackground: color,
  coverBackground: color,
  customFonts: list(obj({ name: family, url: fontUrl }, ['name', 'url']), 50),
};

// Every fundamental key has a schema, and nothing else does.
for (const k of FUNDAMENTAL_STYLE_KEYS) {
  if (!SCHEMA[k]) throw new Error(`style-validate: no schema for "${k}"`);
}

/**
 * Validate a style object (the `style` of a style file, of a library entry, or
 * the editor's compiled output). Returns a sanitized copy — known keys only —
 * or the path and reason of the first invalid value.
 */
export function validateStyle(style: unknown): StyleValidation {
  try {
    return { ok: true, style: obj(SCHEMA)(style, 'style') as FundamentalStyle };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, path: e.path, reason: e.reason };
    throw e;
  }
}
