/********************************* style-page.ts *****************************
 *
 * Purpose: The library bridge of the Style page (style.html) — STYLE-EDITOR-SPEC,
 *   « Sur markpage.org », phase 1. The editor itself is the classic script of
 *   style.html (the former prototype); this module connects it to markpage:
 *     - opens the editor on a style of the library (`?from=<key>`: a new style
 *       starting from it; `?edit=<key>`: reopen a user style from its source);
 *     - « Enregistrer dans ma bibliothèque »: compile, validate, store the
 *       compiled style WITH its source (so it can be reopened);
 *     - « Essayer sur mon document »: save, then ask the markpage tab that
 *       opened this page to apply the style (postMessage, same origin) — or,
 *       without one, open markpage with `?apply-style=<key>`;
 *     - the rendered preview (style-page-preview.ts, phase 2).
 * How: Same origin as the app, hence the same localStorage library: the app
 *   hears the save through the `storage` event. The editor's state and
 *   functions come from `window.markpageStyleEditor` (set by style.html).
 *
 *******************************************************************************/

import archetypeNote from '../archetypes/note.mpstyle-src.json';
import archetypeLettre from '../archetypes/lettre.mpstyle-src.json';
import archetypeArticle from '../archetypes/article.mpstyle-src.json';
import archetypeRapport from '../archetypes/rapport.mpstyle-src.json';
import archetypeLivre from '../archetypes/livre.mpstyle-src.json';
import archetypePresentation from '../archetypes/presentation.mpstyle-src.json';
import {
  findStyle,
  isBuiltinKey,
  loadUserStyles,
  saveUserStyle,
  type NamedStyle,
} from './style-library';
import { validateStyle } from './style-validate';
import { startStylePreview } from './style-page-preview';

/** What style.html exposes (its classic script's state and functions). */
interface EditorApi {
  S: EditorState;
  compileStyle(): Record<string, unknown>;
  applySourceState(state: unknown): void;
  canon1_9(): unknown;
  slug(name: string): string;
  renderArtefact(): void;
}
interface EditorState {
  meta: { name: string; author: string; version: string; date: string };
  pageFormat: string;
  geo: unknown;
  [k: string]: unknown;
}
interface EditorSource {
  'markpage-style-src': number;
  meta?: unknown;
  state: EditorState;
}

const ARCHETYPES: Record<string, EditorSource> = {
  note: archetypeNote as unknown as EditorSource,
  lettre: archetypeLettre as unknown as EditorSource,
  article: archetypeArticle as unknown as EditorSource,
  rapport: archetypeRapport as unknown as EditorSource,
  livre: archetypeLivre as unknown as EditorSource,
  presentation: archetypePresentation as unknown as EditorSource,
};

/** Built-in key suffix → the editor's page format. */
const FORMATS: Record<string, string> = { a4: 'A4', letter: 'Letter', '16x9': '16:9' };

const fr = (new URLSearchParams(location.search).get('lang') ?? document.documentElement.lang) !== 'en';
const say = (f: string, e: string): string => (fr ? f : e);

const ed = (globalThis as unknown as { markpageStyleEditor?: EditorApi }).markpageStyleEditor;
const status = document.getElementById('libStatus');

