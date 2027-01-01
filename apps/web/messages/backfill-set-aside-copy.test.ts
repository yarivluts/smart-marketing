import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('Backfill progress line', () => {
  it('says "set aside", like the other import lines, not "quarantined"', () => {
    expect(en.Backfill.progressLine).toContain('{quarantined} set aside');
    expect(en.Backfill.progressLine.endsWith('quarantined')).toBe(false);
  });

  it('uses the same Hebrew wording as the other import lines', () => {
    expect(he.Backfill.progressLine).toContain('{quarantined} ' + he.ProjectPlugins.runChartQuarantined);
  });
});
