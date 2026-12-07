import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Translate = (key: string, values: { value: number }) => string;
const hebrew = createTranslator({ locale: 'he', messages: he as never, namespace: 'Support' }) as unknown as Translate;
const english = createTranslator({ locale: 'en', messages: en as never, namespace: 'Support' }) as unknown as Translate;

describe('support durations are grammatical in both languages', () => {
  it.each([
    ['durationSeconds', 1, 'שנייה אחת', '1 second'],
    ['durationSeconds', 2, 'שתי שניות', '2 seconds'],
    ['durationSeconds', 30, '30 שניות', '30 seconds'],
    ['durationMinutes', 1, 'דקה אחת', '1 minute'],
    ['durationMinutes', 2, 'שתי דקות', '2 minutes'],
    ['durationMinutes', 15, '15 דקות', '15 minutes'],
    ['durationHours', 1, 'שעה אחת', '1 hour'],
    ['durationHours', 2, 'שעתיים', '2 hours'],
    ['durationHours', 5, '5 שעות', '5 hours'],
  ] as const)('%s with %s', (key, value, heText, enText) => {
    expect(hebrew(key, { value })).toBe(heText);
    expect(english(key, { value })).toBe(enText);
  });

  it('never prints a bare "1 <plural noun>" in Hebrew', () => {
    for (const key of ['durationSeconds', 'durationMinutes', 'durationHours'] as const) {
      expect(hebrew(key, { value: 1 })).not.toMatch(/^1 /);
    }
  });
});
