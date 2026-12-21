import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Values = { promoters: number; passives: number; detractors: number; total: number };
type Translate = (key: string, values: Values) => string;
const english = createTranslator({ locale: 'en', messages: en as never }) as unknown as Translate;
const hebrew = createTranslator({ locale: 'he', messages: he as never }) as unknown as Translate;

describe('NPS breakdown line counts read right for one (en + he)', () => {
  it('en: one response, one promoter', () => {
    const out = english('Feedback.npsBreakdownLine', { promoters: 1, passives: 0, detractors: 2, total: 1 });
    expect(out).toContain('1 promoter (');
    expect(out).toContain('0 passives');
    expect(out).toContain('2 detractors');
    expect(out).toContain('1 response in all');
  });
  it('he: one response uses the singular form', () => {
    const out = hebrew('Feedback.npsBreakdownLine', { promoters: 1, passives: 3, detractors: 1, total: 1 });
    expect(out).toContain('מקדם אחד');
    expect(out).toContain('מלעיז אחד');
    expect(out).toContain('תגובה אחת');
    expect(out).toContain('3 ניטרליים');
  });
});
