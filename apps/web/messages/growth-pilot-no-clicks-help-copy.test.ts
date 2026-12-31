import { describe, expect, it } from 'vitest';
import en from './en.json';

describe('Growth Pilot suggestion settings: "nobody clicks" help', () => {
  it('reads as a full sentence', () => {
    const help = en.GrowthPilot.settings.fields.noClicksMinImpressions.help;
    expect(help).toBe('With fewer views than this, it is still too early to say that nobody clicks.');
    expect(help).not.toMatch(/no clicks is/);
  });
});
