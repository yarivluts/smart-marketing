import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Translate = (key: string, values: { count: number }) => string;
const hebrew = createTranslator({ locale: 'he', messages: he as never }) as unknown as Translate;
const english = createTranslator({ locale: 'en', messages: en as never }) as unknown as Translate;

describe('people counts are grammatical in both languages', () => {
  it.each([
    [1, 'אדם אחד', '1 person'],
    [2, 'שני אנשים', '2 people'],
    [37, '37 אנשים', '37 people'],
  ] as const)('cohort size %s', (count, heText, enText) => {
    expect(hebrew('CohortRetention.cohortSizeSublabel', { count })).toBe(heText);
    expect(english('CohortRetention.cohortSizeSublabel', { count })).toBe(enText);
  });

  it('funnel step sentence reads right for one person', () => {
    expect(hebrew('Funnel.stepCustomerCount', { count: 1 })).toBe('אדם אחד הגיע לשלב זה לפי הסדר');
    expect(english('Funnel.stepCustomerCount', { count: 1 })).toBe('1 person reached this stage in order');
    expect(hebrew('Funnel.stepCustomerCount', { count: 5 })).toBe('5 אנשים הגיעו לשלב זה לפי הסדר');
  });
});
