import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('Ad Studio "scenes not ready" reason', () => {
  it('says video scenes, not clips, in English like the neighbouring "a scene failed"', () => {
    expect(en.AdStudio.autopilot.reason.clips_not_ready).toBe('video scenes not ready yet');
    expect(en.AdStudio.autopilot.reason.clip_failed).toBe('a scene failed');
  });

  it('keeps a Hebrew reason for the same key', () => {
    expect(he.AdStudio.autopilot.reason.clips_not_ready.length).toBeGreaterThan(0);
  });
});
