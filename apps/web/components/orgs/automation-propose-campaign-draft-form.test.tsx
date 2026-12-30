import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { AutomationProposeCampaignDraftForm } from './automation-propose-campaign-draft-form';
import type { AutomationTargetView } from '@/lib/orgs/automation-view';
import messages from '../../messages/en.json';
import heMessages from '../../messages/he.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

const TARGETS: AutomationTargetView[] = [{ id: 'target-1', targetType: 'campaign', label: 'Summer Sale', dailyBudgetUsd: 0, environmentId: 'live' }];

function renderForm(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <AutomationProposeCampaignDraftForm orgId="org-1" projectId="project-1" targets={TARGETS} />
    </NextIntlClientProvider>,
  );
}

function lastRequestBody(): unknown {
  const call = vi.mocked(fetch).mock.calls[0];
  return JSON.parse(String((call[1] as RequestInit).body));
}

describe('AutomationProposeCampaignDraftForm', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('defaults to Google Ads and submits a google_ads discriminated-union draft', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
    renderForm();

    expect(screen.getByLabelText('Platform')).toHaveValue('google_ads');
    fireEvent.change(screen.getByLabelText('Name for this set of ads'), { target: { value: 'Winning Themes' } });
    fireEvent.change(screen.getByLabelText('Daily budget (USD)'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Name for this group of ads'), { target: { value: 'Ad Group 1' } });
    fireEvent.change(screen.getByLabelText('Page people land on (web address)'), { target: { value: 'https://example.com/widgets' } });
    fireEvent.change(screen.getByLabelText(/Headlines/), {
      target: { value: 'Buy Blue Widgets\nBest Widgets Online\nWidgets For Less' },
    });
    fireEvent.change(screen.getByLabelText(/Descriptions/), {
      target: { value: 'Free shipping on all widgets.\nOrder today, ships tomorrow.' },
    });
    fireEvent.change(screen.getByLabelText(/^Keywords/), { target: { value: 'blue widgets' } });

    // Unanswered EU political advertising declaration: blocked, nothing is sent.
    fireEvent.click(screen.getByRole('button', { name: 'Propose ad draft' }));
    expect(await screen.findByText('Answer whether the ad contains EU political advertising. Google Ads requires it.')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('No, it does not'));
    fireEvent.click(screen.getByRole('button', { name: 'Propose ad draft' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const body = lastRequestBody() as { targetId: string; draft: Record<string, unknown> };
    expect(body.targetId).toBe('target-1');
    expect(body.draft).toMatchObject({
      platform: 'google_ads',
      campaignName: 'Winning Themes',
      advertisingChannelType: 'SEARCH',
      containsEuPoliticalAdvertising: false,
      dailyBudgetUsd: 25,
    });
    expect((body.draft.adGroups as unknown[]).length).toBe(1);
  });

  it('names the Facebook and Instagram option in plain words, not "Meta" (en + he)', () => {
    renderForm();
    expect(screen.getByRole('option', { name: 'Facebook & Instagram' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Meta' })).toBeNull();
    const label = (heMessages as unknown as { Automation: Record<string, string> }).Automation
      .proposeDraftPlatformMetaOption;
    expect(label).toBeTruthy();
    expect(label).not.toMatch(/Meta/);
  });

  it('names the Meta goals in plain words', () => {
    renderForm();
    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'meta' } });
    const options = Array.from(
      (screen.getByLabelText('What should the ads achieve?') as HTMLSelectElement).options,
    ).map((o) => o.textContent);
    expect(options).toContain('Visits to your website');
    expect(options).toContain('Purchases');
    expect(options.join(' ')).not.toMatch(/Traffic|Awareness|Engagement/);
  });

  it('switches to Meta and submits a meta discriminated-union draft with the right shape', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'meta' } });
    fireEvent.change(screen.getByLabelText('Name for this set of ads'), { target: { value: 'Summer Sale' } });
    fireEvent.change(screen.getByLabelText('Daily budget (USD)'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('What should the ads achieve?'), { target: { value: 'OUTCOME_LEADS' } });
    fireEvent.change(screen.getByLabelText('Audience group name'), { target: { value: 'Ad Set 1' } });
    fireEvent.change(screen.getByLabelText('Minimum age'), { target: { value: '21' } });
    fireEvent.change(screen.getByLabelText('Maximum age'), { target: { value: '55' } });
    fireEvent.click(screen.getByLabelText('Female'));
    fireEvent.change(screen.getByLabelText(/Countries/), { target: { value: 'US\nCA' } });
    fireEvent.change(screen.getByLabelText('Ad name'), { target: { value: 'Ad 1' } });
    fireEvent.change(screen.getByLabelText('Link URL'), { target: { value: 'https://example.com/widgets' } });
    fireEvent.change(screen.getByLabelText('Primary text'), { target: { value: 'Big summer savings.' } });
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'Blue Widgets Sale' } });

    fireEvent.click(screen.getByRole('button', { name: 'Propose ad draft' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const body = lastRequestBody() as { draft: Record<string, unknown> };
    expect(body.draft).toMatchObject({ platform: 'meta', campaignName: 'Summer Sale', objective: 'OUTCOME_LEADS', dailyBudgetUsd: 40 });
    const adSets = body.draft.adSets as Array<Record<string, unknown>>;
    expect(adSets).toHaveLength(1);
    expect(adSets[0]).toMatchObject({ name: 'Ad Set 1' });
    expect(adSets[0].targeting).toMatchObject({ countries: ['US', 'CA'], ageMin: 21, ageMax: 55, genders: ['female'] });
    expect(adSets[0].ad).toMatchObject({
      name: 'Ad 1',
      creative: { primaryText: 'Big summer savings.', headline: 'Blue Widgets Sale', linkUrl: 'https://example.com/widgets' },
    });
  });

  it('includes imageDataUrl in the Meta draft once a valid PNG is selected', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'meta' } });
    fireEvent.change(screen.getByLabelText('Name for this set of ads'), { target: { value: 'Summer Sale' } });
    fireEvent.change(screen.getByLabelText('Daily budget (USD)'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Audience group name'), { target: { value: 'Ad Set 1' } });
    fireEvent.change(screen.getByLabelText('Minimum age'), { target: { value: '21' } });
    fireEvent.change(screen.getByLabelText('Maximum age'), { target: { value: '55' } });
    fireEvent.change(screen.getByLabelText(/Countries/), { target: { value: 'US' } });
    fireEvent.change(screen.getByLabelText('Ad name'), { target: { value: 'Ad 1' } });
    fireEvent.change(screen.getByLabelText('Link URL'), { target: { value: 'https://example.com/widgets' } });
    fireEvent.change(screen.getByLabelText('Primary text'), { target: { value: 'Big summer savings.' } });
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'Blue Widgets Sale' } });

    const file = new File(['fake-png-bytes'], 'ad.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Ad image (optional)'), { target: { files: [file] } });
    await screen.findByAltText('Preview of the selected ad image');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Propose ad draft' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const body = lastRequestBody() as { draft: Record<string, unknown> };
    const adSets = body.draft.adSets as Array<{ ad: { creative: Record<string, unknown> } }>;
    expect(adSets[0].ad.creative.imageDataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('rejects a non-image file selection with an inline error and no preview', async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'meta' } });

    const file = new File(['not an image'], 'ad.gif', { type: 'image/gif' });
    fireEvent.change(screen.getByLabelText('Ad image (optional)'), { target: { files: [file] } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Image must be a PNG or JPEG file.');
    expect(screen.queryByAltText('Preview of the selected ad image')).not.toBeInTheDocument();
  });

  it('rejects an oversized image file with an inline error and no preview', async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'meta' } });

    const file = new File([new Uint8Array(400_001)], 'ad.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Ad image (optional)'), { target: { files: [file] } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Image must be 390KB or smaller.');
    expect(screen.queryByAltText('Preview of the selected ad image')).not.toBeInTheDocument();
  });

  it('shows an inline error for a Meta draft with no countries, without submitting', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'meta' } });
    fireEvent.change(screen.getByLabelText('Name for this set of ads'), { target: { value: 'Summer Sale' } });
    fireEvent.change(screen.getByLabelText('Daily budget (USD)'), { target: { value: '40' } });

    fireEvent.click(screen.getByRole('button', { name: 'Propose ad draft' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter at least one country as a two-letter code, for example US or IL.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows an inline error and does not refresh when the request fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Name for this set of ads'), { target: { value: 'Winning Themes' } });
    fireEvent.change(screen.getByLabelText('Daily budget (USD)'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Name for this group of ads'), { target: { value: 'Ad Group 1' } });
    fireEvent.change(screen.getByLabelText('Page people land on (web address)'), { target: { value: 'https://example.com/widgets' } });
    fireEvent.change(screen.getByLabelText(/Headlines/), {
      target: { value: 'Buy Blue Widgets\nBest Widgets Online\nWidgets For Less' },
    });
    fireEvent.change(screen.getByLabelText(/Descriptions/), {
      target: { value: 'Free shipping on all widgets.\nOrder today, ships tomorrow.' },
    });
    fireEvent.change(screen.getByLabelText(/^Keywords/), { target: { value: 'blue widgets' } });
    fireEvent.click(screen.getByLabelText('Yes, it does'));

    fireEvent.click(screen.getByRole('button', { name: 'Propose ad draft' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was changed');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says the draft was not proposed when the connection drops', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderForm();

    fireEvent.change(screen.getByLabelText('Name for this set of ads'), { target: { value: 'Winning Themes' } });
    fireEvent.change(screen.getByLabelText('Daily budget (USD)'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Name for this group of ads'), { target: { value: 'Ad Group 1' } });
    fireEvent.change(screen.getByLabelText('Page people land on (web address)'), { target: { value: 'https://example.com/widgets' } });
    fireEvent.change(screen.getByLabelText(/Headlines/), { target: { value: 'Buy Blue Widgets\nBest Widgets Online\nWidgets For Less' } });
    fireEvent.change(screen.getByLabelText(/Descriptions/), { target: { value: 'Free shipping on all widgets.\nOrder today, ships tomorrow.' } });
    fireEvent.change(screen.getByLabelText(/^Keywords/), { target: { value: 'blue widgets' } });
    fireEvent.click(screen.getByLabelText('Yes, it does'));
    fireEvent.click(screen.getByRole('button', { name: 'Propose ad draft' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('was not proposed');
    expect(alert).toHaveTextContent('internet connection');
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Propose ad draft' })).not.toBeDisabled());
  });
});
