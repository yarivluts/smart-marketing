import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Dict = Record<string, Record<string, string>>;

const KEYS = ['proposeDraftInvalidCountriesError', 'proposeMetaAdSetTargetingEditCountriesRequiredError'];

function section(messages: unknown): Record<string, string> {
  const found = Object.values(messages as Dict).find((s) => s && KEYS.every((k) => k in s));
  if (!found) throw new Error('section not found');
  return found;
}

describe('country-required errors give an example', () => {
  it.each(KEYS)('%s shows the two-letter format in English', (key) => {
    expect(section(en)[key]).toMatch(/two-letter code, for example US or IL/);
  });
  it.each(KEYS)('%s shows the two-letter format in Hebrew', (key) => {
    expect(section(he)[key]).toMatch(/US/);
    expect(section(he)[key]).toMatch(/IL/);
  });
});
