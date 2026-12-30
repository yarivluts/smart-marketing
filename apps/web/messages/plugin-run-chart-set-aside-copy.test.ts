import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe('Plugin sync run chart: same words as the line above it', () => {
  it('en: the chart series says "Set aside", not "Quarantined"', () => {
    const m = (en as unknown as Copy).ProjectPlugins;
    expect(m.runChartQuarantined).toBe('Set aside');
    expect(m.sourceRunCountsLine).toContain(m.runChartQuarantined.toLowerCase());
  });

  it('he: the chart series says "הועברו הצידה", not "בהסגר"', () => {
    const m = (he as unknown as Copy).ProjectPlugins;
    expect(m.runChartQuarantined).toBe('הועברו הצידה');
    expect(m.sourceRunCountsLine).toContain(m.runChartQuarantined);
  });
});
