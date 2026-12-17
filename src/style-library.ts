/******************************** style-library.ts ***************************
 *
 * The named-style LIBRARY (docs/FUNDAMENTAL-SETTINGS.md — "document-style" model).
 *
 * A document references a style by NAME (`document-style:` front-matter key); the
 * complete fundamental style lives here, never in the document. The library is:
 *   - a small set of hard-coded, polished BUILT-IN styles, plus
 *   - the user's own styles, imported from a style file and kept in localStorage.
 *
 * Sharing a `.md` that references an unknown style falls back to a default —
 * a deliberate trade-off (simplicity over self-containment): the style is NOT
 * embedded in the document.
 *
 *****************************************************************************/

import builtinData from './assets/builtin-styles.json';
import type { Frontmatter } from '@orlarey/markpage-render';
import {
  applyFundamentalStyle,
  applyLanguageOverride,
  DEFAULT_SETTINGS,
  type FundamentalStyle,
  type PdfSettings,
} from './settings';
import { validateStyle } from './style-validate';

/**
 * Distribution metadata ABOUT a style (not part of the rendered style itself).
 * Authored in the style editor; carried through the style file so attribution
 * survives even when only the compiled `.mpstyle.json` circulates.
 */
export interface StyleMeta {
  author?: string;
  version?: string;
  date?: string;
}

export interface NamedStyle {
  /** Stable slug used in `document-style:` and as the library key. */
  key: string;
  /** Human-readable name shown in the Style menu. */
  name: string;
  /** The complete fundamental style (FUNDAMENTAL_STYLE_KEYS), metadata excluded. */
  style: FundamentalStyle;
  /** Optional distribution metadata (author / version / date). */
  meta?: StyleMeta;
  /**
   * The style editor's SOURCE (`{ "markpage-style-src": 1, meta, state }`), kept
   * beside the compiled style when the entry was made in the Style page, so it
   * can be reopened there (« Modifier ce style… »). Never exported in a style
   * file: one distributes the compiled artefact and keeps the source.
   */
  source?: unknown;
}

export const BUILTIN_STYLES: NamedStyle[] = builtinData as NamedStyle[];

/** The default style applied when a document names no style (or an unknown one). */
export const DEFAULT_STYLE_KEY = 'note-a4';

const USER_KEY = 'markpage:style-library';

/** The localStorage key of the user's library — shared by the app and the
 *  Style page (same origin), which listen for its `storage` event. */
export const USER_STYLES_STORAGE_KEY = USER_KEY;

/**
 * Load the user's styles from localStorage (tolerant). Every entry is
 * validated: one that fails (an old or tampered entry) is dropped, with a
 * console warning, rather than written into the page's CSS.
 */
export function loadUserStyles(): NamedStyle[] {
  let arr: unknown;
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return [];
    arr = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const out: NamedStyle[] = [];
  for (const e of arr) {
    const checked = checkEntry(e);
    if ('entry' in checked) out.push(checked.entry);
    else console.warn(`markpage: style ignored — ${checked.error}`);
  }
  return out;
}

/** A library key: a slug (no `/`, which names a store style). */
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

/** Validate a library entry's identity and style; sanitize the style. */
function checkEntry(e: unknown): { entry: NamedStyle } | { error: string } {
  if (!e || typeof e !== 'object') return { error: 'not an object' };
  const o = e as Record<string, unknown>;
  // eslint-disable-next-line no-control-regex
  const plain = (v: unknown, max: number) => typeof v === 'string' && v.trim() !== '' && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
  if (!plain(o.name, 120)) return { error: 'invalid name' };
  if (typeof o.key !== 'string' || !KEY.test(o.key)) return { error: `invalid key in "${String(o.name)}"` };
  const v = validateStyle(o.style);
  if (!v.ok) return { error: `"${String(o.name)}": ${v.path} — ${v.reason}` };
  const entry: NamedStyle = { key: o.key, name: o.name as string, style: v.style };
  if (o.meta && typeof o.meta === 'object') entry.meta = o.meta as StyleMeta;
  if (o.source !== undefined) entry.source = o.source;
  return { entry };
}

