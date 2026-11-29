import { describe, expect, it } from 'vitest';
import {
  AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS,
  formatHostAndPath,
  isSalesOrMarketingUrl,
  normalizeSitePageUrl,
  planSiteScrollInserts,
  rankCandidateSitePages,
} from './site-scroll';

describe('site-scroll shared helpers', () => {
  it('normalizes bare domains and upgrades http to https while rejecting credentials', () => {
    expect(normalizeSitePageUrl('example.com/courses#top')).toBe('https://example.com/courses');
    expect(normalizeSitePageUrl('http://shop.example.co.il/item')).toBe('https://shop.example.co.il/item');
    expect(normalizeSitePageUrl('https://user:pass@example.com')).toBeNull();
    expect(normalizeSitePageUrl('javascript:alert(1)')).toBeNull();
    expect(formatHostAndPath('https://example.com/')).toBe('example.com');
    expect(formatHostAndPath('https://example.com/products/crm/')).toBe('example.com/products/crm');
  });

  it('classifies marketing, homepage, and sales URLs separately from inside-product screens', () => {
    for (const marketingUrl of [
      'https://academy.co.il/',
      'https://academy.co.il/he',
      'https://academy.co.il/he/',
      'https://academy.co.il/pricing',
      'https://academy.co.il/he/about',
      'https://academy.co.il/he/how-it-works',
      'https://academy.co.il/he/courses/c1/enroll',
      'https://academy.co.il/he/payment',
    ]) {
      expect(isSalesOrMarketingUrl(marketingUrl)).toBe(true);
    }

    for (const productUrl of [
      'https://academy.co.il/he/dashboard',
      'https://academy.co.il/he/courses/123/preview',
      'https://academy.co.il/he/samples',
      'https://academy.co.il/he/exams',
      'https://academy.co.il/he/practice/questions',
    ]) {
      expect(isSalesOrMarketingUrl(productUrl)).toBe(false);
    }
  });

  it('prefers inside-the-product screens over sales, pricing, homepage, and login noise', () => {
    const hebrewGifted = '\u05DE\u05D7\u05D5\u05E0\u05E0\u05D9\u05DD';
    const hebrewPrep = '\u05D4\u05DB\u05E0\u05D4 \u05DC\u05DE\u05D1\u05D7\u05DF';
    const ranked = rankCandidateSitePages({
      startUrl: 'https://academy.co.il/he',
      adName: `${hebrewPrep} ${hebrewGifted}`,
      productDescription: `${hebrewPrep} ${hebrewGifted} online practice`,
      objective: 'signups',
      links: [
        { url: 'https://academy.co.il/he/auth', text: 'Sign in' },
        { url: 'https://academy.co.il/privacy-policy', text: 'Privacy' },
        { url: 'https://academy.co.il/he/pricing', text: 'Pricing Plans' },
        { url: 'https://academy.co.il/he/about', text: 'About Us' },
        { url: 'https://academy.co.il/he/how-it-works', text: 'How It Works' },
        { url: 'https://academy.co.il/he/courses/c1/preview', text: `${hebrewPrep} ${hebrewGifted} practice questions` },
        { url: 'https://academy.co.il/he/samples', text: 'Sample questions' },
        { url: 'https://academy.co.il/he/dashboard', text: 'Student dashboard' },
        { url: 'https://external-site.com/ads', text: 'External ad' },
        { url: 'https://academy.co.il/brochure.pdf', text: 'PDF download' },
      ],
    });

    expect(ranked).toHaveLength(3);
    expect(ranked.every((entry) => !isSalesOrMarketingUrl(entry.url))).toBe(true);
    expect(ranked.map((entry) => entry.url)).toEqual([
      'https://academy.co.il/he/courses/c1/preview',
      'https://academy.co.il/he/samples',
      'https://academy.co.il/he/dashboard',
    ]);
  });

  it('does not inject the root homepage when starting from an inside-product page, and falls back only when no product links exist', () => {
    const fromProduct = rankCandidateSitePages({
      startUrl: 'https://example.com/dashboard',
      adName: 'Widget Pro',
      productDescription: 'Automate your workflow with Widget Pro',
      objective: 'leads',
      links: [
        { url: 'https://example.com/', text: 'Home' },
        { url: 'https://example.com/pricing', text: 'Pricing' },
        { url: 'https://example.com/practice/widget', text: 'Interactive practice' },
      ],
    });

    expect(fromProduct.map((item) => [item.url, item.kind])).toEqual([
      ['https://example.com/dashboard', 'product'],
      ['https://example.com/practice/widget', 'product'],
    ]);

    const fallback = rankCandidateSitePages({
      startUrl: 'https://example.com/',
      adName: 'Widget Pro',
      productDescription: 'Widget Pro',
      objective: 'leads',
      links: [{ url: 'https://example.com/pricing', text: 'Pricing' }],
    });
    expect(fallback.map((item) => [item.url, item.kind])).toEqual([['https://example.com/', 'home']]);
  });

  it('plans up to 2 selected scrolling inserts within the 60s ad cap', () => {
    const inserts = planSiteScrollInserts({
      pages: [
        { id: 'p1', durationSeconds: 0, selected: false },
        { id: 'p2', durationSeconds: AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS, selected: true },
        { id: 'p3', durationSeconds: 5, selected: true },
        { id: 'p4', durationSeconds: 4, selected: true },
      ],
      sceneSeconds: 53,
    });
    expect(inserts).toEqual([
      { pageId: 'p2', seconds: 4 },
      { pageId: 'p3', seconds: 3 },
    ]);
  });
});
