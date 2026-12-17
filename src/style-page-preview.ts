/**************************** style-page-preview.ts ****************************
 *
 * Purpose: The rendered preview of the Style page (STYLE-EDITOR-SPEC, « Sur
 *   markpage.org », phase 2). The right-hand panel shows a document RENDERED
 *   BY MARKPAGE under the style being edited — the sample document (French or
 *   English), or the document open in the markpage tab that opened this page —
 *   instead of the editor's schematic drawing, which stays as the « Schéma »
 *   view.
 * How: An iframe on demo.html?id=style-preview (style-preview-frame.ts). Each
 *   change of the editor's state (the `markpage-style-change` event that
 *   style.html's renderArtefact fires) schedules a render 300 ms after the
 *   last change; the compiled style and the text go to the frame by
 *   postMessage, unless they equal those of the last render. The frame keeps
 *   the previous pages on screen until the new ones are laid out.
 *   « Mon document » asks the opener for its text (`markpage:get-document`) at
 *   each render, and again when this page gets the focus back.
 *
 *******************************************************************************/

import sampleFr from './assets/style-sample/temoin-fr.md?raw';
import sampleEn from './assets/style-sample/temoin-en.md?raw';
import type { PreviewDone } from './style-preview-frame';

/** What the preview needs from style.html's editor. */
export interface PreviewEditor {
  compileStyle(): Record<string, unknown>;
  renderArtefact(): void;
}

/** The pause after the last change before rendering (ms). */
export const PREVIEW_DEBOUNCE_MS = 300;
/** How long to wait for the opener's document (ms). */
const DOCUMENT_TIMEOUT_MS = 1500;

export function startStylePreview(ed: PreviewEditor, fr: boolean): void {
  const say = (f: string, e: string): string => (fr ? f : e);
  const panel = document.getElementById('preview');
  const frame = document.getElementById('prender') as HTMLIFrameElement | null;
  const select = document.getElementById('psource') as HTMLSelectElement | null;
  const status = document.getElementById('pstatus');
  const modes = document.getElementById('pmode');
  if (!panel || !frame || !select || !status || !modes) return;

  const sample = fr ? sampleFr : sampleEn;
  let ready = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let nextId = 0;
  let lastSent = '';
  let lastDone = 0;

  const show = (text: string, error = false): void => {
    status.textContent = text;
    status.classList.toggle('err', error);
  };

  const opener = (): Window | null => {
    const o = globalThis.opener as Window | null;
    return o && !o.closed ? o : null;
  };

  /** The opener's current text, or null (no opener, or no answer). */
  const fetchDocument = (): Promise<string | null> => {
    const o = opener();
    if (!o) return Promise.resolve(null);
    const id = Math.random().toString(36).slice(2);
    return new Promise((resolve) => {
      const done = (md: string | null): void => {
        globalThis.removeEventListener('message', onMessage);
        clearTimeout(t);
        resolve(md);
      };
      const onMessage = (e: MessageEvent): void => {
        const d = e.data as { type?: unknown; id?: unknown; md?: unknown } | null;
        if (e.origin !== location.origin || !d || d.type !== 'markpage:document' || d.id !== id) return;
        done(typeof d.md === 'string' ? d.md : null);
      };
      const t = setTimeout(() => done(null), DOCUMENT_TIMEOUT_MS);
      globalThis.addEventListener('message', onMessage);
      try {
        o.postMessage({ type: 'markpage:get-document', id }, location.origin);
      } catch {
        done(null);
      }
    });
  };

  const rendering = (): boolean => panel.classList.contains('mode-render');

  const render = async (): Promise<void> => {
    if (!ready || !rendering() || !frame.contentWindow) return;
    let md = sample;
    if (select.value === 'doc') {
      const doc = await fetchDocument();
      if (doc === null) {
        select.value = 'sample';
        show(say('Document introuvable : le témoin à la place.', 'Document not found: the sample instead.'), true);
      } else {
        md = doc;
      }
    }
    const style = ed.compileStyle();
    const key = JSON.stringify([style, md]);
    if (key === lastSent) return;
    lastSent = key;
    nextId += 1;
    show(say('Rendu…', 'Rendering…'));
    frame.contentWindow.postMessage({ type: 'markpage:style-preview', id: nextId, style, md }, location.origin);
  };

  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => void render(), PREVIEW_DEBOUNCE_MS);
  };

  globalThis.addEventListener('message', (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    const d = e.data as (Omit<Partial<PreviewDone>, 'type'> & { type?: unknown }) | null;
    if (!d) return;
    if (d.type === 'markpage:style-preview-ready') {
      ready = true;
      lastSent = '';
      void render();
      return;
    }
    if (d.type !== 'markpage:style-preview-done' || typeof d.id !== 'number' || d.id < lastDone) return;
    lastDone = d.id;
    if (d.id !== nextId) return; // a newer render is on its way
    if (d.ok) show(say(`${d.pages} page${d.pages === 1 ? '' : 's'}`, `${d.pages} page${d.pages === 1 ? '' : 's'}`));
    else show(say(`Rendu impossible : ${d.error ?? ''}`, `Cannot render: ${d.error ?? ''}`), true);
  });

  // « Mon document » is offered only with a markpage tab as opener.
  const docOption = select.querySelector<HTMLOptionElement>('option[value="doc"]');
  if (docOption) {
    docOption.disabled = !opener();
    docOption.textContent = say('Mon document', 'My document');
  }
  const sampleOption = select.querySelector<HTMLOptionElement>('option[value="sample"]');
  if (sampleOption) sampleOption.textContent = say('Document témoin', 'Sample document');
  select.addEventListener('change', () => void render());
  // Back from the text editor: its document may have changed.
  globalThis.addEventListener('focus', () => {
    if (select.value === 'doc') void render();
  });

  modes.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-mode]');
    if (!b) return;
    const mode = b.dataset.mode === 'schema' ? 'schema' : 'render';
    panel.classList.toggle('mode-render', mode === 'render');
    panel.classList.toggle('mode-schema', mode === 'schema');
    for (const x of modes.querySelectorAll('button')) x.classList.toggle('on', x === b);
    if (mode === 'schema') ed.renderArtefact(); // sized while hidden: redraw
    else void render();
  });

  globalThis.addEventListener('markpage-style-change', schedule);

  const src = new URL('demo.html', location.href);
  src.search = '';
  src.searchParams.set('id', 'style-preview');
  // No `lang`: demo.ts would pin it as the site's UI language. The frame
  // keeps the visitor's, as the text editor does; the sample's own language
  // comes from its front matter.
  frame.src = src.toString();
}
