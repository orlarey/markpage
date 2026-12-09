/********************************* hydrate.ts *********************************
 *
 * Purpose: Phase B of the render pipeline — turn the placeholders left by the
 *   transform (phase A) into live output ON THE DOM: inline / block math →
 *   MathJax SVG, ```mermaid → rendered SVG. Needs a DOM + the MathJax / Mermaid
 *   libs (lazy-loaded), so it runs in a browser or a webview, not in pure node.
 * How: query the placeholders, render in parallel, swap the inner HTML. SVG ids
 *   are made unique per insert so duplicate renders (preview + print target)
 *   don't collide on `url(#id)` resolution.
 *
 *******************************************************************************/

import { renderMath } from './math';
import { renderMermaid } from './mermaid';
import { type MathFontSet } from './mathjax-fontsets';

export interface HydrateOptions {
  fontSet?: MathFontSet;
  preamble?: string;
}

/**
 * Run the full phase-B hydrate on a rendered root: inline math, block math,
 * then mermaid. The host calls this after inserting `renderMarkpageMarkdown`'s
 * HTML into the DOM.
 */
export async function hydratePreview(
  target: HTMLElement,
  opts: HydrateOptions = {},
): Promise<void> {
  const fontSet = opts.fontSet ?? 'newcm';
  const preamble = opts.preamble ?? '';
  await renderMathInlines(target, fontSet, preamble);
  await renderMathBlocks(target, fontSet, preamble);
  await renderMermaidBlocks(target);
}

/**
 * Purpose: Swap inline `$…$` placeholders for MathJax SVGs (or red error spans).
 * How: Query `.math-inline[data-math]`, render in parallel, set inner HTML.
 */
export async function renderMathInlines(
  target: HTMLElement,
  fontSet: MathFontSet = 'newcm',
  preamble = '',
): Promise<void> {
  // The LaTeX labels of category diagrams are inline math too: every host
  // that hydrates inline math gets them.
  await renderCategoryMath(target, fontSet, preamble);
  const placeholders = Array.from(
    target.querySelectorAll<HTMLElement>('span.math-inline[data-math]'),
  );
  if (placeholders.length === 0) return;
  await Promise.all(
    placeholders.map(async (el) => {
      const source = el.dataset['math'] ?? '';
      const result = await renderMath(source, false, fontSet, preamble);
      if (result.ok) {
        el.innerHTML = makeIdsUnique(result.svg);
      } else {
        el.classList.add('math-error');
        el.textContent = source;
        el.title = `Erreur LaTeX : ${result.error}`;
      }
    }),
  );
}

/**
 * Purpose: Prefix every `id` and every `#id` reference in an SVG so duplicate
 *   inserts (preview + print target) don't collide on `url(#id)` resolution.
 * How: Parse, harvest ids into a map, rewrite attributes and `<style>` text.
 */
let uniqueIdCounter = 0;
function makeIdsUnique(svg: string): string {
  uniqueIdCounter += 1;
  const prefix = `mid${uniqueIdCounter}-`;
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;

  // Build the id → newId map and stamp the new ids onto every element.
  const idMap = new Map<string, string>();
  for (const el of root.querySelectorAll<Element>('[id]')) {
    const oldId = el.getAttribute('id');
    if (!oldId) continue;
    const newId = prefix + oldId;
    idMap.set(oldId, newId);
    el.setAttribute('id', newId);
  }
  if (idMap.size === 0) return svg;

  // Rewrites every `#oldId` in a string to `#newId`, keeping unrelated
  // hash sequences (e.g. CSS colours `#fff`) untouched because `idMap`
  // only contains real ids harvested above.
  const rewrite = (s: string): string =>
    s.replaceAll(/#([\w-]+)/g, (match, id: string) => {
      const replaced = idMap.get(id);
      return replaced ? `#${replaced}` : match;
    });

  // 1. Attribute references (href, xlink:href, marker-end, fill,
  //    stroke, mask, clip-path, filter…). Walk every attribute that
  //    contains a `#` so we don't have to maintain a list.
  for (const el of root.querySelectorAll<Element>('*')) {
    for (const attr of el.attributes) {
      if (attr.name === 'id') continue;
      if (!attr.value.includes('#')) continue;
      const updated = rewrite(attr.value);
      if (updated !== attr.value) el.setAttribute(attr.name, updated);
    }
  }

  // 2. CSS selectors inside <style> blocks (e.g. `#mermaid-1 .node rect
  //    { fill: ... }`) — what we'd missed in the first regex pass and
  //    that made mermaid diagrams render as black rectangles.
  for (const styleEl of root.querySelectorAll<Element>('style')) {
    const css = styleEl.textContent ?? '';
    if (!css.includes('#')) continue;
    styleEl.textContent = rewrite(css);
  }

  return new XMLSerializer().serializeToString(root);
}

