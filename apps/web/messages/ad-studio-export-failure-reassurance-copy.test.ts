import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

// A failed upload must say nothing went out and what to do next, not just that it "failed".
describe('Ad Studio export failures say nothing was uploaded', () => {
  const enFail = (en.AdStudio as unknown as { exportFailure: Record<string, string> }).exportFailure;
  const heFail = (he.AdStudio as unknown as { exportFailure: Record<string, string> }).exportFailure;

  it.each(['rejected', 'upload_failed'])('%s reassures and gives a next step in both languages', (key) => {
    expect(enFail[key]).toContain('nothing was uploaded');
    expect(enFail[key]).toMatch(/try again/i);
    expect(heFail[key]).toContain('שום דבר לא הועלה');
    expect(heFail[key]).toContain('נסו שוב');
  });

  it('the rejection no longer talks about "the platform" or "ad details" for a video upload', () => {
    expect(enFail.rejected).not.toMatch(/ad details/);
    expect(enFail.rejected).toContain('ad platform');
  });
});
