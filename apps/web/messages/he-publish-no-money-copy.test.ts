import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Growth Pilot publish card, Hebrew', () => {
  it('says no money goes out, matching the budget hint wording', () => {
    const text = he.GrowthPilot.publish.description;
    expect(text).toContain('שום כסף לא יוצא עד שתפעילו');
    expect(text).not.toContain('לא מוצא');
  });
});
