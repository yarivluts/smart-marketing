import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('the Ads page greets you with its menu name', () => {
  it('English heading matches the menu link and avoids "Performance"', () => {
    expect(en.Campaigns.cockpitTitle).toBe(en.Campaigns.metaTitle);
    expect(en.Campaigns.cockpitTitle).not.toMatch(/performance/i);
  });

  it('Hebrew heading matches the "ads and results" tab and menu wording', () => {
    expect(he.Campaigns.cockpitTitle).toBe(he.Campaigns.tabOverview);
  });
});
