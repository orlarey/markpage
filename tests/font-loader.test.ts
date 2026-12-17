import { describe, expect, it } from 'vitest';

import { findFont, getFontCatalog, googleCssUrl, settingsFontFamilies } from '../src/font-loader';
import { DEFAULT_SETTINGS } from '../src/settings';

describe('settingsFontFamilies', () => {
  it('includes per-element font overrides as well as the global trio', () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.styles.body.family = 'EB Garamond';
    settings.styles.h1.family = 'Inter';

    expect(settingsFontFamilies(settings)).toEqual([
      'Roboto Condensed',
      'Roboto Mono',
      'EB Garamond',
      'Inter',
    ]);
  });

  it('trims overrides and ignores empty or duplicate families', () => {
    const settings = structuredClone(DEFAULT_SETTINGS);
    settings.styles.body.family = '  Lora  ';
    settings.styles.h1.family = 'Roboto Condensed';
    settings.styles.h2.family = '   ';

    expect(settingsFontFamilies(settings)).toEqual([
      'Roboto Condensed',
      'Roboto Mono',
      'Lora',
    ]);
  });
});

describe('googleCssUrl', () => {
  it('asks for the italic faces of every Google family that has them', () => {
    expect(googleCssUrl(findFont('Source Serif 4')!)).toBe(
      'https://fonts.googleapis.com/css2?family=Source+Serif+4:ital,wght@0,400;0,600;0,700;1,400;1,600;1,700&display=swap',
    );
    for (const f of getFontCatalog()) {
      if (f.bundled || f.custom) continue;
      expect(googleCssUrl(f).includes(':ital,wght@'), f.name).toBe(f.italic !== false);
    }
  });

  it('asks only for the upright faces of a family without italics (Fira Code)', () => {
    expect(googleCssUrl(findFont('Fira Code')!)).toBe(
      'https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500&display=swap',
    );
  });
});
