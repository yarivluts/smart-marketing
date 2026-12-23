import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const sections = ['AppShell', 'AccountStatus', 'DashboardPage', 'Invite'] as const;

describe('sign-out failure line', () => {
  it('says you are still signed in and to try again before suggesting the connection (en)', () => {
    for (const s of sections) {
      const line = en[s].signOutFailed;
      expect(line).toMatch(/still signed in/);
      expect(line.indexOf('Try again in a minute')).toBeGreaterThan(-1);
      expect(line.indexOf('Try again in a minute')).toBeLessThan(line.indexOf('internet'));
      expect(line).toMatch(/If it keeps failing/);
    }
  });
  it('keeps the same order in Hebrew', () => {
    for (const s of sections) {
      const line = he[s].signOutFailed;
      expect(line.indexOf('נסו שוב')).toBeGreaterThan(-1);
      expect(line.indexOf('נסו שוב')).toBeLessThan(line.indexOf('אינטרנט'));
    }
  });
});