function saveUserStyles(list: NamedStyle[]): void {
  localStorage.setItem(USER_KEY, JSON.stringify(list));
}

/**
 * Add (or replace, by key) a user style. Returns the stored entry, its style
 * validated and sanitized. Throws on an invalid entry: nothing is stored.
 */
export function saveUserStyle(entry: NamedStyle): NamedStyle {
  const checked = checkEntry(entry);
  if ('error' in checked) throw new Error(checked.error);
  const list = loadUserStyles().filter((s) => s.key !== entry.key);
  list.push(checked.entry);
  saveUserStyles(list);
  return checked.entry;
}

/** True when `key` names a built-in style (which a saved style never replaces
 *  from the Style page — STYLE-EDITOR-SPEC, « La source dans la bibliothèque »). */
export function isBuiltinKey(key: string): boolean {
  const k = key.trim().toLowerCase();
  return BUILTIN_STYLES.some((s) => s.key.toLowerCase() === k);
}

/** Remove a user style by key (built-ins are untouched). */
export function deleteUserStyle(key: string): void {
  saveUserStyles(loadUserStyles().filter((s) => s.key !== key));
}

/** All styles, user first (a user style may shadow a built-in of the same key). */
export function allStyles(): NamedStyle[] {
  const user = loadUserStyles();
  const seen = new Set(user.map((s) => s.key));
  return [...user, ...BUILTIN_STYLES.filter((s) => !seen.has(s.key))];
}

/** Case-insensitive, slug-tolerant name → NamedStyle lookup. */
export function findStyle(name: string): NamedStyle | null {
  const norm = name.trim().toLowerCase();
  return (
    allStyles().find(
      (s) => s.key.toLowerCase() === norm || s.name.toLowerCase() === norm,
    ) ?? null
  );
}

/**
 * The style a document is actually rendered with: the one its
 * `document-style` names, else — none named, or an unknown one — the default.
 * What the Style menu shows as checked (see resolveDocumentSettings).
 */
export function appliedStyle(name: string | undefined): NamedStyle | null {
  return (name?.trim() ? findStyle(name) : null) ?? findStyle(DEFAULT_STYLE_KEY);
}

/**
 * Apply the named style over `base`, returning resolved settings. Unknown name →
 * `base` unchanged and `{ found: false }` so the caller can warn. An empty/absent
 * name is not an error (found: false, base unchanged).
 */
export function applyNamedStyle(
  name: string | undefined,
  base: PdfSettings,
): { settings: PdfSettings; found: boolean; resolvedName?: string } {
  if (!name || !name.trim()) return { settings: base, found: false };
  const hit = findStyle(name);
  if (!hit) return { settings: base, found: false };
  return {
    settings: applyFundamentalStyle(base, hit.style),
    found: true,
    resolvedName: hit.name,
  };
}

/**
 * Purpose: The ONE settings resolution for a document — every render path
 *   (preview, print, demo) goes through it. A document overrides nothing: its
 *   look is its named style, or the default style when it names none (or an
 *   unknown one). Only content-level fields come from the front-matter.
 * How: apply `document-style` (fallback DEFAULT_STYLE_KEY) over `base`, then
 *   the language override, then fold the front-matter author into the settings
 *   so the running apparatus's `author` material names the DOCUMENT author.
 *   `unknownStyle` carries a named-but-missing style so the caller can warn.
 */
