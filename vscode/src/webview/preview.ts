// preview.ts — runs inside the webview. Renders the document with the SAME
// pipeline as the markpage app (src/document-render.ts): the named style (or
// the default style) resolved from `document-style:`, the shared DOM build
// (Markdown → HTML, MathJax, Mermaid, mosaic), then either the continuous sheet
// or Vivliostyle pages. The webview owns only its chrome: zoom, scroll-sync,
// the floating toolbar and the HTML export.
//
// Scroll-sync: every top-level block is tagged with its source line (data-line)
// so the host can scroll the preview to the editor's position and vice versa.

// Same bundled faces as the app (main.ts) so the preview paints in the style's
// fonts on first frame; Google-hosted families load on demand (font-loader).
import '@fontsource/roboto-condensed/400.css';
import '@fontsource/roboto-condensed/500.css';
import '@fontsource/roboto-condensed/400-italic.css';
import '@fontsource/roboto-condensed/500-italic.css';
import '@fontsource/roboto-mono/400.css';
import '@fontsource/roboto-mono/500.css';
import '@fontsource/roboto-mono/400-italic.css';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '../../../src/assets/fonts/et-book/et-book.css';
import 'highlight.js/styles/atom-one-light.css';
import '@orlarey/blocks/styles.css';
import '@orlarey/markpage-render/constructs.css';
import '../../../src/style.css';
// Side-effect import: registers markpage's marked extensions (fences, math, …).
import '@orlarey/markpage-render';

import { parseFrontmatter } from '@orlarey/markpage-render';
import {
  applyPageFills,
  buildDocumentDom,
  renderContinuousSheet,
} from '../../../src/document-render';
import { loadSettingsFonts, registerCustomFonts } from '../../../src/font-loader';
import { registerFallbackFonts } from '../../../src/fonts';
import { annotateSourceLines, applyPreviewStyles } from '../../../src/preview';
import { pageSizeMm, paginate } from '../../../src/preview-paginated';
import { DEFAULT_SETTINGS, type PdfSettings } from '../../../src/settings';
import { resolveDocumentSettings } from '../../../src/style-library';
import { makeIcon } from '../../../src/ui/icons';

interface RenderMessage {
  type: 'render';
  md: string;
  baseUri: string;
  paginated: boolean;
  // VS Code's display language (`vscode.env.language`, e.g. 'fr', 'en-us'): the
  // base document language, overridden by a `language:` front-matter key.
  uiLanguage?: string;
}
interface ScrollMessage {
  type: 'scrollToLine';
  line: number;
}

// Bridge to the extension host (absent in the plain-browser dev harness).
const vscode =
  typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : undefined;

const pane = document.getElementById('preview-pane') as HTMLElement;
let renderToken = 0;
let suppressScroll = false; // ignore the scroll event our own scrollToLine causes
let lastMsg: RenderMessage | undefined;
let currentSettings: PdfSettings = DEFAULT_SETTINGS;
let currentPaginated = false;
// Named styles already reported as unknown to the host (warn once per name).
const reportedStyles = new Set<string>();

// VS Code prepends a default stylesheet to every webview (`#_defaultStyles`)
// that paints body, links, `code` and `blockquote` with the EDITOR theme's
// colours — a dark-theme quote got a dark background under grey text. The
// preview is a printed page, independent of the editor theme: drop it. It is
// injected once per document load; theme changes only update CSS variables.
document.getElementById('_defaultStyles')?.remove();

void registerFallbackFonts().catch(() => undefined);

// Floating widget (top-right): the rendering switch (continuous / pages, as in
// the app) + export. In VS Code it drives the host (source of truth); in the
// plain-browser harness it re-renders locally.
const renderSwitch = makeToolbar();

