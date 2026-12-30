import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const KEYS = ['noCampaigns', 'stateSourceNote', 'noCreativesYet'] as const;

describe('Campaigns beginner copy', () => {
  for (const [name, bundle] of [['en', en], ['he', he]] as const) {
    it.each(KEYS)(`${name}: %s has no ticket ids or developer jargon`, (key) => {
      const text = bundle.Campaigns[key];
      expect(text).not.toMatch(/KAN-\d+/);
      expect(text).not.toMatch(/\bAPI\b/);
      expect(text.toLowerCase()).not.toMatch(/seed|target/);
    });
  }

  it('the empty campaigns list points a beginner to Growth Pilot in both languages', () => {
    expect(en.Campaigns.noCampaigns).toContain('Growth Pilot');
    expect(he.Campaigns.noCampaigns).toContain(he.AppShell.growthPilot);
  });
});

describe('Campaigns empty ad preview', () => {
  it('names Growth Pilot and says nothing goes live without approval, in both languages', () => {
    expect(en.Campaigns.noCreativesYet).toContain('Growth Pilot');
    expect(en.Campaigns.noCreativesYet).not.toMatch(/draft|ads page/i);
    expect(he.Campaigns.noCreativesYet).toContain(he.AppShell.growthPilot);
  });
});

describe('Campaigns spend, tab and recommendation copy', () => {
  for (const [name, bundle] of [['en', en], ['he', he]] as const) {
    it(`${name}: spend messages have no data-plumbing jargon`, () => {
      for (const text of Object.values(bundle.Campaigns.spendCockpitDegraded)) {
        expect(text).not.toMatch(/warehouse|quota|quer|מחסן|שאילתות|מכסה/i);
      }
    });
    it(`${name}: tab and recommendation do not use the ROAS acronym`, () => {
      expect(bundle.Campaigns.tabAnalytics).not.toMatch(/ROAS/);
      expect(bundle.Campaigns.proactiveRecommendationDesc).not.toMatch(/ROAS/);
    });
    it(`${name}: the best-ad suggestion states money back in dollars, not a bare "3.8x" multiplier`, () => {
      const text = bundle.Campaigns.proactiveRecommendationDesc;
      expect(text).toContain('${roas}');
      expect(text).not.toContain('{roas}x');
    });
  }
});

describe('Ads & results headline names', () => {
  for (const [name, bundle] of [['en', en], ['he', he]] as const) {
    it(`${name}: the scorecards and table column do not show ROAS or CPA`, () => {
      for (const key of ['metricBlendedRoas', 'metricBlendedCpa', 'columnRoas'] as const) {
        expect(bundle.Campaigns[key]).not.toMatch(/ROAS|CPA|\(/);
      }
    });
  }
});

describe('Ads & results counts say sign-ups or sales, not conversions', () => {
  for (const [name, bundle] of [['en', en], ['he', he]] as const) {
    it(`${name}: no conversion/impression/CVR jargon in the count lines`, () => {
      for (const key of [
        'conversionsCount',
        'conversionsCountShort',
        'analyticsConversionRate',
        'analyticsTotalImpressions',
        'analyticsTotalConversions',
      ] as const) {
        expect(bundle.Campaigns[key]).not.toMatch(/conv|CVR|impression|המרה|המרות|חשיפות/i);
      }
    });
  }
});

describe('Ads & results page says ads, not campaigns', () => {
  const KEYS = [
    'metaTitle', 'title', 'backToCampaigns', 'noCampaigns', 'seedTargetHeading',
    'newCampaignHeading', 'noHistory', 'noCreativesYet', 'pauseButton', 'pauseError',
    'tabOverview', 'metricActiveCampaigns', 'searchPlaceholder', 'columnCampaign',
  ] as const;
  for (const [name, bundle] of [['en', en], ['he', he]] as const) {
    it.each(KEYS)(`${name}: %s avoids the word campaign`, (key) => {
      expect(bundle.Campaigns[key]).not.toMatch(/campaign|קמפיין/i);
    });
  }
  it('the page title keeps the project name', () => {
    expect(en.Campaigns.title).toContain('{projectName}');
    expect(he.Campaigns.title).toContain('{projectName}');
  });
});

describe('Ad details copy says ad, not campaign', () => {
  const KEYS = [
    'objectiveLabel', 'spendNoData', 'statusToggleLabel', 'actionSuccessToast',
    'guardrailProtected', 'quickActionPermissionDenied', 'inspectTarget', 'spendDescription',
    'lifecycleDescription', 'historyDescription', 'euPoliticalDeclaredYes', 'euPoliticalDeclaredNo',
  ] as const;
  for (const [name, bundle] of [['en', en], ['he', he]] as const) {
    it.each(KEYS)(`${name}: %s avoids the word campaign`, (key) => {
      expect(bundle.Campaigns[key]).not.toMatch(/campaign|קמפיין/i);
    });
    it(`${name}: spend and status fallbacks avoid the word campaign`, () => {
      expect(bundle.Campaigns.spendDegraded.query_error).not.toMatch(/campaign|קמפיין/i);
      expect(bundle.Campaigns.spendCockpitDegraded.warehouse_not_configured).not.toMatch(/campaign|קמפיין/i);
      expect(bundle.Campaigns.status.none).not.toMatch(/campaign|קמפיין/i);
    });
  }
});

describe('Campaign page spend card with nothing to show', () => {
  it('explains the empty spend card in both languages', () => {
    expect(en.Campaigns.spendCardNoDataHint).toMatch(/once the ad has been shown/);
    expect(he.Campaigns.spendCardNoDataHint.length).toBeGreaterThan(10);
    expect(he.Campaigns.spendCardNoDataHint).not.toMatch(/[A-Za-z]/);
  });
});

describe('Ad page empty spend line', () => {
  it('says the ad has not been shown yet instead of using the word delivery', () => {
    expect(en.Campaigns.spendNoData).not.toMatch(/deliver/i);
    expect(en.Campaigns.spendNoData).toMatch(/shown/);
    expect(he.Campaigns.spendNoData).not.toMatch(/[A-Za-z]/);
  });
});

describe('Ads page money labels', () => {
  const KEYS = ['metricTotalSpend', 'columnSpend', 'analyticsSpendByChannel'] as const;
  it.each(KEYS)('en: %s says "money spent", not "spend"', (key) => {
    expect(en.Campaigns[key]).toMatch(/^Money spent/);
  });
  it.each(KEYS)('he: %s uses the same plain words as the Growth Pilot results tile', (key) => {
    expect(he.Campaigns[key]).toMatch(/^כסף שהוצא/);
  });
});

describe('Campaigns empty ad history', () => {
  it('says nothing was changed instead of "actions touched this ad", in both languages', () => {
    expect(en.Campaigns.noHistory).not.toMatch(/touched/i);
    expect(en.Campaigns.noHistory).toContain('Nothing has been changed');
    expect(he.Campaigns.noHistory).not.toContain('נגעה');
    expect(he.Campaigns.noHistory).toContain('GrowthOS');
  });
});
