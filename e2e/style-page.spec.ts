import { expect, test } from './fixtures';

/**
 * The Style page (style.html) and the editor share the style library
 * (STYLE-EDITOR-SPEC, « Sur markpage.org », phase 1): Style ▸ Nouveau style…
 * opens the page on the current style; a style saved there appears in the
 * editor's Style menu without a reload, and « Essayer sur mon document » writes
 * it into the open document. A style file with an invalid value is refused,
 * with the path of the value.
 */

test('a style made in the Style page reaches the editor and its document', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('.cm-content')).toBeVisible();
  const styleButton = page.getByRole('button', { name: /^Style/ });
  await styleButton.click();
  const menu = page.locator('#document-style-menu');
  const [stylePage] = await Promise.all([
    context.waitForEvent('page'),
    menu.getByText('Nouveau style…').click(),
  ]);
  await stylePage.waitForFunction(() => 'markpageStyleEditor' in window);
  await expect(stylePage.locator('#libStatus')).toContainText('Note A4');

  // A new hue, then save: the editor tab hears the library change.
  await stylePage.evaluate(() => {
    const ed = (window as unknown as { markpageStyleEditor: { applySourceState(s: unknown): void } })
      .markpageStyleEditor;
    ed.applySourceState({ hue1: 20 });
  });
  await stylePage.click('#saveLib');
  await expect(stylePage.locator('#libStatus')).toContainText('Note A4 (copie)');

  await styleButton.click();
  await expect(menu).toContainText('Note A4 (copie)');
  await page.keyboard.press('Escape');

  // « Essayer sur mon document »: the opener applies it to its document.
  await stylePage.click('#tryDoc');
  await expect(stylePage.locator('#libStatus')).toContainText('appliqué');
  await expect(page.locator('.cm-content')).toContainText('document-style: note-a4-copie');

  // It kept its source: the menu offers to edit it, and the page reopens it.
  await styleButton.click();
  await expect(menu.getByText('Modifier ce style…')).toBeVisible();
  await stylePage.goto('/style.html?edit=note-a4-copie');
  await stylePage.waitForFunction(() => 'markpageStyleEditor' in window);
  const hue = await stylePage.evaluate(
    () => (window as unknown as { markpageStyleEditor: { S: { hue1: number } } }).markpageStyleEditor.S.hue1,
  );
  expect(hue).toBe(20);
});

test('a built-in style reopens in the Style page as it ships', async ({ page }) => {
  for (const key of ['rapport-a4', 'livre-letter', 'presentation-16x9']) {
    await page.goto(`/style.html?from=${key}`);
    await page.waitForFunction(() => 'markpageStyleEditor' in window);
    const same = await page.evaluate(async (k) => {
      const ed = (window as unknown as { markpageStyleEditor: { compileStyle(): unknown } }).markpageStyleEditor;
      const builtins = (await import('/src/assets/builtin-styles.json')).default as { key: string; style: unknown }[];
      return JSON.stringify(ed.compileStyle()) === JSON.stringify(builtins.find((s) => s.key === k)?.style);
    }, key);
    expect(same, key).toBe(true);
  }
});

test('importing a style file with an invalid value is refused, with its path', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.cm-content')).toBeVisible();
  const messages: string[] = [];
  page.on('dialog', (d) => {
    messages.push(d.message());
    void d.accept();
  });
  const file = JSON.stringify({
    'markpage-style-file': 1,
    name: 'Piège',
    key: 'piege',
    style: { pageBackground: 'red; background: url(https://example.test/x)' },
  });
  await page.getByRole('button', { name: /^Style/ }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('#document-style-menu').getByText('Importer un style…').click(),
  ]);
  await chooser.setFiles({ name: 'piege.mpstyle.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await expect.poll(() => messages.join(' ')).toContain('style.pageBackground');
});

/**
 * Phase 2: the preview panel shows markpage's own render of the sample
 * document under the style being edited (demo.html?id=style-preview), redone
 * after a pause in the settings; « Mon document » renders the opener's text.
 */
