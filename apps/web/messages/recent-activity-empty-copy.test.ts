import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('the empty "Recent activity" box says what will appear there', () => {
  for (const [name, lang] of [
    ['en', en],
    ['he', he],
  ] as const) {
    it(`explains that changes will show up, not just that nothing happened (${name})`, () => {
      const text = lang.OrgDetailPage.recentActivityEmpty;
      expect(text).toMatch(name === 'en' ? /shows up here/ : /יופיע כאן/);
      expect(text.length).toBeGreaterThan(30);
    });
  }
});
