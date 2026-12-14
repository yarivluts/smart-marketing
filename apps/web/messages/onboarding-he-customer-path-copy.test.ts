import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, string>;

describe('Setup pages: the customer path has one name in Hebrew', () => {
  const o = (he as unknown as { Onboarding: Copy }).Onboarding;

  it('the step label, the step counter, the intro and the confirm button all say "מסלול הלקוחות"', () => {
    for (const key of ['journeyStep_funnel', 'kpiFunnelSteps', 'startHint', 'funnelStepConfirm', 'funnelStepHeading']) {
      expect(o[key], key).toContain('מסלול הלקוחות');
    }
  });

  it('does not mix in the other names ("מסע" or "הדרך של הלקוחות")', () => {
    for (const key of ['journeyStep_funnel', 'kpiFunnelSteps', 'startHint']) {
      expect(o[key], key).not.toMatch(/מסע|הדרך של הלקוחות/);
    }
  });

  it('English keeps saying "customer path" in the same places', () => {
    const e = (en as unknown as { Onboarding: Copy }).Onboarding;
    for (const key of ['journeyStep_funnel', 'kpiFunnelSteps', 'startHint']) {
      expect(e[key].toLowerCase(), key).toContain('customer path');
    }
  });
});
