import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { GrowthLandingContent } from '@growthos/shared';
import { GrowthLandingView } from './landing-view';

const CONTENT: GrowthLandingContent = {
  eyebrow: '',
  headline: 'Sign faster',
  subheadline: '',
  benefits: [],
  steps: [],
  faq: [
    { question: 'Price?', answer: '20 a month' },
    { question: 'Cancel?', answer: 'Any time' },
  ],
  ctaText: 'Start',
  closingHeadline: '',
};

describe('GrowthLandingView FAQ', () => {
  it('shows an expand cue on every question, since the browser arrow is hidden', () => {
    render(<GrowthLandingView content={CONTENT} ctaUrl="https://x.test" dir="ltr" host="x.test" />);
    expect(screen.getAllByTestId('growth-landing-faq-chevron')).toHaveLength(2);
    const summary = screen.getByText('Price?').closest('summary');
    expect(summary).not.toBeNull();
    expect(summary?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows no cue when there are no questions', () => {
    render(<GrowthLandingView content={{ ...CONTENT, faq: [] }} ctaUrl="https://x.test" dir="rtl" host="x.test" />);
    expect(screen.queryByTestId('growth-landing-faq-chevron')).toBeNull();
  });
});
