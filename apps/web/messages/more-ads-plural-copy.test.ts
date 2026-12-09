import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Translate = (key: string, values: { count: number }) => string;
const hebrew = createTranslator({ locale: 'he', messages: he as never }) as unknown as Translate;
const english = createTranslator({ locale: 'en', messages: en as never }) as unknown as Translate;

describe('"more ads" reads right for one ad and for many', () => {
  it.each(['CampaignOps.moreCampaigns', 'Campaigns.chartsMoreCampaigns'])('%s', (key) => {
    expect(english(key, { count: 1 })).toBe('+1 more ad');
    expect(english(key, { count: 4 })).toBe('+4 more ads');
    // Hebrew says "one more ad" in words, never "1" glued to a plural noun.
    expect(hebrew(key, { count: 1 })).not.toMatch(/\d/);
    expect(hebrew(key, { count: 4 })).toMatch(/^\+4 /);
  });
});
