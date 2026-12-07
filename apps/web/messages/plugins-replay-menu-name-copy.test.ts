import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe.each([
  ['en', en as unknown as Copy],
  ['he', he as unknown as Copy],
])('%s: Plugins and Session replay pages use their menu names', (_l, c) => {
  it('Plugins page tab title and heading match the menu link', () => {
    expect(c.ProjectPlugins.metaTitle).toBe(c.OrgDetailPage.projectPluginsLink);
    expect(c.ProjectPlugins.title).toContain(c.OrgDetailPage.projectPluginsLink);
    expect(c.ProjectPlugins.title).toContain('{projectName}');
  });

  it('Session replay page tab title and heading match the menu link', () => {
    expect(c.SessionReplaySettings.metaTitle).toBe(c.OrgDetailPage.projectSessionReplayLink);
    expect(c.SessionReplaySettings.title).toContain(c.OrgDetailPage.projectSessionReplayLink);
    expect(c.SessionReplaySettings.title).toContain('{projectName}');
  });
});
