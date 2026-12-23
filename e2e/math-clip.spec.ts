import { expect, test, type Page } from './fixtures';

/**
 * A formula is never clipped by its own box. MathJax's viewBox stops exactly
 * at the ink, and Chromium rounds both the svg's drawing origin and its clip
 * edge to the CSS pixel: whenever the top rounds down and the bottom up, up to
 * ~1px of descenders was cut off (rules B and D below lost 0.83 and 0.77 px),
 * on screen and in the PDF. The guard is structural, not pixel-based: no
 * formula svg clips (`overflow` visible) and no element between it and the
 * page clips either — the `.math-block` used to, as a scroll container
 * (`overflow-x: auto` makes `overflow-y` auto too).
 */

const DOC = `---
title: Règle rognée
document-style: note-a4
language: fr
---

Quatre règles, et une formule dans le texte : $\\sum_i x_i^2$.

\`\`\`inference (A)
s = x
---
a : s \\to Fermee
\`\`\`

\`\`\`inference (B)
s \\in \\{ Ouverte, Repondue(r) \\}; auFront(carte(a))
---
a : s \\to Fermee
\`\`\`

\`\`\`inference (C)
s \\in \\{ Repondue(r), Fermee \\}
---
a : s \\to Ouverte
\`\`\`

\`\`\`inference (D)
s \\in E; auFront(carte(a))
---
a : s \\to Fermee
\`\`\`

$$
\\int_0^1 f(x)\\,dx
$$
`;

async function clippers(page: Page, paginated: boolean): Promise<{ n: number; bad: string[] }> {
  await page.addInitScript(
    ([md, flag]) => {
      localStorage.setItem('markpage:doc', md as string);
      localStorage.setItem('markpage:preview-visible', '1');
      localStorage.setItem('markpage:preview-paginated', flag as string);
    },
    [DOC, paginated ? '1' : '0'],
  );
  await page.goto('/');
  const sel = '#preview-pane :is(.math-block, .math-inline) svg';
  await expect.poll(() => page.locator(sel).count(), { timeout: 60_000 }).toBe(6);
  return page.evaluate((s) => {
    const bad: string[] = [];
    const svgs = [...document.querySelectorAll(s)];
    for (const [i, svg] of svgs.entries()) {
      // Up to the page (paginated) or the pane (continuous).
      const stop = svg.closest('[data-vivliostyle-page-container]') ?? document.querySelector('#preview-pane');
      for (let e: Element | null = svg; e && e !== stop; e = e.parentElement) {
        const c = getComputedStyle(e);
        if (c.overflowX === 'visible' && c.overflowY === 'visible') continue;
        // A clipping box is harmless 2px or more beyond the formula on every
        // side (the page's bleed box clips at the sheet's edge); the svg
        // itself, or a box fitted to it, is what cut the descenders.
        const r = e.getBoundingClientRect();
        const q = svg.getBoundingClientRect();
        const room = Math.min(q.top - r.top, r.bottom - q.bottom, q.left - r.left, r.right - q.right);
        if (e === svg || room < 2) {
          bad.push(`formula ${i}: <${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> overflow ${c.overflowX}/${c.overflowY}`);
        }
      }
    }
    return { n: svgs.length, bad };
  }, sel);
}

for (const paginated of [false, true]) {
  test(`no formula is clipped by its own box (${paginated ? 'pages' : 'continuous'})`, async ({ page }) => {
    const { n, bad } = await clippers(page, paginated);
    expect(n).toBe(6);
    expect(bad, bad.join(' | ')).toEqual([]);
  });
}