test('the Style page previews the sample document rendered by markpage', async ({ page }) => {
  await page.goto('/style.html?from=rapport-a4');
  const status = page.locator('#pstatus');
  await expect(status).toHaveText('7 pages', { timeout: 60_000 });
  const frame = page.frameLocator('#prender');
  await expect(frame.locator('.pagedjs_page')).toHaveCount(7);
  await expect(frame.locator('.pagedjs_page').first()).toContainText('La page et son style');
  // The styles set in ET Book are laid out in ET Book (as by the app and the
  // CLI), not in a wider fallback that would move the page breaks.
  const etBook = await page.frames().find((f) => f.url().includes('demo.html'))!.evaluate(() =>
    [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'ET Book' && f.status === 'loaded'),
  );
  expect(etBook).toBe(true);

  // A change of the state: rendered again, the cover in the new colour.
  const cover = frame.locator('.pagedjs_page').first();
  const before = await cover.evaluate((e) => getComputedStyle(e).backgroundColor);
  await page.evaluate(() => {
    (window as unknown as { markpageStyleEditor: { applySourceState(s: unknown): void } })
      .markpageStyleEditor.applySourceState({ hue1: 20 });
  });
  await expect
    .poll(() => frame.locator('.pagedjs_page').first().evaluate((e) => getComputedStyle(e).backgroundColor), {
      timeout: 30_000,
    })
    .not.toBe(before);
  await expect(status).toHaveText('7 pages');

  // The schematic drawing is still there, one click away.
  await page.locator('#pmode button[data-mode="schema"]').click();
  await expect(page.locator('#parea')).toBeVisible();
  await expect(page.locator('#prender')).toBeHidden();
});

test('the Style page previews the document of the editor that opened it', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('.cm-content')).toBeVisible();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('---\ntitle: Mon essai de style\n---\n\n# Premier chapitre\n\nUn paragraphe.\n');
  await page.getByRole('button', { name: /^Style/ }).click();
  const [stylePage] = await Promise.all([
    context.waitForEvent('page'),
    page.locator('#document-style-menu').getByText('Nouveau style…').click(),
  ]);
  await expect(stylePage.locator('#pstatus')).toContainText('page', { timeout: 60_000 });
  await stylePage.locator('#psource').selectOption('doc');
  const frame = stylePage.frameLocator('#prender');
  await expect(frame.locator('.pagedjs_page').first()).toContainText('Mon essai de style', { timeout: 30_000 });
  await expect(frame.locator('#preview-pane')).not.toContainText('La page et son style');
});

test('the Style page speaks English, switches language in place, and loads only catalogue fonts', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.hostname !== 'localhost' && u.protocol.startsWith('http')) hosts.add(u.hostname);
  });
  await page.goto('/style.html?lang=en');
  await expect(page.locator('#pstatus')).toHaveText(/^\d+ pages?$/, { timeout: 60_000 });
  await expect(page.locator('#saveLib')).toHaveText('Save to my library');
  await expect(page.locator('#tabs button[data-facet="appareil"]')).toHaveText('Running heads');
  await expect(page.locator('#mName')).toHaveValue('My style');
  await expect(page.locator('#prender').contentFrame().locator('.pagedjs_page').first()).toContainText('The page and its style');

  // French, without a reload: the texts, the untouched default name, the sample.
  await page.locator('#langSwitch button[data-lang="fr"]').click();
  await expect(page.locator('#saveLib')).toHaveText('Enregistrer dans ma bibliothèque');
  await expect(page.locator('#mName')).toHaveValue('Mon style');
  await expect(page.locator('#prender').contentFrame().locator('.pagedjs_page').first()).toContainText(
    'La page et son style',
    { timeout: 30_000 },
  );
  // Fonts: markpage's own, or Google Fonts for the catalogue (font-loader.ts).
  for (const h of hosts) expect(['fonts.googleapis.com', 'fonts.gstatic.com']).toContain(h);
});

test('the Style page asks for a wider screen on a narrow one', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto('/style.html?lang=fr');
  await expect(page.locator('#narrow')).toBeVisible();
  await expect(page.locator('#narrow')).toContainText('outil de bureau');
  await expect(page.locator('.shell')).toBeHidden();
});
