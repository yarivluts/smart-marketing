import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('Ad page history speaks of changes, not actions', () => {
  it('en: heading, last line and description say change', () => {
    expect(en.Campaigns.historyHeading).toBe('Changes made to this ad');
    expect(en.Campaigns.lastActionAt).toBe('Last change: {at}');
    expect(en.Campaigns.historyDescription).not.toMatch(/action/i);
  });

  it('he: same wording, no "actions" word (U+05E4 U+05E2 U+05D5 U+05DC)', () => {
    const actions = '\u05E4\u05E2\u05D5\u05DC';
    expect(he.Campaigns.historyHeading).not.toContain(actions);
    expect(he.Campaigns.lastActionAt).not.toContain(actions);
    expect(he.Campaigns.historyDescription).not.toContain(actions);
    expect(he.Campaigns.lastActionAt).toContain('{at}');
  });
});
