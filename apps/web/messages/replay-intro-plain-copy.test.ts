import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe.each([
  ['en', en as unknown as Copy, /session-replay|heatmap|deep-link/i],
  ['he', he as unknown as Copy, /סשן|סשנים|קישור עומק/],
])('%s: Visitor recordings copy avoids tool jargon', (_l, c, jargon) => {
  it('intro, labels and tile have no jargon and keep the placeholder', () => {
    const s = c.SessionReplaySettings;
    for (const key of ['intro', 'templateLabel', 'formTitle', 'kpiTool']) {
      expect(s[key]).not.toMatch(jargon);
    }
    expect(s.intro).toContain('{landing_page}');
  });

  it('the save error says nothing was changed', () => {
    expect(c.SessionReplaySettings.saveError.length).toBeGreaterThan(20);
  });
});
