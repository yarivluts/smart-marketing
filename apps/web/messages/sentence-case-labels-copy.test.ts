import { describe, expect, it } from 'vitest';
import en from './en.json';

describe('ads and goals labels use sentence case like their neighbours', () => {
  it('writes the daily budget column, click total and goal target button in sentence case', () => {
    expect(en.Campaigns.columnDailyBudget).toBe('Daily budget');
    expect(en.Campaigns.analyticsTotalClicks).toBe('Total clicks');
    expect(en.Goals.editTarget).toBe('Adjust target');
  });

  it('writes the workspace switcher, settings shortcut and spend change labels in sentence case', () => {
    expect(en.WorkspaceSwitcher.dialogLabel).toBe('Workspace and project selector');
    expect(en.WorkspaceSwitcher.selectOrganization).toBe('Select organization');
    expect(en.WorkspaceSwitcher.allProjects).toBe('All projects');
    expect(en.CommandBar.navSettings).toBe('Organization settings');
  });

  it('writes the automation category and impact labels in sentence case', () => {
    expect(en.Automation.categoryAll).toBe('All categories');
    expect(en.Automation.impact_high).toBe('High impact');
    expect(en.Automation.impact_medium).toBe('Medium impact');
    expect(en.Automation.impact_low).toBe('Low impact');
  });

  it('writes the document stages, built-in set titles and report title in sentence case', () => {
    expect(en.Funnel.stageSent).toBe('Document sent');
    expect(en.Funnel.stageCompleted).toBe('Document completed');
    expect(en.ProjectPlugins.builtinPackSaasTitle).toBe('SaaS & marketing metrics');
    expect(en.ProjectPlugins.builtinPackEngagementTitle).toBe('Engagement pack');
    expect(en.ProjectPlugins.builtinPackQualityScoreTitle).toBe('Intent & quality scoring');
    expect(en.ProjectPlugins.builtinPackSupportTitle).toBe('Customer support');
    expect(en.ProjectPlugins.builtinPackSalesTitle).toBe('Sales pipeline');
    expect(en.ExecutiveReport.metaTitle).toBe('Executive report');
  });
});
