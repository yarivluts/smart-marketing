import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';

describe('English ad preview note about a borrowed image format', () => {
  const t = createTranslator({ locale: 'en', messages: en, namespace: 'AdStudio.preview' });

  it('names a known format', () => {
    expect(t('formatFallback', { format: 'story' })).toContain('Showing the story image');
  });

  it('never leaves a double space for an unknown format', () => {
    const text = t('formatFallback', { format: 'mystery' });
    expect(text).not.toMatch(/\s{2,}/);
    expect(text).toContain('Showing the other-format image');
  });
});
