import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

// A rejected ads / web page / audience line must not be a dead end: it names the button for something else.
type Pilot = Record<'ads' | 'landing' | 'audience', { status: { rejected: string } }> & {
  targets: { newTarget: string };
  detail: { suggestionsTitle: string };
};
const enP = en.GrowthPilot as unknown as Pilot;
const heP = he.GrowthPilot as unknown as Pilot;

describe('rejected approval lines point to the next step', () => {
  for (const key of ['ads', 'landing', 'audience'] as const) {
    it(`${key} (en) names "Suggestions for changes", not the new-idea button`, () => {
      expect(enP[key].status.rejected).toContain(`"${enP.detail.suggestionsTitle}"`);
      expect(enP[key].status.rejected).not.toContain(enP.targets.newTarget);
    });
    it(`${key} (he) names the Hebrew button, with no Latin words`, () => {
      const line = heP[key].status.rejected;
      expect(line).toContain(`"${heP.detail.suggestionsTitle}"`);
      expect(line).not.toContain(heP.targets.newTarget);
      expect(line).not.toMatch(/[A-Za-z]/);
    });
  }
});
