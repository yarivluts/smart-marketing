import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('MCP consent screen speaks plainly', () => {
  for (const [name, lang] of [
    ['en', en],
    ['he', he],
  ] as const) {
    it(`avoids "cohorts"/"metrics" jargon and says nothing can be changed (${name})`, () => {
      const c = lang.McpConsent;
      const jargon = name === 'en' ? /cohort|metrics|query/i : /קבוצות עוקבים|מדדים/;
      expect(c.description).not.toMatch(jargon);
      expect(c.scopeReadDescription).not.toMatch(jargon);
      expect(c.description).toMatch(name === 'en' ? /cannot change anything/ : /לא יכולה לשנות דבר/);
    });
  }
});

describe('MCP consent screen titles and no-access line avoid developer words', () => {
  for (const [name, lang] of [
    ['en', en],
    ['he', he],
  ] as const) {
    it(`title, heading and no-access line have no "MCP" or permission codes (${name})`, () => {
      const c = lang.McpConsent;
      for (const text of [c.metaTitle, c.heading, c.noEligibleProjects]) {
        expect(text).not.toMatch(/MCP|mcp\.read/);
      }
      expect(c.heading).toMatch(name === 'en' ? /AI app/ : /אפליקציית AI/);
    });
  }
});

describe('MCP consent screen invalid-link line gives a next step', () => {
  for (const [name, lang] of [
    ['en', en],
    ['he', he],
  ] as const) {
    it(`says nothing was connected and to start again from the AI app (${name})`, () => {
      const text = lang.McpConsent.invalidRequest;
      expect(text).not.toMatch(/authorization|הרשאה/i);
      expect(text).toMatch(name === 'en' ? /Nothing was connected.*start the connection again/ : /דבר לא חובר.*התחילו את החיבור מחדש/);
    });
  }
});
