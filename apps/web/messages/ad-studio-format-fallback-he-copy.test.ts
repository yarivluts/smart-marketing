import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew ad preview note about a borrowed image format', () => {
  const t = createTranslator({ locale: 'he', messages: he, namespace: 'AdStudio.preview' });

  it.each([
    ['square', 'ריבוע'],
    ['portrait', 'לאורך'],
    ['story', 'סטורי'],
    ['landscape', 'לרוחב'],
  ])('names the %s format as a format, not as a bare noun glued to "the image of"', (format, word) => {
    const text = t('formatFallback', { format });
    expect(text).toContain(`בפורמט ${word}`);
    expect(text).not.toContain('תמונת ה');
  });

  it('never leaves an empty gap for an unknown format', () => {
    expect(t('formatFallback', { format: 'mystery' })).toContain('בפורמט אחר');
  });
});
