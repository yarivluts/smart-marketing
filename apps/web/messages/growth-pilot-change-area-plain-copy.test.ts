import { describe, expect, it } from 'vitest';
import en from './en.json';

describe('Growth Pilot "ask for a change" area names', () => {
  const detail = en.GrowthPilot.detail;

  it('names the audience as who sees the ads, like the rest of the page', () => {
    expect(detail.change.areaLabel.audience).toBe('Who sees the ads');
    expect(detail.areas.audience).not.toMatch(/\baudience\b/i);
  });

  it('reads as a sentence for every area in the in-progress line', () => {
    for (const area of Object.values(detail.areas)) {
      const line = detail.inProgressChange.replace('{area}', area);
      expect(line).not.toMatch(/to the (the|who)\b/);
      expect(line).toMatch(/^You asked for a change to (the ads|the web page|who sees the ads):/);
    }
  });
});
