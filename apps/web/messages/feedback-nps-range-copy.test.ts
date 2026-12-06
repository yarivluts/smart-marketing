import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe('Feedback empty state: NPS range is accurate', () => {
  it('en: says the score runs from -100 to 100, not 0 to 100', () => {
    const text = (en as unknown as Copy).Feedback.npsEmptyDetail;
    expect(text).toMatch(/-100 to 100/);
    expect(text).not.toMatch(/(?<!-)\b0 to 100/);
  });

  it('he: says the score runs from minus 100 to 100', () => {
    const text = (he as unknown as Copy).Feedback.npsEmptyDetail;
    expect(text).toMatch(/ממינוס 100 עד 100/);
  });
});
