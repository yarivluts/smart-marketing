import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('new project page copy', () => {
  it('uses "business type" rather than "vertical" / תחום', () => {
    expect(en.NewProjectPage.formDescription).toMatch(/business type/);
    expect(en.NewProjectPage.formDescription).not.toMatch(/vertical/i);
    expect(he.NewProjectPage.formDescription).toMatch(/סוג עסק/);
    expect(he.NewProjectPage.formDescription).not.toMatch(/תחום/);
  });

  it('names the setup guide button by its real label, so a newcomer can find it', () => {
    expect(en.NewProjectPage.nextDescription).toContain(`\u201c${en.Onboarding.pilotShortcutButton}\u201d`.replace(/[\u201c\u201d]/g, '"'));
    expect(he.NewProjectPage.nextDescription).toContain(he.Onboarding.pilotShortcutButton);
    expect(en.NewProjectPage.nextDescription).not.toMatch(/first button/);
    expect(he.NewProjectPage.nextDescription).not.toMatch(/הכפתור הראשון/);
  });

  it('previews the first setup step by the name and meaning it really has', () => {
    expect(en.NewProjectPage.nextPackTitle).toBe(en.Onboarding.packStepHeading);
    expect(he.NewProjectPage.nextPackTitle).toBe(he.Onboarding.packStepHeading);
    expect(en.NewProjectPage.nextPackDescription).toMatch(/numbers we watch/);
    expect(en.NewProjectPage.nextPackDescription).not.toMatch(/kind of business|from scratch/);
    expect(he.NewProjectPage.nextPackDescription).not.toMatch(/סוג העסק|מאפס/);
  });
});

describe('new project page "right after" list', () => {
  it('ends with the Growth Pilot step, so a newcomer knows the website is read for them', () => {
    expect(en.NewProjectPage.nextPilotTitle).toMatch(/GrowthOS/);
    expect(en.NewProjectPage.nextPilotDescription).toMatch(/type your website/);
    expect(en.NewProjectPage.nextPilotDescription).toMatch(/only approve/);
    expect(he.NewProjectPage.nextPilotDescription).toMatch(/\u05de\u05d0\u05e9\u05e8\u05d9\u05dd/);
    expect(he.NewProjectPage.nextPilotDescription).toMatch(/\u05d8\u05d9\u05d9\u05e1 \u05e6\u05de\u05d9\u05d7\u05d4/);
  });
});
