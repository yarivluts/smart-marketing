import { describe, expect, it } from 'vitest';
import en from './en.json';

const KEYS = [
  'spendHeading',
  'spendTotalLabel',
  'chartsSpendByChannel',
  'chartsSpendByCampaign',
  'chartsSpendCenterLabel',
  'spendAvgDailyLabel',
  'spendUnavailableTitle',
  'spendChartLabel',
] as const;

describe('Ads & results: money spent in plain words', () => {
  it('labels say "money spent" or "average", not "spend" or "Avg."', () => {
    const c = en.Campaigns as unknown as Record<string, string>;
    for (const key of KEYS) {
      expect(c[key], key).not.toMatch(/\bspend\b|\bAvg\b/i);
    }
  });
});