export function resolveDocumentSettings(
  meta: Pick<Frontmatter, 'document-style' | 'language' | 'author'>,
  base: PdfSettings = DEFAULT_SETTINGS,
): { settings: PdfSettings; unknownStyle?: string } {
  const name = (meta['document-style'] ?? '').trim();
  const named = name ? applyNamedStyle(name, base) : null;
  const settings = named?.found
    ? named.settings
    : applyNamedStyle(DEFAULT_STYLE_KEY, base).settings;
  const done = applyDocumentMeta(settings, meta);
  return named && !named.found ? { settings: done, unknownStyle: name } : { settings: done };
}

/** The per-document overrides that follow the style: language, author. */
function applyDocumentMeta(
  settings: PdfSettings,
  meta: Pick<Frontmatter, 'language' | 'author'>,
): PdfSettings {
  let out = applyLanguageOverride(settings, meta.language);
  if (meta.author !== undefined) {
    out = { ...out, author: { ...out.author, text: meta.author } };
  }
  return out;
}

/**
 * Purpose: The settings a document is rendered with under a GIVEN style (one
 *   not in the library: the Style page's preview of the style being edited).
 * How: As resolveDocumentSettings, the style taking the place of the one the
 *   document names; the caller has validated it (validateStyle).
 */
export function resolveSettingsWithStyle(
  meta: Pick<Frontmatter, 'language' | 'author'>,
  style: FundamentalStyle,
  base: PdfSettings = DEFAULT_SETTINGS,
): PdfSettings {
  return applyDocumentMeta(applyFundamentalStyle(base, style), meta);
}

// ── Style file interchange (import / export a single named style) ──────────
// A style file is JSON: { "markpage-style-file": 1, "name", "key",
//   ["author"], ["version"], ["date"], "style" }. The metadata keys sit at the
// wrapper top level (matching the editor's compiled output) and are optional.

const FILE_MARKER = 'markpage-style-file';

export function serializeStyleFile(entry: NamedStyle): string {
  const m = entry.meta ?? {};
  return JSON.stringify(
    {
      [FILE_MARKER]: 1,
      name: entry.name,
      key: entry.key,
      ...(m.author ? { author: m.author } : {}),
      ...(m.version ? { version: m.version } : {}),
      ...(m.date ? { date: m.date } : {}),
      style: entry.style,
    },
    null,
    2,
  );
}

/** Parse a style file. Returns null if it isn't a style file, or if its style
 *  fails validation (see readStyleFile for the reason). */
export function parseStyleFile(text: string): NamedStyle | null {
  const r = readStyleFile(text);
  return 'entry' in r ? r.entry : null;
}

/**
 * Parse and validate a style file: the entry, or why it is refused — not a
 * style file at all (`path` absent), or the path of the first invalid value.
 */
export function readStyleFile(
  text: string,
): { entry: NamedStyle } | { error: 'not-a-style' } | { error: 'invalid'; path: string; reason: string } {
  const entry = parseStyleFileShape(text);
  if (!entry) return { error: 'not-a-style' };
  const v = validateStyle(entry.style);
  if (!v.ok) return { error: 'invalid', path: v.path, reason: v.reason };
  return { entry: { ...entry, style: v.style } };
}

/** The file's shape only: marker-free tolerant read of name / key / meta / style. */
function parseStyleFileShape(text: string): NamedStyle | null {
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    if (!o || typeof o !== 'object') return null;
    const style = o.style;
    const name = typeof o.name === 'string' && o.name.trim() ? o.name.slice(0, 120) : undefined;
    if (!style || typeof style !== 'object' || !name) return null;
    const key =
      typeof o.key === 'string' && KEY.test(o.key)
        ? o.key
        : slugify(name);
    const str = (v: unknown) =>
      typeof v === 'string' && v.trim() ? v : undefined;
    const meta: StyleMeta = {
      author: str(o.author),
      version: str(o.version),
      date: str(o.date),
    };
    const hasMeta = meta.author || meta.version || meta.date;
    return {
      key,
      name,
      style: style as FundamentalStyle,
      ...(hasMeta ? { meta } : {}),
    };
  } catch {
    return null;
  }
}

export function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip combining diacritics
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
