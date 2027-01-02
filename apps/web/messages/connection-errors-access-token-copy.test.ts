import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const KEYS = [
  'auth_failed',
  'account_not_found',
  'permission_denied',
  'page_not_accessible',
] as const;

describe('ad connection errors use the same word as the form field', () => {
  it('en: errors say "access token", matching the "Access token" field', () => {
    expect(en.Connections.fields.accessToken.label).toBe('Access token');
    for (const key of KEYS) {
      expect(en.Connections.reasons[key], key).toMatch(/access token/);
      expect(en.Connections.reasons[key], key).not.toMatch(/access key/);
    }
  });

  it('he: errors say "טוקן הגישה" and the field label has a Hebrew name', () => {
    expect(he.Connections.fields.accessToken.label).toMatch(/טוקן גישה/);
    for (const key of KEYS) {
      expect(he.Connections.reasons[key], key).toMatch(/טוקן/);
      expect(he.Connections.reasons[key], key).not.toMatch(/מפתח/);
    }
  });
});