function show(message: string, error = false): void {
  if (!status) return;
  status.textContent = message;
  status.style.color = error ? '#b42318' : '';
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The key under which the current state will be saved. */
let editingKey: string | null = null;

/**
 * The editor state of a built-in style: its archetype's source at the style's
 * page format. A canon-derived archetype has its geometry re-baked for the
 * format (as build:styles does); a hand-tuned one keeps its own.
 */
function builtinState(style: NamedStyle): EditorState | null {
  const m = /^([a-z]+)-([a-z0-9]+)$/.exec(style.key);
  const source = m ? ARCHETYPES[m[1]!] : undefined;
  const format = m ? FORMATS[m[2]!] : undefined;
  if (!ed || !source || !format) return null;
  const state = clone(source.state);
  if (state.pageFormat !== format) {
    // Is the archetype's geometry the canon of its own format? Then re-bake it.
    ed.applySourceState(clone(source.state));
    const canonical = JSON.stringify(ed.canon1_9()) === JSON.stringify(source.state.geo);
    state.pageFormat = format;
    if (canonical) {
      ed.applySourceState({ pageFormat: format });
      state.geo = ed.canon1_9();
    }
  }
  return state;
}

/** Load the editor from the URL: `?edit=<key>` or `?from=<key>`. */
function loadFromUrl(): void {
  if (!ed) return;
  const q = new URLSearchParams(location.search);
  const edit = q.get('edit');
  const from = q.get('from');
  if (edit) {
    const entry = loadUserStyles().find((s) => s.key === edit);
    const source = entry?.source as EditorSource | undefined;
    if (entry && source?.state) {
      ed.applySourceState(clone(source.state));
      ed.S.meta = { ...ed.S.meta, name: entry.name };
      ed.applySourceState({});
      editingKey = entry.key;
      show(say(`« ${entry.name} » ouvert pour modification.`, `“${entry.name}” opened for editing.`));
    } else {
      show(say(`Le style « ${edit} » n'a pas de source : il ne se modifie pas.`, `The style “${edit}” has no source: it cannot be edited.`), true);
    }
    return;
  }
  if (from) {
    const style = findStyle(from);
    if (!style) return;
    const user = loadUserStyles().find((s) => s.key === style.key);
    const state = user
      ? ((user.source as EditorSource | undefined)?.state ?? null)
      : builtinState(style);
    if (!state) {
      show(say(`Le style « ${style.name} » n'a pas de source : départ du style par défaut.`, `The style “${style.name}” has no source: starting from the default style.`), true);
      return;
    }
    ed.applySourceState(clone(state));
    ed.S.meta = { name: say(`${style.name} (copie)`, `${style.name} (copy)`), author: '', version: '1.0', date: '' };
    ed.applySourceState({});
    show(say(`Nouveau style, à partir de « ${style.name} ».`, `New style, from “${style.name}”.`));
  }
}

/**
 * Compile the editor state, validate it, and store it in the library with its
 * source. Returns the stored entry, or null (refused or cancelled).
 */
function saveToLibrary(): NamedStyle | null {
  if (!ed) return null;
  let name = ed.S.meta.name.trim() || say('Mon style', 'My style');
  let key = ed.slug(name);
  // A built-in style is never replaced: propose a copy under another name.
  while (isBuiltinKey(key) || (key !== editingKey && loadUserStyles().some((s) => s.key === key))) {
    const builtin = isBuiltinKey(key);
    const asked = globalThis.prompt(
      builtin
        ? say(`« ${name} » est le nom d'un style fourni par markpage. Nom du nouveau style :`, `“${name}” names a built-in style. Name of the new style:`)
        : say(`Un style « ${name} » existe déjà. Le remplacer ? Sinon, donnez un autre nom :`, `A style “${name}” already exists. Replace it? Otherwise, give another name:`),
      builtin ? say(`${name} (copie)`, `${name} (copy)`) : name,
    );
    if (asked === null) return null;
    const next = asked.trim();
    if (!next) return null;
    if (!builtin && next === name) {
      editingKey = key; // the user confirmed the replacement
      break;
    }
    name = next;
    key = ed.slug(name);
  }
  const compiled = ed.compileStyle();
  const v = validateStyle(compiled);
  if (!v.ok) {
    show(say(`Style refusé : ${v.path} — ${v.reason}`, `Style refused: ${v.path} — ${v.reason}`), true);
    return null;
  }
  ed.S.meta.name = name;
  const m = ed.S.meta;
  const meta = {
    ...(m.author ? { author: m.author } : {}),
    ...(m.version ? { version: m.version } : {}),
    ...(m.date ? { date: m.date } : {}),
  };
  const entry = saveUserStyle({
    key,
    name,
    style: v.style,
    ...(Object.keys(meta).length ? { meta } : {}),
    source: { 'markpage-style-src': 1, meta: { ...m }, state: clone(ed.S) },
  });
  editingKey = entry.key;
  ed.applySourceState({}); // reflect the final name in the header
  show(say(`Enregistré dans la bibliothèque : « ${entry.name} ».`, `Saved to the library: “${entry.name}”.`));
  return entry;
}

/** Ask the opener (a markpage tab) to apply `key`; false if no answer. */
function applyInOpener(key: string): Promise<boolean> {
  const opener = globalThis.opener as Window | null;
  if (!opener || opener.closed) return Promise.resolve(false);
  const id = Math.random().toString(36).slice(2);
  return new Promise((resolve) => {
    const done = (ok: boolean): void => {
      globalThis.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve(ok);
    };
    const onMessage = (e: MessageEvent): void => {
      const d = e.data as { type?: unknown; id?: unknown; ok?: unknown } | null;
      if (e.origin !== location.origin || !d || d.type !== 'markpage:apply-style-done' || d.id !== id) return;
      done(d.ok === true);
    };
    const timer = setTimeout(() => done(false), 1500);
    globalThis.addEventListener('message', onMessage);
    try {
      opener.postMessage({ type: 'markpage:apply-style', key, id }, location.origin);
    } catch {
      done(false);
    }
  });
}

async function tryOnDocument(): Promise<void> {
  const entry = saveToLibrary();
  if (!entry) return;
  if (await applyInOpener(entry.key)) {
    show(say(`« ${entry.name} » appliqué au document ouvert dans markpage.`, `“${entry.name}” applied to the document open in markpage.`));
    (globalThis.opener as Window | null)?.focus();
    return;
  }
  const url = new URL('./', location.href);
  url.searchParams.set('apply-style', entry.key);
  globalThis.open(url.toString(), '_blank');
}

if (ed) {
  loadFromUrl();
  startStylePreview(ed, fr);
  document.getElementById('saveLib')?.addEventListener('click', () => void saveToLibrary());
  document.getElementById('tryDoc')?.addEventListener('click', () => void tryOnDocument());
} else {
  show('markpage: style editor not found', true);
}
