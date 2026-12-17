/********************************* style-page.ts *****************************
 *
 * Purpose: The Style page (style.html) — STYLE-EDITOR-SPEC, « Sur
 *   markpage.org ». Starts the editor (src/style-editor/) and connects it to
 *   markpage:
 *     - opens the editor on a style of the library (`?from=<key>`: a new style
 *       starting from it; `?edit=<key>`: reopen a user style from its source);
 *     - « Enregistrer dans ma bibliothèque »: compile, validate, store the
 *       compiled style WITH its source (so it can be reopened);
 *     - « Essayer sur mon document »: save, then ask the markpage tab that
 *       opened this page to apply the style (postMessage, same origin) — or,
 *       without one, open markpage with `?apply-style=<key>`;
 *     - the rendered preview (style-page-preview.ts, phase 2);
 *     - the page's language: `?lang=` (the opener's), then the FR/EN switch.
 * How: Same origin as the app, hence the same localStorage library: the app
 *   hears the save through the `storage` event.
 *
 *******************************************************************************/

import archetypeNote from '../archetypes/note.mpstyle-src.json';
import archetypeLettre from '../archetypes/lettre.mpstyle-src.json';
import archetypeArticle from '../archetypes/article.mpstyle-src.json';
import archetypeRapport from '../archetypes/rapport.mpstyle-src.json';
import archetypeLivre from '../archetypes/livre.mpstyle-src.json';
import archetypePresentation from '../archetypes/presentation.mpstyle-src.json';
import { initLocale, onLanguageChange, setLanguage, type Language } from './i18n/locale';
import { ts, tsIn } from './i18n/style-strings';
import { builtinSourceState } from './style-editor/builtins';
import { clone, type EditorSource } from './style-editor/model';
import { startEditor, type EditorApi } from './style-editor/ui';
import {
  findStyle,
  isBuiltinKey,
  loadUserStyles,
  saveUserStyle,
  type NamedStyle,
} from './style-library';
import { validateStyle } from './style-validate';
import { startStylePreview } from './style-page-preview';

const ARCHETYPES: Record<string, EditorSource> = {
  note: archetypeNote as unknown as EditorSource,
  lettre: archetypeLettre as unknown as EditorSource,
  article: archetypeArticle as unknown as EditorSource,
  rapport: archetypeRapport as unknown as EditorSource,
  livre: archetypeLivre as unknown as EditorSource,
  presentation: archetypePresentation as unknown as EditorSource,
};

// The language: the opener's (`?lang=`), else the visitor's.
initLocale();
{
  const lang = new URLSearchParams(location.search).get('lang');
  if (lang === 'fr' || lang === 'en') setLanguage(lang);
}

const ed: EditorApi = startEditor(Object.entries(ARCHETYPES).map(([key, source]) => ({ key, source })));
// For the end-to-end tests (and the console): the editor's state and functions.
(globalThis as unknown as { markpageStyleEditor: EditorApi }).markpageStyleEditor = ed;
const status = document.getElementById('libStatus');

function show(message: string, error = false): void {
  if (!status) return;
  status.textContent = message;
  status.style.color = error ? '#b42318' : '';
}

/** The key under which the current state will be saved. */
let editingKey: string | null = null;

/** The editor state of a built-in style: its archetype's source at its format. */
function builtinState(style: NamedStyle): ReturnType<typeof builtinSourceState> {
  return builtinSourceState(style.key, ARCHETYPES);
}

/** Load the editor from the URL: `?edit=<key>` or `?from=<key>`. */
function loadFromUrl(): void {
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
      show(ts('lib.opened', { name: entry.name }));
    } else {
      show(ts('lib.no-source', { key: edit }), true);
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
      show(ts('lib.no-source-default', { name: style.name }), true);
      return;
    }
    ed.applySourceState(clone(state));
    ed.S.meta = { name: ts('lib.copy', { name: style.name }), author: '', version: '1.0', date: '' };
    ed.applySourceState({});
    show(ts('lib.new-from', { name: style.name }));
  }
}

/**
 * Compile the editor state, validate it, and store it in the library with its
 * source. Returns the stored entry, or null (refused or cancelled).
 */
function saveToLibrary(): NamedStyle | null {
  let name = ed.S.meta.name.trim() || ts('lib.default-name');
  let key = ed.slug(name);
  // A built-in style is never replaced: propose a copy under another name.
  while (isBuiltinKey(key) || (key !== editingKey && loadUserStyles().some((s) => s.key === key))) {
    const builtin = isBuiltinKey(key);
    const asked = globalThis.prompt(
      builtin
        ? ts('lib.builtin-name', { name })
        : ts('lib.exists', { name }),
      builtin ? ts('lib.copy', { name }) : name,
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
    show(ts('lib.refused', { path: v.path, reason: v.reason }), true);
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
  show(ts('lib.saved', { name: entry.name }));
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
    show(ts('lib.applied', { name: entry.name }));
    (globalThis.opener as Window | null)?.focus();
    return;
  }
  const url = new URL('./', location.href);
  url.searchParams.set('apply-style', entry.key);
  globalThis.open(url.toString(), '_blank');
}

/** A fresh editor (no `?from`, no `?edit`) speaks the page's language. */
function localiseDefaults(): void {
  ed.applySourceState({
    customText: ts('mat.default-text'),
    meta: { ...ed.S.meta, name: ts('lib.default-name') },
  });
}

const q = new URLSearchParams(location.search);
if (q.get('edit') || q.get('from')) loadFromUrl();
else localiseDefaults();
startStylePreview(ed);
document.getElementById('saveLib')?.addEventListener('click', () => void saveToLibrary());
document.getElementById('tryDoc')?.addEventListener('click', () => void tryOnDocument());

// The FR/EN switch: the page's texts follow at once, nothing is reloaded.
const langSwitch = document.getElementById('langSwitch');
const syncSwitch = (): void => {
  for (const b of langSwitch?.querySelectorAll<HTMLElement>('button[data-lang]') ?? []) {
    b.classList.toggle('on', b.dataset.lang === document.documentElement.lang);
  }
};
langSwitch?.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-lang]');
  if (b) setLanguage(b.dataset.lang as Language);
});
onLanguageChange(() => {
  // A default name or running text, untouched, follows the language.
  const other = (k: 'lib.default-name' | 'mat.default-text'): string[] =>
    (['fr', 'en'] as const).map((l) => tsIn(l, k));
  if (other('lib.default-name').includes(ed.S.meta.name)) ed.S.meta.name = ts('lib.default-name');
  if (other('mat.default-text').includes(ed.S.customText)) ed.S.customText = ts('mat.default-text');
  ed.applySourceState({});
  ed.relabel();
  syncSwitch();
});
syncSwitch();
