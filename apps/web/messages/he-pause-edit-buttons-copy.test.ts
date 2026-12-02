import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew pause and edit-layout buttons speak to everyone', () => {
  it('uses the plural imperative for the automation and ad pause buttons', () => {
    expect(he.Automation.killSwitchEngageButton).toBe('השהו את כל האוטומציה');
    expect(he.Campaigns.pauseButton).toBe('השהו מודעה');
  });

  it('the empty-board hint quotes the exact name of the edit button', () => {
    expect(he.Boards.noTiles).toContain(`"${he.Boards.editLayoutButton}"`);
  });
});