function makeToolbar(): { continuous: HTMLButtonElement; pages: HTMLButtonElement } {
  const bar = document.createElement('div');
  bar.className = 'mp-toolbar';
  const group = document.createElement('div');
  group.className = 'mp-view-switch';
  group.setAttribute('role', 'group');
  const side = (
    icon: 'page-flow' | 'page-stack',
    label: string,
    title: string,
    paginated: boolean,
  ): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mp-preview-toggle mp-view-btn';
    b.title = title;
    b.setAttribute('aria-label', label);
    b.append(makeIcon(icon));
    b.addEventListener('click', () => {
      // A switch, not a toggle: the side already on does nothing.
      if (!lastMsg || lastMsg.paginated === paginated) return;
      if (vscode) vscode.postMessage({ type: 'togglePagination' });
      else void render({ ...lastMsg, paginated });
    });
    group.append(b);
    return b;
  };
  const continuous = side(
    'page-flow',
    'Continuous',
    'Continuous: the preview in one piece, no page breaks',
    false,
  );
  const pages = side('page-stack', 'Pages', 'Pages: the preview cut into pages, as printed', true);
  const print = document.createElement('button');
  print.className = 'mp-toggle';
  print.title = 'Open in browser to Save as PDF (best in Pages mode)';
  print.textContent = '⎙ PDF';
  print.addEventListener('click', requestExport);
  const web = document.createElement('button');
  web.className = 'mp-toggle';
  web.title = 'Open this document in the markpage web app';
  web.textContent = '↗ markpage.org';
  web.addEventListener('click', () => vscode?.postMessage({ type: 'openInMarkpage' }));
  web.hidden = !vscode;
  bar.append(group, print, web);
  document.body.append(bar);
  return { continuous, pages };
}

window.addEventListener('message', (e: MessageEvent) => {
  const msg = e.data as RenderMessage | ScrollMessage | { type: 'print' } | undefined;
  if (!msg) return;
  if (msg.type === 'render') void render(msg);
  else if (msg.type === 'scrollToLine') scrollToLine(msg.line);
  else if (msg.type === 'print') requestExport();
});

