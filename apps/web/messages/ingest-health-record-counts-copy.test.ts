import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Translate = (key: string, values: Record<string, string | number>) => string;
const hebrew = createTranslator({ locale: 'he', messages: he as never }) as unknown as Translate;
const english = createTranslator({ locale: 'en', messages: en as never }) as unknown as Translate;
const row = (t: Translate, count: number) =>
  t('IngestHealth.orchestrationFreshnessRow', { table: 'T', count, freshness: 'F' });
const line = (t: Translate, count: number) =>
  t('IngestHealth.warehouseFreshnessLine', { latestLandedAt: 'D', count, environment: 'E' });

describe('ingest health counts are grammatical in both languages', () => {
  it.each([
    [1, '1 row', 'שורה אחת'],
    [2, '2 rows', 'שתי שורות'],
    [40, '40 rows', '40 שורות'],
  ] as const)('freshness row %s', (count, enText, heText) => {
    expect(row(english, count)).toContain(`T: ${enText} ·`);
    expect(row(hebrew, count)).toContain(`T: ${heText} ·`);
  });

  it.each([
    [1, '(1 record in', '(רשומה אחת בסביבת'],
    [2, '(2 records in', '(שתי רשומות בסביבת'],
    [40, '(40 records in', '(40 רשומות בסביבת'],
  ] as const)('warehouse line %s', (count, enText, heText) => {
    expect(line(english, count)).toContain(enText);
    expect(line(hebrew, count)).toContain(heText);
  });
});
