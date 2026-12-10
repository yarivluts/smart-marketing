import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { minutesAgoCount } from '../lib/orgs/ingest-health-view';
import en from './en.json';
import he from './he.json';

type Translate = (key: string, values: Record<string, string | number>) => string;
const hebrew = createTranslator({ locale: 'he', messages: he as never }) as unknown as Translate;
const english = createTranslator({ locale: 'en', messages: en as never }) as unknown as Translate;
const queued = (minutes: number) => ({ clientId: 'c1', kind: 'k', environment: 'prod', minutes });

describe('Data health minutes read right for one minute and for many', () => {
  it('rounds to a whole count, 0 meaning under a minute', () => {
    expect(minutesAgoCount(0.4)).toBe(0);
    expect(minutesAgoCount(1.2)).toBe(1);
    expect(minutesAgoCount(7.6)).toBe(8);
  });

  it('en', () => {
    expect(english('IngestHealth.freshnessLabel', { minutes: 0 })).toMatch(/less than a minute ago/);
    expect(english('IngestHealth.freshnessLabel', { minutes: 1 })).toMatch(/1 minute ago$/);
    expect(english('IngestHealth.freshnessLabel', { minutes: 5 })).toMatch(/5 minutes ago$/);
    expect(english('IngestHealth.queuedMessageSummary', queued(1))).toMatch(/1 minute$/);
    expect(english('IngestHealth.queuedMessageSummary', queued(3))).toMatch(/3 minutes$/);
  });

  it('the last-batch tile never prints "<1" or an abbreviation', () => {
    expect(english('IngestHealth.kpiLastBatchValue', { minutes: 0 })).toBe('Under a minute ago');
    expect(english('IngestHealth.kpiLastBatchValue', { minutes: 1 })).toBe('1 minute ago');
    expect(english('IngestHealth.kpiLastBatchValue', { minutes: 6 })).toBe('6 minutes ago');
    expect(hebrew('IngestHealth.kpiLastBatchValue', { minutes: 0 })).toBe('לפני פחות מדקה');
    expect(hebrew('IngestHealth.kpiLastBatchValue', { minutes: 1 })).toBe('לפני דקה');
    expect(hebrew('IngestHealth.kpiLastBatchValue', { minutes: 2 })).toBe('לפני שתי דקות');
    expect(hebrew('IngestHealth.kpiLastBatchValue', { minutes: 6 })).toBe('לפני 6 דקות');
  });

  it('he never glues a number to a plural noun for 1 or 2', () => {
    for (const key of ['IngestHealth.freshnessLabel', 'IngestHealth.queuedMessageSummary']) {
      expect(hebrew(key, queued(1))).not.toMatch(/1 דקות/);
      expect(hebrew(key, queued(1))).toMatch(/דקה/);
      expect(hebrew(key, queued(2))).toMatch(/שתי דקות/);
      expect(hebrew(key, queued(0))).toMatch(/פחות מדקה/);
      expect(hebrew(key, queued(5))).toMatch(/5 דקות/);
    }
  });
});