/** The base every document resolves from: DEFAULT_SETTINGS in VS Code's language. */
function baseSettings(uiLanguage: string | undefined): PdfSettings {
  const lang = (uiLanguage ?? '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
  return { ...DEFAULT_SETTINGS, language: uiLanguage ? lang : DEFAULT_SETTINGS.language };
}

async function render(msg: RenderMessage): Promise<void> {
  lastMsg = msg;
  for (const [b, on] of [
    [renderSwitch.continuous, !msg.paginated],
    [renderSwitch.pages, msg.paginated],
  ] as const) {
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  }
  const token = (renderToken += 1);
  const base = msg.baseUri ? msg.baseUri.replace(/\/?$/, '/') : '';
  const { meta } = parseFrontmatter(msg.md);
  const { settings, unknownStyle } = resolveDocumentSettings(meta, baseSettings(msg.uiLanguage));
  if (unknownStyle && !reportedStyles.has(unknownStyle)) {
    reportedStyles.add(unknownStyle);
    console.warn(`[markpage] unknown document-style: "${unknownStyle}"`);
    vscode?.postMessage({ type: 'unknownStyle', name: unknownStyle });
  }
  registerCustomFonts(settings.customFonts);
  applyPreviewStyles(settings);
  void loadSettingsFonts(settings).catch((err: unknown) => {
    console.error('[markpage] font load failed', err);
  });
  let built: HTMLElement;
  try {
    ({ built } = await buildDocumentDom(msg.md, settings, {
      resolveImageSrc: (src) => resolveSrc(src, base),
      beforeHydrate: (b) => annotateSourceLines(b, msg.md),
    }));
  } catch (err) {
    console.error('[markpage] render failed', err);
    document.documentElement.dataset.mpRendered = 'error';
    return;
  }
  if (token !== renderToken) return; // superseded
  applyPageFills(pane, settings);
  if (msg.paginated) {
    // Paginate into a hidden buffer inside the pane (so the scoped page CSS
    // applies) and swap the pages in once ready — the previous render stays on
    // screen meanwhile. The engine measures glyphs as it breaks lines, so wait
    // for the fonts first.
    pane.classList.remove('continuous');
    const buffer = document.createElement('div');
    buffer.style.cssText =
      'position: absolute; top: 0; left: 0; width: 100%; visibility: hidden; pointer-events: none;';
    pane.append(buffer);
    try {
      if (document.fonts?.ready) await document.fonts.ready;
      await paginate(built, settings, buffer);
    } catch (err) {
      console.error('[markpage] pagination failed', err);
      buffer.remove();
      document.documentElement.dataset.mpRendered = 'error';
      return;
    }
    if (token !== renderToken) {
      buffer.remove();
      return;
    }
    pane.replaceChildren(...buffer.childNodes);
  } else {
    renderContinuousSheet(built, settings, pane);
  }
  currentSettings = settings;
  currentPaginated = msg.paginated;
  applyZoom();
  // Headless hosts (the `markpage` CLI) wait for this before reading the page.
  document.documentElement.dataset.mpRendered = msg.paginated ? 'pages' : 'continuous';
  document.dispatchEvent(new CustomEvent('markpage:rendered', { detail: { paginated: msg.paginated } }));
}

// ---- PDF export -----------------------------------------------------------
// VS Code webviews can't reliably window.print(), so the "PDF" button serializes
// the current render to a self-contained HTML document and hands it to the host,
// which opens it in the system browser (Cmd/Ctrl-P → Save as PDF). That browser
// can't reach the webview's resources, so everything they serve — the fonts the
// document uses, its images — is inlined as data: URLs. So are the Google-hosted
// faces the document actually loaded, when their stylesheet can be fetched (the
// `markpage` CLI; a webview's policy may refuse it): the page then reads the
// same offline. Otherwise that stylesheet stays linked.

/** Fetch a resource and return it as a data: URL (null when unreachable). */
async function toDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** The font families the rendered document can use (style trio + per-element). */
function usedFamilies(s: PdfSettings): Set<string> {
  const names = [s.fonts.headings, s.fonts.body, s.fonts.code];
  for (const st of Object.values(s.styles)) if (st.family) names.push(st.family);
  return new Set(names.map((n) => n.trim().toLowerCase()).filter(Boolean));
}

/** A unicode-range in one spelling: "U+0000-00FF, U+131" → "0-ff,131". */
function rangeKey(range: string): string {
  return range
    .split(',')
    .map((r) =>
      r
        .trim()
        .replace(/^u\+/i, '')
        .split('-')
        .map((h) => (/^[0-9a-f]+$/i.test(h) ? Number.parseInt(h, 16).toString(16) : h.toLowerCase()))
        .join('-'),
    )
    .filter(Boolean)
    .join(',');
}

/** What tells one face from another: family, style, weight, unicode range. */
function faceKey(family: string, style: string, weight: string, range: string): string {
  const fam = family.replace(/["']/g, '').trim().toLowerCase();
  const w = weight.trim().toLowerCase().replace(/^normal$/, '400').replace(/^bold$/, '700');
  return `${fam}|${(style || 'normal').trim().toLowerCase()}|${w || '400'}|${rangeKey(range || 'U+0-10FFFF')}`;
}

/** The faces the browser actually fetched to draw this document. */
function loadedFaces(): { keys: Set<string>; families: Set<string> } {
  const keys = new Set<string>();
  const families = new Set<string>();
  for (const f of Array.from(document.fonts)) {
    if (f.status !== 'loaded') continue;
    keys.add(faceKey(f.family, f.style, f.weight, f.unicodeRange));
    families.add(f.family.replace(/["']/g, '').trim().toLowerCase());
  }
  return { keys, families };
}

/**
 * For every family named in the font stack of some text of `root`, the
 * characters set in that stack. "Loaded" is not "used": the browser also
 * fetches a face to find out whether it holds a character, and the viewer's
 * own controls load theirs. A face is worth embedding when the document sets,
 * in a stack that names its family, a character of its unicode range.
 */
function charsByFamily(root: HTMLElement): Map<string, Set<number>> {
  const byStack = new Map<string, Set<number>>();
  const stackOf = new Map<Element, string>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    const text = n.textContent ?? '';
    if (!el || text.trim() === '') continue;
    let stack = stackOf.get(el);
    if (stack === undefined) {
      stack = getComputedStyle(el).fontFamily;
      stackOf.set(el, stack);
    }
    let chars = byStack.get(stack);
    if (!chars) byStack.set(stack, (chars = new Set()));
    for (const ch of text) chars.add(ch.codePointAt(0)!);
  }
  const out = new Map<string, Set<number>>();
  for (const [stack, chars] of byStack) {
    for (const name of stack.split(',')) {
      const family = name.replace(/["']/g, '').trim().toLowerCase();
      if (!family) continue;
      let set = out.get(family);
      if (!set) out.set(family, (set = new Set()));
      for (const c of chars) set.add(c);
    }
  }
  return out;
}

/** Does `range` (a unicode-range, '' = everything) hold one of `chars`? */
function rangeHolds(range: string, chars: Set<number> | undefined): boolean {
  if (!chars || chars.size === 0) return false;
  if (range.trim() === '') return true;
  const spans = range.split(',').map((r) => {
    const [a, b] = r.trim().replace(/^u\+/i, '').split('-');
    const lo = Number.parseInt((a ?? '').replace(/\?/g, '0'), 16);
    const hi = Number.parseInt((b ?? a ?? '').replace(/\?/g, 'f'), 16);
    return [lo, hi] as const;
  });
  for (const c of chars) if (spans.some(([lo, hi]) => c >= lo && c <= hi)) return true;
  return false;
}

/** The key of an @font-face rule, read off its text. */
function ruleFaceKey(css: string): { key: string; family: string; range: string } {
  const get = (prop: string): string => css.match(new RegExp(`${prop}\\s*:\\s*([^;}]+)`, 'i'))?.[1]?.trim() ?? '';
  const family = get('font-family').replace(/["']/g, '').trim().toLowerCase();
  const range = get('unicode-range');
  return { key: faceKey(family, get('font-style'), get('font-weight'), range), family, range };
}

/**
 * A cross-origin font stylesheet (Google Fonts), as @font-face rules with their
 * files inlined — only the faces the document loaded: a family comes as a
 * dozen unicode ranges, of which a French text uses one or two. `null` when
 * the sheet cannot be fetched or read with confidence: the caller links it.
 */
async function inlineRemoteFontSheet(href: string, chars: Map<string, Set<number>>): Promise<string | null> {
  let text: string;
  try {
    const res = await fetch(href);
    if (!res.ok) return null;
    text = await res.text();
  } catch {
    return null;
  }
  const blocks = text.match(/@font-face\s*\{[^}]*\}/g) ?? [];
  if (blocks.length === 0) return null;
  const loaded = loadedFaces();
  // Faces that share a file (a variable font, declared once per weight) are
  // embedded once, over the range of their weights.
  const byFile = new Map<string, { css: string; weights: number[] }>();
  const families = new Set<string>();
  for (const block of blocks) {
    const { key, family, range } = ruleFaceKey(block);
    if (!rangeHolds(range, chars.get(family))) continue; // not a face of this document
    families.add(family);
    if (!loaded.keys.has(key)) continue;
    const url = block.match(/url\(\s*["']?([^"')]+)["']?\s*\)/)?.[1];
    if (!url) return null;
    const id = `${url}|${key.split('|')[1]}|${key.split('|')[3]}`;
    const weights = (key.split('|')[2] ?? '400').split(/\s+/).map(Number).filter(Number.isFinite);
    const seen = byFile.get(id);
    if (seen) seen.weights.push(...weights);
    else byFile.set(id, { css: block, weights });
  }
  // A family of this sheet is set in the document and loaded, yet none of its
  // faces was recognised: the keys do not line up — link the sheet rather
  // than drop the font.
  if (byFile.size === 0) return [...families].some((f) => loaded.families.has(f)) ? null : '';
  let out = '';
  for (const { css, weights } of byFile.values()) {
    const url = css.match(/url\(\s*["']?([^"')]+)["']?\s*\)/)![1]!;
    const data = await toDataUrl(new URL(url, href).href);
    if (!data) return null;
    const lo = Math.min(...weights);
    const hi = Math.max(...weights);
    out += `${css
      .replace(/url\(\s*["']?[^"')]+["']?\s*\)/, `url("${data}")`)
      .replace(/font-weight\s*:\s*[^;}]+/i, `font-weight: ${lo === hi ? lo : `${lo} ${hi}`}`)}\n`;
  }
  return out;
}

/** An @font-face rule with its url()s inlined, or '' when unused / unreachable. */
async function inlineFontFace(
  rule: CSSFontFaceRule,
  base: string,
  used: Set<string>,
  loaded: Set<string>,
  chars: Map<string, Set<number>>,
): Promise<string> {
  const family = rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim().toLowerCase();
  // A family of the style, whole; or any other face the document sets text
  // in and did load — Roboto Mono, for the names of an EBNF grammar, is in no
  // style's trio.
  if (!used.has(family)) {
    const face = ruleFaceKey(rule.cssText);
    if (!loaded.has(face.key) || !rangeHolds(face.range, chars.get(family))) return '';
  }
  let css = rule.cssText;
  for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
    const ref = m[1];
    if (ref.startsWith('data:')) continue;
    const data = await toDataUrl(new URL(ref, base).href);
    if (!data) return '';
    css = css.replace(m[0], `url("${data}")`);
  }
  return css;
}

/** Build a standalone HTML doc of the current render, with its CSS, fonts and
 *  images inlined. */
async function buildStandaloneHtml(): Promise<string> {
  const used = usedFamilies(currentSettings);
  const loaded = loadedFaces().keys;
  const chars = charsByFamily(pane);
  let css = '';
  const links: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRule[];
    try {
      rules = Array.from(sheet.cssRules);
    } catch {
      // Cross-origin (Google Fonts): its rules cannot be read here, but the
      // sheet is public — embed the faces in use, or link it.
      if (sheet.href?.startsWith('https:')) {
        const inlined = await inlineRemoteFontSheet(sheet.href, chars);
        if (inlined === null) links.push(`<link rel="stylesheet" href="${sheet.href}">`);
        else css += inlined;
      }
      continue;
    }
    const base = sheet.href ?? document.baseURI;
    for (const rule of rules) {
      css += rule instanceof CSSFontFaceRule
        ? `${await inlineFontFace(rule, base, used, loaded, chars)}\n`
        : `${rule.cssText}\n`;
    }
  }
  const clone = pane.cloneNode(true) as HTMLElement;
  // The pane's inline fit-zoom (setZoom) fits the pages to THIS panel's width;
  // inline, it would beat the print rule below and shrink every printed page
  // (a duplex spread wider than the panel: r ≈ 0.87, a white band right and
  // bottom of each sheet). The export starts at natural size.
  clone.style.removeProperty('--mp-fit-zoom');
  // Links inside the document (the contents, cross-references) were resolved
  // against this page's address — a local server, a webview: gone once the
  // export is saved. Within the export they are plain fragments.
  for (const a of clone.querySelectorAll('a[href]')) {
    try {
      const u = new URL(a.getAttribute('href') ?? '', document.baseURI);
      if (u.hash && u.origin === location.origin && u.pathname === location.pathname) {
        a.setAttribute('href', u.hash);
      }
    } catch {
      /* not a URL: leave it */
    }
  }
  for (const img of clone.querySelectorAll('img')) {
    const src = img.getAttribute('src');
    if (!src || src.startsWith('data:')) continue;
    const data = await toDataUrl(new URL(src, document.baseURI).href);
    if (data) img.setAttribute('src', data);
  }
  const { w, h } = pageSizeMm(currentSettings);
  // Print rules: hide the widget, drop the desk + shadows, print at natural size.
  // In Pages mode each page is a physical sheet (margins baked in → @page margin
  // 0); the continuous sheet keeps its padding.
  const printCss = `@media print {
  html, body { background: #fff !important; margin: 0; padding: 0 !important; }
  .mp-toolbar { display: none !important; }
  @page { size: ${w}mm ${h}mm; margin: 0; }
  #preview-pane { background: #fff !important; padding: 0 !important; min-height: 0 !important; --mp-fit-zoom: 1 !important; }
  #preview-pane .pagedjs_page { box-shadow: none !important; margin: 0 !important; }
  /* A break BEFORE every page but the first: a break after the last one would
     print a trailing blank sheet. */
  #preview-pane .pagedjs_page ~ .pagedjs_page { break-before: page; }
  #preview-pane .mp-continuous-sheet { box-shadow: none !important; zoom: 1 !important; }
  #preview-pane .mp-spread { display: block !important; }
}`;
  return `<!DOCTYPE html>
<html lang="${currentSettings.language}"><head><meta charset="utf-8"><title>markpage — PDF</title>
${links.join('\n')}
<style>${css}\n${printCss}</style></head>
<body class="mp-webview">${clone.outerHTML}</body></html>`;
}

// Outside VS Code (the standalone viewer driven by the `markpage` CLI), expose
// the same self-contained export: the CLI saves it as the output page.
if (!vscode) {
  (window as unknown as { markpageStandaloneHtml?: () => Promise<string> }).markpageStandaloneHtml =
    buildStandaloneHtml;
}

/** Hand the standalone HTML to the host (→ system browser); harness falls back
 *  to the browser's own print. */
function requestExport(): void {
  if (!vscode) {
    window.print();
    return;
  }
  void buildStandaloneHtml().then((html) => vscode.postMessage({ type: 'exportHtml', html }));
}

// ---- zoom (drag-to-zoom, never wider than the panel) ----------------------
// Invariant: the FULL page width is always visible — the page is shown at
//   r = min(z, W_v / W_p)
// where z is the user's absolute zoom (1 = 100% of the natural page width, the
// default), W_p the natural width (a page, or a facing spread in duplex) and W_v
// the panel's content width. Dragging a side border sets z so the edge tracks
// the cursor; double-clicking a border resets z = 1. Pages zoom through the
// app's `--mp-fit-zoom` variable (style.css applies it to each page); the
// continuous sheet takes `zoom` directly. `zoom` reflows, so scrollbars and
// scroll-sync stay correct.

const Z_MIN = 0.2;
const Z_MAX = 3;
const EDGE_PX = 8; // hot zone (px) around a page side for the resize cursor
const PANE_GUTTER = 24; // px breathing room + scrollbar allowance
let zoom = 1; // z — the user's absolute zoom factor
let naturalWidth = 0; // W_p, measured at zoom 1 by applyZoom()
let appliedZoom = 1; // r

/** Panel content width W_v (px). */
function panelWidth(): number {
  return pane.clientWidth - PANE_GUTTER;
}

function setZoom(r: number): void {
  appliedZoom = r;
  if (currentPaginated) pane.style.setProperty('--mp-fit-zoom', String(r));
  else {
    const sheet = pane.querySelector<HTMLElement>('.mp-continuous-sheet');
    if (sheet) sheet.style.zoom = String(r);
  }
}

/** Measure W_p at zoom 1, then apply r = min(z, W_v / W_p). */
function applyZoom(): void {
  setZoom(1);
  const first = pane.querySelector<HTMLElement>(
    currentPaginated ? '.pagedjs_page' : '.mp-continuous-sheet',
  );
  if (!first) return;
  const w = first.getBoundingClientRect().width;
  // A duplex spread shows two pages side by side: fit both.
  naturalWidth = currentPaginated && pane.querySelector('.mp-spread') ? 2 * w : w;
  if (naturalWidth <= 0) return;
  setZoom(Math.min(zoom, panelWidth() / naturalWidth));
}

// Page side edges are computed from first principles in client coordinates,
// NOT from the zoomed elements' getBoundingClientRect — under CSS `zoom` the
// webview's Chromium reports rects that don't match `clientX`. The page is
// centred in the pane and its on-screen width is naturalWidth × appliedZoom.

/** Page centre x, in client px (the page is centred in the pane). */
function pageCenterX(): number {
  const r = pane.getBoundingClientRect();
  return r.left + pane.clientWidth / 2;
}

/** Is the cursor in the hot zone around a page side edge? */
function nearEdge(clientX: number, clientY: number): boolean {
  if (clientY < 0 || clientY > window.innerHeight || naturalWidth <= 0) return false;
  const c = pageCenterX();
  const h = (naturalWidth * appliedZoom) / 2;
  return Math.abs(clientX - (c - h)) <= EDGE_PX || Math.abs(clientX - (c + h)) <= EDGE_PX;
}

let dragging = false;
let centerX = 0; // page centre (px) captured at drag start — the page stays centred
// Anchored zoom: the grabbed content point, in natural (un-zoomed) px, kept
// opposite the cursor as the zoom changes. Scroll space only (window.scrollY /
// clientY) — no getBoundingClientRect under `zoom`.
let anchorNatY = 0;

window.addEventListener('pointermove', (e) => {
  if (dragging) {
    // On-screen half-width = |cursor − centre| ⇒ z = (2·half) / W_p. The edge
    // can't pass the panel border: min(z, fill) caps it there.
    const half = Math.abs(e.clientX - centerX);
    zoom = Math.max(Z_MIN, Math.min(Z_MAX, (2 * half) / naturalWidth));
    setZoom(Math.min(zoom, panelWidth() / naturalWidth));
    window.scrollTo(window.scrollX, anchorNatY * appliedZoom - e.clientY);
    e.preventDefault();
    return;
  }
  document.body.style.cursor = nearEdge(e.clientX, e.clientY) ? 'ew-resize' : '';
});

window.addEventListener('pointerdown', (e) => {
  if (!nearEdge(e.clientX, e.clientY)) return;
  centerX = pageCenterX();
  anchorNatY = (e.clientY + window.scrollY) / appliedZoom;
  dragging = true;
  document.body.style.cursor = 'ew-resize';
  e.preventDefault(); // suppress text selection while dragging
});

window.addEventListener('pointerup', () => {
  if (!dragging) return;
  dragging = false;
  document.body.style.cursor = '';
});

window.addEventListener('dblclick', (e) => {
  if (!nearEdge(e.clientX, e.clientY)) return;
  zoom = 1; // reset to natural-or-fill
  applyZoom();
});

let resizeTimer: ReturnType<typeof setTimeout> | undefined;
window.addEventListener('resize', () => {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = setTimeout(applyZoom, 100);
});

// ---- scroll-sync ----------------------------------------------------------

/** Host → preview: scroll so the block at `line` sits near the top. */
function scrollToLine(line: number): void {
  const el = elementForLine(line);
  if (!el) return;
  suppressScroll = true;
  el.scrollIntoView({ block: 'start' });
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      suppressScroll = false;
    });
  });
}

/** The last annotated block whose source line is ≤ `line`. */
function elementForLine(line: number): HTMLElement | null {
  let best: HTMLElement | null = null;
  for (const el of pane.querySelectorAll<HTMLElement>('[data-line]')) {
    if (Number(el.dataset.line) <= line) best = el;
    else break;
  }
  return best;
}

// Preview → host: report the top visible block's source line (debounced).
let scrollTimer: ReturnType<typeof setTimeout> | undefined;
window.addEventListener(
  'scroll',
  () => {
    if (suppressScroll || !vscode) return;
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(reportTopLine, 100);
  },
  { passive: true },
);

function reportTopLine(): void {
  for (const el of pane.querySelectorAll<HTMLElement>('[data-line]')) {
    if (el.getBoundingClientRect().top >= 0) {
      vscode?.postMessage({ type: 'revealLine', line: Number(el.dataset.line) });
      return;
    }
  }
}

// ---- helpers --------------------------------------------------------------

/** Resolve a relative image src against the document folder's webview URI. */
function resolveSrc(src: string, base: string): string {
  if (!base) return src;
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//')) return src;
  try {
    return new URL(src, base).toString();
  } catch {
    return src;
  }
}

// VS Code injects this into webview scripts.
declare function acquireVsCodeApi(): { postMessage(msg: unknown): void };
