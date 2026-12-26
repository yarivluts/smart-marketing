import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type M = { AdStudio: Record<string, unknown> };

function find(node: unknown): string | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const o = node as Record<string, unknown>;
  const lp = o.landing_page as Record<string, unknown> | undefined;
  if (lp && typeof lp.blocked_url === 'string') return lp.blocked_url;
  for (const v of Object.values(o)) {
    const r = find(v);
    if (r) return r;
  }
  return undefined;
}

describe('landing page refused-address reason', () => {
  it.each([
    ['en', en],
    ['he', he],
  ])('%s gives an example address instead of demanding https://', (_l, m) => {
    const text = find((m as unknown as M).AdStudio);
    expect(text).toBeDefined();
    expect(text).not.toContain('https://');
    expect(text).toContain('mysite.com');
  });
});