/**
 * Purpose: Swap `$$…$$` block placeholders for MathJax SVGs (or red error blocks).
 * How: Query `.math-block[data-math]`, render in parallel, replace inner HTML.
 */
export async function renderMathBlocks(
  target: HTMLElement,
  fontSet: MathFontSet = 'newcm',
  preamble = '',
): Promise<void> {
  const placeholders = Array.from(
    target.querySelectorAll<HTMLElement>('.math-block[data-math]'),
  );
  if (placeholders.length === 0) return;
  await Promise.all(
    placeholders.map(async (el) => {
      const source = el.dataset['math'] ?? '';
      const result = await renderMath(source, true, fontSet, preamble);
      if (result.ok) {
        el.innerHTML = makeIdsUnique(result.svg);
      } else {
        el.classList.add('math-error');
        const msg = document.createElement('div');
        msg.className = 'math-error-msg';
        msg.textContent = `Erreur LaTeX : ${result.error}`;
        const sourcePre = document.createElement('pre');
        sourcePre.textContent = source;
        el.append(msg, sourcePre);
      }
    }),
  );
}

/**
 * Purpose: Replace every ```mermaid code block with its rendered SVG (or error block).
 * How: Find `<code.language-mermaid>`, render in parallel, swap the `<pre>` for a div.
 */
