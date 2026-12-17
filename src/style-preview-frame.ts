/*************************** style-preview-frame.ts ****************************
 *
 * Purpose: The rendered preview of the Style page (STYLE-EDITOR-SPEC, « Sur
 *   markpage.org », phase 2): demo.html?id=style-preview renders a Markdown
 *   text under a compiled style that is NOT in the library — the style being
 *   edited — through the same pipeline as the app (buildDocumentDom, then
 *   paginate: Vivliostyle), so what the Style page shows is what the text
 *   editor and the CLI produce.
 * How: The parent page (same origin only) posts
 *     { type: 'markpage:style-preview', id, style, md }
 *   and gets back { type: 'markpage:style-preview-done', id, ok, pages, error? }.
 *   The style is validated first. One render at a time: a request that arrives
 *   during a render replaces any request still waiting, so only the latest is
 *   rendered next. The new pages are laid out in a hidden buffer and swapped
 *   in at the end: the previous render stays on screen meanwhile.
 *
 *******************************************************************************/

import { parseFrontmatter } from '@orlarey/markpage-render';
import { applyPageFills, buildDocumentDom } from './document-render';
import { loadSettingsFonts } from './font-loader';
import { registerFallbackFonts } from './fonts';
import { applyPreviewStyles } from './preview';
import { paginate } from './preview-paginated';
import type { FundamentalStyle } from './settings';
import { resolveSettingsWithStyle } from './style-library';
import { validateStyle } from './style-validate';

interface PreviewRequest {
  id: number;
  style: unknown;
  md: string;
}

export interface PreviewDone {
  type: 'markpage:style-preview-done';
  id: number;
  ok: boolean;
  pages: number;
  error?: string;
}

/** Space kept around the pages when fitting them to the frame's width (px). */
const FIT_GUTTER = 24;

export function runStylePreviewFrame(): void {
  document.body.classList.add('style-preview-body');
  const pane = document.getElementById('preview-pane') as HTMLElement;
  let duplex = false;
  let busy = false;
  let waiting: PreviewRequest | null = null;

  void registerFallbackFonts().catch(() => undefined);

  /** Fit the pages (a spread in duplex) to the frame's width. */
  const fit = (): void => {
    const page = pane.querySelector<HTMLElement>('.pagedjs_page');
    if (!page || pane.clientWidth === 0) return;
    pane.style.setProperty('--mp-fit-zoom', '1');
    const natural = page.getBoundingClientRect().width * (duplex ? 2 : 1);
    if (natural > 0) {
      pane.style.setProperty('--mp-fit-zoom', String((pane.clientWidth - FIT_GUTTER) / natural));
    }
  };
  globalThis.addEventListener('resize', fit);

  const reply = (done: Omit<PreviewDone, 'type'>): void => {
    globalThis.parent.postMessage({ type: 'markpage:style-preview-done', ...done }, location.origin);
  };

  const render = async (req: PreviewRequest): Promise<void> => {
    const v = validateStyle(req.style);
    if (!v.ok) {
      reply({ id: req.id, ok: false, pages: 0, error: `${v.path} — ${v.reason}` });
      return;
    }
    const { meta } = parseFrontmatter(req.md);
    const settings = resolveSettingsWithStyle(meta, v.style as FundamentalStyle);
    void loadSettingsFonts(settings).catch(() => undefined);
    const { built } = await buildDocumentDom(req.md, settings);
    // Laid out out of sight, inside the pane (its scoped CSS applies), while
    // the previous pages stay visible.
    const buffer = document.createElement('div');
    buffer.style.cssText =
      'position: absolute; top: 0; left: 0; width: 100%; visibility: hidden; pointer-events: none;';
    // At natural size: the engine breaks lines and pages at the zoom it lays
    // out at, and the pages must break where the CLI's do (zoom 1).
    buffer.style.setProperty('--mp-fit-zoom', '1');
    pane.appendChild(buffer);
    try {
      await paginate(built, settings, buffer);
    } catch (err) {
      buffer.remove();
      throw err;
    }
    const pages = buffer.querySelectorAll('.pagedjs_page').length;
    applyPreviewStyles(settings);
    applyPageFills(pane, settings);
    duplex = settings.duplex;
    pane.classList.toggle('duplex', duplex);
    pane.replaceChildren(...buffer.childNodes);
    fit();
    reply({ id: req.id, ok: true, pages });
  };

  const pump = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      while (waiting) {
        const req = waiting;
        waiting = null;
        try {
          await render(req);
        } catch (err) {
          console.error('[markpage] style preview failed', err);
          reply({ id: req.id, ok: false, pages: 0, error: String(err) });
        }
      }
    } finally {
      busy = false;
    }
  };

  globalThis.addEventListener('message', (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== globalThis.parent) return;
    const d = e.data as { type?: unknown; id?: unknown; style?: unknown; md?: unknown } | null;
    if (!d || d.type !== 'markpage:style-preview') return;
    if (typeof d.id !== 'number' || typeof d.md !== 'string') return;
    waiting = { id: d.id, style: d.style, md: d.md };
    void pump();
  });

  globalThis.parent.postMessage({ type: 'markpage:style-preview-ready' }, location.origin);
}
