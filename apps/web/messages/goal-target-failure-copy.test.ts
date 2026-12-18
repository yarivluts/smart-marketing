import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('goal target failure lines blame the right thing', () => {
  it('a server refusal does not blame the internet (en + he)', () => {
    expect(en.Goals.targetUpdateServerError).toMatch(/not changed/);
    expect(en.Goals.targetUpdateServerError).not.toMatch(/internet/i);
    expect(he.Goals.targetUpdateServerError).not.toContain('אינטרנט');
  });
  it('only the offline line mentions the internet', () => {
    expect(en.Goals.targetUpdateOfflineError).toMatch(/internet/);
    expect(he.Goals.targetUpdateOfflineError).toContain('אינטרנט');
  });
  it('a bad number asks to check the number, not the connection', () => {
    expect(en.Goals.targetUpdateError).toMatch(/number/);
    expect(en.Goals.targetUpdateError).not.toMatch(/internet/i);
    expect(he.Goals.targetUpdateError).not.toContain('אינטרנט');
  });
  it('goal pause/resume and edit server refusals do not blame the internet (en + he)', () => {
    for (const key of ['statusUpdateServerError', 'editGoalServerError'] as const) {
      expect(en.Goals[key]).toMatch(/not changed/);
      expect(en.Goals[key]).not.toMatch(/internet/i);
      expect(he.Goals[key]).not.toContain('אינטרנט');
    }
    expect(en.Goals.statusUpdateError).toMatch(/internet/);
    expect(en.Goals.editGoalError).toMatch(/internet/);
  });
});