export async function renderMermaidBlocks(target: HTMLElement): Promise<void> {
  const codes = Array.from(
    target.querySelectorAll<HTMLElement>('code.language-mermaid'),
  );
  if (codes.length === 0) return;
  await Promise.all(
    codes.map(async (code) => {
      const pre = code.parentElement;
      if (!pre) return;
      const source = code.textContent ?? '';
      const result = await renderMermaid(source);
      // Preserve the `data-line` attribute so scroll-sync still works after
      // the swap.
      const dataLine = pre.dataset.line;
      const wrapper = document.createElement('div');
      if (dataLine !== undefined) wrapper.dataset.line = dataLine;
      // Stash the original markdown form on the wrapper so the help
      // window's insert-button machinery can offer "insert this" on
      // a rendered diagram (otherwise the source is lost when we
      // replace the <pre><code> with the SVG below).
      wrapper.dataset.source = `\`\`\`mermaid\n${source.replace(/\n$/, '')}\n\`\`\``;
      if (result.ok) {
        wrapper.className = 'mermaid-block block-rigid';
        wrapper.innerHTML = makeIdsUnique(result.svg);
      } else {
        wrapper.className = 'mermaid-error';
        const msg = document.createElement('div');
        msg.className = 'mermaid-error-msg';
        msg.textContent = `Erreur Mermaid : ${result.error}`;
        const sourcePre = document.createElement('pre');
        sourcePre.textContent = source;
        wrapper.append(msg, sourcePre);
      }
      pre.replaceWith(wrapper);
    }),
  );
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Purpose: Compose the LaTeX labels of `category` diagrams — `$\tilde{\pi}$`
 *   on an arrow, `object Vn $\mathbb{V}_n$` — with MathJax, inside the
 *   diagram's SVG.
 * How: The diagram leaves a `<g class="cd-math" data-math data-em data-x
 *   data-y data-dx data-dy>` per label: an anchor (x, y) and the direction
 *   (dx, dy) away from its arrow, or (0, 0) for an object, centred on its
 *   place. MathJax's SVG is nested there at its real size — `em` times the
 *   diagram's font size, its viewBox being in thousandths of an em — and
 *   pushed out from the anchor by its half extent in that direction, as the
 *   renderer does for a plain name with an estimated size. The diagram's
 *   viewBox then grows to take in any label that reaches past it, its width
 *   and height (in em) growing in proportion. A label MathJax cannot compose
 *   is shown as its source, in red.
 */
export async function renderCategoryMath(
  target: HTMLElement,
  fontSet: MathFontSet = 'newcm',
  preamble = '',
): Promise<void> {
  const placeholders = Array.from(target.querySelectorAll<SVGGElement>('svg.category-svg g.cd-math[data-math]'));
  if (placeholders.length === 0) return;
  const boxes = new Map<SVGSVGElement, { minX: number; minY: number; maxX: number; maxY: number }[]>();
  await Promise.all(
    placeholders.map(async (g) => {
      const root = g.closest('svg.category-svg') as SVGSVGElement | null;
      if (!root || g.childElementCount > 0) return; // already composed
      const num = (k: string): number => Number.parseFloat(g.dataset[k] ?? '0') || 0;
      const fontPx = Number.parseFloat(root.getAttribute('font-size') ?? '14') || 14;
      const em = num('em') || 1;
      const [x, y, dx, dy] = [num('x'), num('y'), num('dx'), num('dy')];
      const source = g.dataset['math'] ?? '';
      const result = await renderMath(source, false, fontSet, preamble);
      let w: number;
      let h: number;
      let node: Element;
      if (result.ok) {
        const doc = new DOMParser().parseFromString(makeIdsUnique(result.svg), 'image/svg+xml');
        const svg = doc.documentElement;
        const vb = (svg.getAttribute('viewBox') ?? '0 0 1000 1000').split(/[\s,]+/).map(Number);
        w = ((vb[2] ?? 1000) / 1000) * fontPx * em;
        h = ((vb[3] ?? 1000) / 1000) * fontPx * em;
        svg.removeAttribute('style'); // MathJax's vertical-align: none here
        node = document.importNode(svg, true);
      } else {
        w = source.length * fontPx * em * 0.5;
        h = fontPx * em;
        node = document.createElementNS(SVG_NS, 'text');
        node.setAttribute('text-anchor', 'middle');
        node.setAttribute('dominant-baseline', 'middle');
        node.setAttribute('fill', '#d1242f');
        node.textContent = source;
        g.setAttribute('class', `${g.getAttribute('class') ?? ''} math-error`);
        const title = document.createElementNS(SVG_NS, 'title');
        title.textContent = `Erreur LaTeX : ${result.error}`;
        g.append(title);
      }
      const d = Math.abs(dx) * (w / 2) + Math.abs(dy) * (h / 2);
      const cx = x + dx * d;
      const cy = y + dy * d;
      if (node.localName === 'svg') {
        node.setAttribute('x', String(Math.round((cx - w / 2) * 100) / 100));
        node.setAttribute('y', String(Math.round((cy - h / 2) * 100) / 100));
        node.setAttribute('width', String(Math.round(w * 100) / 100));
        node.setAttribute('height', String(Math.round(h * 100) / 100));
      } else {
        node.setAttribute('x', String(cx));
        node.setAttribute('y', String(cy));
        node.setAttribute('font-size', String(fontPx * em));
      }
      g.append(node);
      const list = boxes.get(root) ?? [];
      list.push({ minX: cx - w / 2, minY: cy - h / 2, maxX: cx + w / 2, maxY: cy + h / 2 });
      boxes.set(root, list);
    }),
  );
  // Grow each diagram's viewBox to take in its labels.
  for (const [root, list] of boxes) {
    const vb = (root.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || vb.some((v) => !Number.isFinite(v))) continue;
    const [vx, vy, vw, vh] = vb as [number, number, number, number];
    const SAFETY = 4;
    const minX = Math.min(vx, ...list.map((b) => b.minX - SAFETY));
    const minY = Math.min(vy, ...list.map((b) => b.minY - SAFETY));
    const maxX = Math.max(vx + vw, ...list.map((b) => b.maxX + SAFETY));
    const maxY = Math.max(vy + vh, ...list.map((b) => b.maxY + SAFETY));
    const nw = maxX - minX;
    const nh = maxY - minY;
    if (minX === vx && minY === vy && nw === vw && nh === vh) continue;
    const grow = (attr: string, ratio: number): void => {
      const m = /^([\d.]+)(em|px)?$/.exec(root.getAttribute(attr) ?? '');
      if (m) root.setAttribute(attr, `${Math.round(Number(m[1]) * ratio * 1000) / 1000}${m[2] ?? ''}`);
    };
    grow('width', nw / vw);
    grow('height', nh / vh);
    root.setAttribute('viewBox', `${Math.floor(minX)} ${Math.floor(minY)} ${Math.ceil(nw)} ${Math.ceil(nh)}`);
  }
}
