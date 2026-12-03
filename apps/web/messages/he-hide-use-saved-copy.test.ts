import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew buttons speak to everyone, and a badge says what happened', () => {
  it('hide and use buttons use the plural', () => {
    expect(he.Segments.hideMembers).toBe('הסתירו חברים');
    expect(he.AdStudio.adHeader.hideGoal).toBe('הסתירו מטרה');
    expect(he.Segments.useSuggestionButton).toBe('השתמשו בזה');
  });

  it('the saved badge states a fact instead of giving an order', () => {
    expect(he.AdStudio.video.instructionsSavedBadge).toBe('נשמר בסרטון');
  });
});
