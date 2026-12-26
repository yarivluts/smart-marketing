import { describe, expect, it } from 'vitest';
import enMessages from '@/messages/en.json';
import heMessages from '@/messages/he.json';

// The scan accepts a bare domain (https:// is added for the person), so the error
// must not tell a newcomer to type a protocol they have never heard of.
describe('site scan invalid address message', () => {
  it.each([
    ['en', enMessages.AdStudio.siteScroll.errors.invalid_url],
    ['he', heMessages.AdStudio.siteScroll.errors.invalid_url],
  ] as const)('%s: gives an example instead of demanding https://', (_locale, text) => {
    expect(text).not.toMatch(/https?:\/\//i);
    expect(text).toContain('mysite.com');
  });
});
