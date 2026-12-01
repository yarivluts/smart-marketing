import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('Ad Studio wide-video format hint uses plain words', () => {
  it('does not use the ad-platform term "in-stream" in either language', () => {
    expect(en.AdStudio.formatHorizontalHint).not.toMatch(/in-stream/i);
    expect(he.AdStudio.formatHorizontalHint).not.toMatch(/in-stream/i);
  });

  it('says the format is a wide video, in both languages', () => {
    expect(en.AdStudio.formatHorizontalHint).toContain('wide');
    expect(he.AdStudio.formatHorizontalHint).toContain('לרוחב');
  });

  it('explains in plain words that the tall format is for phone screens', () => {
    expect(en.AdStudio.formatVerticalHint).toMatch(/tall/i);
    expect(en.AdStudio.formatVerticalHint).toMatch(/phone/);
    expect(he.AdStudio.formatVerticalHint.length).toBeGreaterThan(en.AdStudio.formatVerticalHint.length / 2);
    expect(he.AdStudio.formatVerticalHint).not.toBe(en.AdStudio.formatVerticalHint);
  });
});
