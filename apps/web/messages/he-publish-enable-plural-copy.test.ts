import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew publish/enable buttons speak to everyone', () => {
  it('uses the plural imperative on the Ad Studio publish step and the Enable buttons', () => {
    expect(he.AdStudio.review.next.continuePublish).toBe('המשיכו לפרסום');
    expect(he.AdStudio.review.next.publish.action).toBe('המשיכו לפרסום');
    expect(he.ProjectPlugins.enableButton).toBe('הפעילו');
    expect(he.WinRules.enableRule).toBe('הפעילו');
  });

  it('reports a revised proposal in the past tense, not as a command', () => {
    expect(he.GrowthPilot.activity.kind.proposal_revised).toBe('עדכנו את {subject} כמו שביקשתם');
  });
});
