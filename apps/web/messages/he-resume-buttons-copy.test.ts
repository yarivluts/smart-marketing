import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew pause/resume buttons speak to everyone', () => {
  it('uses the plural imperative and the hints name the same word', () => {
    const a = he.AdStudio.autopilot;
    expect(a.resume).toBe('המשיכו');
    expect(a.pausedHint).toContain('"המשיכו"');
    const h = he.GrowthPilot.header;
    expect(h.resume).toBe('המשיכו');
    expect(h.pause).toBe('השהו');
    expect(h.pausedHint).toContain('"המשיכו"');
  });
});
