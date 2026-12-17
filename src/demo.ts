/********************************* demo.ts *************************************
 *
 * Purpose: Minimal entry point for the showcase iframe — renders a single
 *   snippet through the paginated preview pipeline (no editor, no storage).
 * How: Parse URL params (`?id`, `?lang`, `?style`), resolve the snippet, then
 *   build + paginate the same DOM subtree the main preview produces.
 *
 *******************************************************************************/

// Minimal entry point for the showcase iframe.
// URL params:
//   ?id=<snippet-id>     (defaults to "playground", which is an empty doc)
//   ?lang=fr|en          (optional; overrides the visitor's UI locale)
//   ?style=<style-key>   (optional; renders under that library style, as a
//                         `document-style:` key would — used by the
//                         "compare styles" showcase segment)
//   ?id=style-preview    the Style page's preview: style and text arrive by
//                         postMessage (see style-preview-frame.ts)
//
// The runtime is intentionally tiny: no toolbar, no editor, no
// storage. We just paginate the snippet through the same Vivliostyle
// pipeline as the main app's preview, so the iframe is a faithful
// render of what the PDF would look like.

// Same `@fontsource` bundle as main.ts so the iframe paints in the
// expected fonts on first frame instead of falling back to the
// system stack.
import '@fontsource/roboto-condensed/400.css';
import '@fontsource/roboto-condensed/500.css';
import '@fontsource/roboto-condensed/400-italic.css';
import '@fontsource/roboto-condensed/500-italic.css';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/roboto-mono/500.css';
import '@fontsource/roboto-mono/400-italic.css';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
// ET Book (vendored @font-face, not on Google): without it the styles set in
// ET Book (Lettre, Article, Rapport, Livre) render in a fallback face, wider,
// and break their lines and pages elsewhere than the app and the CLI.
import './assets/fonts/et-book/et-book.css';

import 'highlight.js/styles/atom-one-light.css';
import '@orlarey/blocks/styles.css';
import '@orlarey/markpage-render/constructs.css';
import './style.css';
import '@orlarey/markpage-render'; // side-effect: registers admonitions / math / etc.

import { registerFallbackFonts } from './fonts';
import { loadSettingsFonts } from './font-loader';
import { initLocale } from './i18n/locale';
import { annotateSourceLines, applyPreviewStyles } from './preview';
import { parseFrontmatter } from '@orlarey/markpage-render';
import { paginate } from './preview-paginated';
import { buildDocumentDom } from './document-render';
import { resolveDocumentSettings } from './style-library';
import {
  findShowcaseEntry,
  HERO_DEMO_ENTRY,
  PLAYGROUND_ENTRY,
} from './showcase-data';
import type { ShowcaseEntry } from './showcase-types';
import { runStylePreviewFrame } from './style-preview-frame';

/**
 * Purpose: Entry — resolve params, build preview DOM, paginate into `#preview-pane`.
 * How: Read URL params, pick the showcase entry, resolve its style.
 */
async function run(): Promise<void> {
  const params = new URLSearchParams(globalThis.location.search);
  const id = params.get('id') ?? 'playground';
  const langOverride = params.get('lang');
  if (langOverride === 'fr' || langOverride === 'en') {
    // Persist before initLocale so the iframe picks up the parent's
    // language. This writes to localStorage but the demo iframe is
    // a same-origin sandbox the visitor never sees, so it's fine.
    localStorage.setItem('markpage:ui-lang', langOverride);
  }
  initLocale();

  document.body.classList.add('demo-frame-body');

  // The Style page's rendered preview: the text and the style come by
  // postMessage (style-preview-frame.ts).
  if (id === 'style-preview') {
    runStylePreviewFrame();
    return;
  }

  // Hero iframe gets a curated rich snippet so the hero looks
  // populated above the fold (cf. showcase.ts). `playground` keeps
  // the empty-canvas slot. Everything else looks up the curated
  // section snippets.
  const resolveEntry = (): ShowcaseEntry => {
    if (id === 'hero') return HERO_DEMO_ENTRY;
    if (id === 'playground') return PLAYGROUND_ENTRY;
    return findShowcaseEntry(id) ?? PLAYGROUND_ENTRY;
  };
  const entry = resolveEntry();

  // The snippet renders under its own `document-style:` (default style when
  // absent) — or under `?style=<key>`, so the same source can be compared under
  // several styles. The base shows no author / organisation / date: the snippet
  // is a feature sample, not someone's document.
  const { meta } = parseFrontmatter(entry.source);
  const styleParam = params.get('style');
  const effectiveSettings = resolveDocumentSettings(
    styleParam ? { ...meta, 'document-style': styleParam } : meta,
  ).settings;

  applyPreviewStyles(effectiveSettings);

  // Fire-and-forget the font loading. paged.js' first render uses
  // whatever's available; once the fonts resolve the next paint
  // picks them up.
  void registerFallbackFonts().catch(() => undefined);
  void loadSettingsFonts(effectiveSettings).catch(() => undefined);

  const previewEl = document.getElementById('preview-pane') as HTMLElement;

  // Build the same DOM subtree as the main preview pipeline, then paginate.
  const { built } = await buildDocumentDom(entry.source, effectiveSettings, {
    beforeHydrate: (b) => annotateSourceLines(b, entry.source),
  });
  await paginate(built, effectiveSettings, previewEl);
}

void run().catch((err: unknown) => {
  console.error('Demo render failed', err);
});
