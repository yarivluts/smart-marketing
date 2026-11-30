import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Studio = { siteScroll: { errors: Record<string, string> } };

const CODES = ['invalid_url', 'address_blocked', 'site_unreachable', 'demo_access_required', 'login_failed'];

describe('inside-product screen errors use plain words', () => {
  for (const [name, lang] of [
    ['en', en],
    ['he', he],
  ] as const) {
    const errors = (lang.AdStudio as unknown as Studio).siteScroll.errors;
    it(`has every code and none is empty (${name})`, () => {
      for (const code of CODES) expect(errors[code]?.length).toBeGreaterThan(10);
    });
  }

  it('avoids URL, host, scan, credentials and "sales pages" shorthand (en)', () => {
    const errors = (en.AdStudio as unknown as Studio).siteScroll.errors;
    for (const code of CODES) expect(errors[code]).not.toMatch(/\bURL\b|\bhost\b|scann|credentials|inside-product pages/i);
    expect(errors.address_blocked).toMatch(/public address/);
    expect(errors.login_failed).toMatch(/password/);
  });

  it('keeps the explanations for the sign-in failures (he)', () => {
    const errors = (he.AdStudio as unknown as Studio).siteScroll.errors;
    expect(errors.login_failed).toMatch(/הסיסמה/);
    expect(errors.address_blocked).toMatch(/GrowthOS/);
  });
});
