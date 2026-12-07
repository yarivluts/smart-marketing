import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe.each([
  ['en', en as unknown as Copy],
  ['he', he as unknown as Copy],
])('%s: organization plugin page uses its menu name', (_l, c) => {
  it('tab title and heading match the menu link', () => {
    expect(c.PluginRegistry.metaTitle).toBe(c.OrgDetailPage.pluginRegistryLink);
    expect(c.PluginRegistry.title).toBe(c.OrgDetailPage.pluginRegistryLink);
  });
});
