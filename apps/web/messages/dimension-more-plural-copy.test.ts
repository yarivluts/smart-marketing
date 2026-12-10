import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Translate = (key: string, values: { count: number }) => string;
const hebrew = createTranslator({ locale: 'he', messages: he as never }) as unknown as Translate;
const english = createTranslator({ locale: 'en', messages: en as never }) as unknown as Translate;

describe('"+N more" under breakdown lists reads right for one and for many', () => {
  it.each(['Feedback', 'ChurnReasons', 'IntentQuality', 'Firmographics'])('%s.dimensionMore', (ns) => {
    const key = `${ns}.dimensionMore`;
    expect(english(key, { count: 1 })).toBe('+1 more');
    expect(english(key, { count: 4 })).toBe('+4 more');
    // Hebrew says "one more" in words, never "1" glued to a plural word.
    expect(hebrew(key, { count: 1 })).not.toMatch(/\d/);
    expect(hebrew(key, { count: 4 })).toMatch(/^\+4 /);
  });
});
