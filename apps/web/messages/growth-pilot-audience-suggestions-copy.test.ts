import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('Growth Pilot audience suggestions and change hint', () => {
  it('say who sees the ads instead of "audience" (en)', () => {
    const s = en.GrowthPilot.detail.suggestions;
    for (const line of [
      ...Object.values(s.audience_failed),
      ...Object.values(s.audience_declined),
      en.GrowthPilot.detail.change.areaHint.audience,
    ]) {
      expect(line).not.toMatch(/audience/i);
    }
  });

  it('keeps the Hebrew free of the word for "audience"', () => {
    const h = (he as unknown as typeof en).GrowthPilot.detail;
    for (const line of [
      ...Object.values(h.suggestions.audience_failed),
      ...Object.values(h.suggestions.audience_declined),
      h.change.areaHint.audience,
    ]) {
      expect(line).not.toContain('קהל');
    }
  });
});
