import { expect, test } from './fixtures';

/**
 * Purpose: The LaTeX labels of a `category` diagram — `$\tilde{\pi}$` on an
 *   arrow, `object Vn $\mathbb{V}_n$` — are composed by MathJax inside the
 *   diagram, at their real size, and the diagram grows to take them in. A
 *   combining tilde on a Greek letter (π̃ typed as a name) was set beside the
 *   letter by the text font; through MathJax it sits on it.
 */

const DOC = [
  '---',
  'title: Étiquettes',
  'language: fr',
  '---',
  '',
  '```category "Étiquettes en LaTeX"',
  'object Vn $\\mathbb{V}_n$',
  'object Dn $\\mathcal{D}^n$',
  'pistar : Vn -> Vm $\\pi^{*}$',
  'sem    : Vn -> Dn $[\\![\\cdot]\\!]$',
  'rk     : Vm -> Dn $\\mathrm{red}_{\\oplus}[\\tilde{\\kappa}]$',
  'id     : Vn -> Vn $\\mathrm{id}$',
  'rk . pistar = sem',
  '```',
  '',
].join('\n');

test('category: LaTeX labels are composed by MathJax, inside the diagram', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript((t) => {
    localStorage.setItem('markpage:doc', t);
    localStorage.setItem('markpage:preview-visible', '1');
    localStorage.setItem('markpage:preview-paginated', '0');
  }, DOC);
  await page.goto('/');
  const svg = page.locator('#preview-pane svg.category-svg').first();
  await expect(svg.locator('g.cd-math > svg')).toHaveCount(6, { timeout: 60_000 });
  const facts = await svg.evaluate((root: SVGSVGElement) => {
    const vb = root.viewBox.baseVal;
    const labels = [...root.querySelectorAll<SVGSVGElement>('g.cd-math > svg')].map((s) => ({
      x: +s.getAttribute('x')!,
      y: +s.getAttribute('y')!,
      w: +s.getAttribute('width')!,
      h: +s.getAttribute('height')!,
    }));
    return {
      errors: root.querySelectorAll('.math-error').length,
      plainNames: [...root.querySelectorAll('text')].map((t) => t.textContent),
      inside: labels.every((l) => l.x >= vb.x && l.y >= vb.y && l.x + l.w <= vb.x + vb.width && l.y + l.h <= vb.y + vb.height),
      sized: labels.every((l) => l.w > 0 && l.h > 0),
    };
  });
  expect(facts.errors).toBe(0);
  expect(facts.sized).toBe(true);
  expect(facts.inside).toBe(true);
  // Only the object without a label (Vm) is drawn as plain text.
  expect(facts.plainNames).toEqual(['Vm']);
});
