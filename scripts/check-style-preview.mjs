#!/usr/bin/env node
/***************************** check-style-preview.mjs **************************
 *
 * Purpose: The criterion of phase 2 of the Style page (STYLE-EDITOR-SPEC, « Sur
 *   markpage.org », Phases): the sample document rendered in the Style page's
 *   preview and the sample's PDF made by the CLI, under the same style, have
 *   the same page breaks.
 * How: For each built-in style and each language of the sample: the CLI
 *   prints the sample (with `document-style: <key>`) to PDF, and pdftotext
 *   gives each page's text; the Style page, opened on the style
 *   (`style.html?from=<key>`), renders the sample and gives each page's text.
 *   Same page count, and on each page the same words (≥ 4 letters; a
 *   Jaccard index ≥ 0.85, which leaves room for the running heads and for the
 *   words pdftotext cuts at a hyphenation point).
 *
 *     node scripts/check-style-preview.mjs [--url http://localhost:5173]
 *       [--chrome <path>] [--styles rapport-a4,livre-letter] [--scale 1,2]
 *
 *   Needs a server of the site (npm run dev, or vite preview), the CLI's
 *   viewer built (cd packages/markpage && npm run build) and pdftotext.
 *
 *******************************************************************************/

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const URL_BASE = arg('url', 'http://localhost:5173');
const CHROME = arg('chrome', process.env.MARKPAGE_CHROME);
const STYLES = arg(
  'styles',
  'note-a4,lettre-a4,article-a4,rapport-a4,livre-letter,presentation-16x9',
).split(',');
const SCALES = arg('scale', '1,2').split(',').map(Number);
const LANGS = ['fr', 'en'];
const MIN_SIMILARITY = 0.85;

const words = (t) =>
  t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u00ad]/g, '').match(/[a-z]{4,}/g) ?? [];
const jaccard = (a, b) => {
  const A = new Set(a);
  const B = new Set(b);
  let both = 0;
  for (const x of A) if (B.has(x)) both += 1;
  const union = A.size + B.size - both;
  return union ? both / union : 1;
};

const work = mkdtempSync(join(tmpdir(), 'style-preview-'));

function cliPages(style, lang) {
  const md = join(work, `temoin-${style}-${lang}.md`);
  writeFileSync(
    md,
    readFileSync(join(ROOT, `src/assets/style-sample/temoin-${lang}.md`), 'utf8').replace(
      /^language: (.+)$/m,
      `language: $1\ndocument-style: ${style}`,
    ),
  );
  const pdf = md.replace(/\.md$/, '.pdf');
  execFileSync(
    'node',
    [join(ROOT, 'packages/markpage/bin/markpage.mjs'), 'pdf', md, '-o', pdf, ...(CHROME ? ['--chrome', CHROME] : [])],
    { stdio: 'pipe' },
  );
  const pages = execFileSync('pdftotext', ['-layout', pdf, '-']).toString().split('\f');
  if (!pages.at(-1)?.trim()) pages.pop(); // the text after the last form feed
  return pages.map(words);
}

async function previewPages(browser, style, lang, scale) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: scale });
  await page.goto(`${URL_BASE}/style.html?from=${style}&lang=${lang}`);
  await page.waitForFunction(() => /\d+ pages?$/.test(document.getElementById('pstatus')?.textContent ?? ''), null, {
    timeout: 120_000,
  });
  const texts = await page
    .frameLocator('#prender')
    .locator('.pagedjs_page')
    .evaluateAll((els) => els.map((e) => e.innerText));
  await page.close();
  return texts.map(words);
}

const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
let failed = 0;
try {
  for (const style of STYLES) {
    for (const lang of LANGS) {
      const cli = cliPages(style, lang);
      for (const scale of SCALES) {
        const preview = await previewPages(browser, style, lang, scale);
        let worst = 1;
        let at = 0;
        for (let i = 0; i < Math.max(cli.length, preview.length); i += 1) {
          const j = jaccard(cli[i] ?? [], preview[i] ?? []);
          if (j < worst) [worst, at] = [j, i + 1];
        }
        const ok = cli.length === preview.length && worst >= MIN_SIMILARITY;
        if (!ok) failed += 1;
        console.log(
          `${ok ? 'ok  ' : 'FAIL'} ${style} ${lang} ×${scale}: CLI ${cli.length} p., aperçu ${preview.length} p.` +
            (at ? `, page la moins semblable ${at} (${worst.toFixed(2)})` : ''),
        );
      }
    }
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
