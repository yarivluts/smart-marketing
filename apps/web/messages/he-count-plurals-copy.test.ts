import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Translate = (key: string, values: { count: number }) => string;
const hebrew = createTranslator({ locale: 'he', messages: he as never }) as unknown as Translate;
const english = createTranslator({ locale: 'en', messages: en as never }) as unknown as Translate;

describe('counts next to a noun read right for one item in both languages', () => {
  it.each([
    ['IngestHealth.flowWarehouseSub', 1, 'רשומה אחת נקלטה', '1 record received'],
    ['IngestHealth.flowWarehouseSub', 12, '12 רשומות נקלטו', '12 records received'],
    ['AdStudio.review.searchKeywords', 1, 'מילת מפתח אחת', '1 keyword'],
    ['AdStudio.review.searchKeywords', 8, '8 מילות מפתח', '8 keywords'],
    ['AdShare.requests.changesSummaryScenes', 1, 'סצנה אחת עודכנה', '1 updated scene'],
    ['AdShare.requests.changesSummaryScenes', 3, '3 סצנות עודכנו', '3 updated scenes'],
    ['AdShare.requests.changesSummaryConcepts', 1, 'רעיון תמונה אחד עודכן', '1 updated image concept'],
    ['AdShare.requests.changesSummaryConcepts', 4, '4 רעיונות תמונה עודכנו', '4 updated image concepts'],
  ] as const)('%s with %s', (key, count, heText, enText) => {
    expect(hebrew(key, { count })).toBe(heText);
    expect(english(key, { count })).toBe(enText);
  });
});
