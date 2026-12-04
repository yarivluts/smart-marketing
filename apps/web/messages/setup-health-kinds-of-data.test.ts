import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = { SetupHealth: { summaryLine: string; ringLabel: string; ringCenter: string; coreLabel: string } };

describe('Setup health headline copy', () => {
  it('speaks of kinds of data, not "setup requirements"', () => {
    for (const m of [en, he] as unknown as Copy[]) {
      const s = m.SetupHealth;
      for (const line of [s.summaryLine, s.ringLabel, s.ringCenter, s.coreLabel]) {
        expect(line).not.toMatch(/requirement/i);
      }
      expect(s.summaryLine).toContain('{connected}');
      expect(s.summaryLine).toContain('{total}');
    }
    expect((en as unknown as Copy).SetupHealth.ringCenter).toBe('kinds of data');
  });
});
