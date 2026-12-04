import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew run and filter buttons speak to everyone', () => {
  it('uses the plural command form', () => {
    expect(he.RecordFeed.filterApply).toBe('סננו');
    expect(he.ProjectPlugins.sourceRunButton).toBe('הריצו עכשיו');
  });
});
