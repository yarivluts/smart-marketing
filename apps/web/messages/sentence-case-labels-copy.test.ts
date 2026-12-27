import { describe, expect, it } from 'vitest';
import en from './en.json';

describe('ads and goals labels use sentence case like their neighbours', () => {
  it('writes the daily budget column, click total and goal target button in sentence case', () => {
    expect(en.Campaigns.columnDailyBudget).toBe('Daily budget');
    expect(en.Campaigns.analyticsTotalClicks).toBe('Total clicks');
    expect(en.Goals.editTarget).toBe('Adjust target');
  });
});
