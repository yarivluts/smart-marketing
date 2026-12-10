import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

// The "within N days" chip on a customer group must read right for one or two days, not "in 7d" / a
// number glued to a plural. Hebrew is written as escapes: Hebrew stays out of code files.
const t = (locale: 'en' | 'he', messages: object, days: number) =>
  createTranslator({ locale, messages, namespace: 'Segments' } as never)('eventChipWithin' as never, { days } as never) as string;

describe('Customer group "within days" chip', () => {
  it('spells days out in English with a singular', () => {
    expect(t('en', en, 1)).toBe('in 1 day');
    expect(t('en', en, 7)).toBe('in 7 days');
  });

  it('uses proper one, two and many forms in Hebrew', () => {
    expect(t('he', he, 1)).toBe('\u05d1\u05d9\u05d5\u05dd \u05d0\u05d7\u05d3');
    expect(t('he', he, 2)).toBe('\u05d1\u05d9\u05d5\u05de\u05d9\u05d9\u05dd');
    expect(t('he', he, 30)).toBe('\u05d1-30 \u05d9\u05de\u05d9\u05dd');
  });
});
