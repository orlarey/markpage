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
