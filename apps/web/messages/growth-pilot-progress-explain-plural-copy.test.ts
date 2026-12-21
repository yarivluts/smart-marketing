import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Translate = (key: string, values: { done: number; total: number }) => string;
const english = createTranslator({ locale: 'en', messages: en as never }) as unknown as Translate;
const hebrew = createTranslator({ locale: 'he', messages: he as never }) as unknown as Translate;
const KEY = 'GrowthPilot.detail.progressExplain';

describe('item progress line reads right for one or two steps (en + he)', () => {
  it('en: one step and several steps', () => {
    expect(english(KEY, { done: 1, total: 1 })).toContain('1 of 1 step done.');
    expect(english(KEY, { done: 3, total: 6 })).toContain('3 of 6 steps done.');
  });
  it('he: singular, dual and plural step counts', () => {
    expect(hebrew(KEY, { done: 0, total: 1 })).toContain('0 מתוך שלב אחד');
    expect(hebrew(KEY, { done: 1, total: 2 })).toContain('1 מתוך שני שלבים');
    expect(hebrew(KEY, { done: 3, total: 6 })).toContain('3 מתוך 6 שלבים');
  });
});
