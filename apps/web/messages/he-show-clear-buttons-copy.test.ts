import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew show and clear buttons speak to everyone', () => {
  it('uses the plural imperative, not the bare masculine singular', () => {
    expect(he.RecordFeed.filterClear).toBe('נקו סינון');
    expect(he.Customers.clearSearch).toBe('נקו חיפוש');
    expect(he.CohortRetention.conversionEventClear).toBe('נקו');
    expect(he.Boards.showColumnLabel).toBe('הציגו {column}');
    expect(he.Segments.viewMembers).toBe('הציגו חברים');
    expect(he.Campaigns.quickViewCreatives).toBe('הציגו מודעות');
    expect(he.AdStudio.adHeader.showGoal).toBe('הציגו מטרה');
  });
});
