import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import enMessages from '@/messages/en.json';
import heMessages from '@/messages/he.json';
import type { GrowthActivityView, GrowthPilotPageData, GrowthProposalView } from '@/lib/growth-pilot/view';
import { isolate } from '@/lib/bidi';
import { liveTarget, targetView } from '@/lib/growth-pilot/test-fixtures';
import { GrowthPilotApp } from './growth-pilot-app';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const BASE = '/api/orgs/o/projects/p/growth-pilot';

const PROPOSAL: GrowthProposalView = {
  id: 'pr1',
  kind: 'target',
  briefId: null,
  landingPageId: null,
  audience: null,
  publish: null,
  previewImageIds: [],
  targetId: 't1',
  status: 'pending',
  draft: { kind: 'service', name: 'Digital signature', description: 'Sign in 30 seconds', audience: 'Small law firms', reason: 'The main service' },
  changes: [],
  landingContent: null,
  appliesToLive: false,
  decidedOn: null,
  createdOn: '2026-10-13T10:00:00Z',
};

function page(extra: Partial<GrowthPilotPageData> & { status?: GrowthPilotPageData['pilot']['status']; failureCode?: string | null } = {}): GrowthPilotPageData {
  return {
    pilot: {
      id: 'g1',
      siteUrl: 'https://easysign.co.il/',
      status: extra.status ?? 'active',
      failureCode: extra.failureCode ?? null,
      analysis: { businessName: 'EasySign', summary: 'Signatures on WhatsApp.', language: 'en', offerings: [], audiences: [] },
      pagesRead: [{ url: 'https://easysign.co.il/', title: 'EasySign' }],
      createdOn: '2026-10-13T10:00:00Z',
    },
    targets: extra.targets ?? [{ id: 't1', kind: 'service', name: 'Digital signature', description: 'Sign in 30 seconds', audience: 'Small law firms', status: 'proposed', origin: 'site', briefId: null, adsStatus: 'none', adsFailure: null, landingPageId: null, landingStatus: 'published' as const, landingFailure: null, audienceStatus: 'approved' as const, audienceFailure: null, publishStatus: 'none' as const, publishFailure: null, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' }],
    proposals: extra.proposals ?? [PROPOSAL],
    activity: extra.activity ?? [{ id: 'a1', kind: 'targets_proposed', byPilot: true, subject: null, count: 1, targetId: null, detail: null, on: '2026-10-13T10:00:00Z' }],
    landingPages: extra.landingPages ?? [],
  };
}

function stubFetch(...answers: { status?: number; body: unknown }[]) {
  const fetchMock = vi.fn();
  for (const answer of answers) fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const sent = (fetchMock: ReturnType<typeof vi.fn>, call = 0) => ({ url: fetchMock.mock.calls[call][0] as string, body: JSON.parse((fetchMock.mock.calls[call][1] as RequestInit).body as string) });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('GrowthPilotApp', () => {
  it('pressing Enter again while the site is being sent does not start a second pilot', async () => {
    const fetchMock = stubFetch({ status: 201, body: page({ status: 'analyzing' }) }, { body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    const input = screen.getByTestId('growth-pilot-site-input');
    fireEvent.change(input, { target: { value: 'easysign.co.il' } });
    const form = input.closest('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.queryByTestId('growth-pilot-start')).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.filter(([url, init]) => url === BASE && (init as RequestInit | undefined)?.method === 'POST')).toHaveLength(1);
  });

  it('the first button says what it does (reads the website) instead of a bare "Start"', () => {
    stubFetch({ body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    expect(screen.getByTestId('growth-pilot-start-button')).toHaveTextContent('Read my website');
  });

  it('puts the cursor in the website box so a newcomer can just type', () => {
    stubFetch({ body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    expect(screen.getByTestId('growth-pilot-site-input')).toHaveFocus();
  });

  it('shows the "nothing goes live, no money spent" reassurance right under the box, before the step list', () => {
    stubFetch({ body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    const safe = screen.getByTestId('growth-pilot-safe-note');
    expect(safe).toHaveTextContent('Nothing goes live without your approval');
    const steps = screen.getByRole('list');
    expect(safe.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('stops phones from capitalising or autocorrecting the website address', () => {
    stubFetch({ body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    const input = screen.getByTestId('growth-pilot-site-input');
    expect(input).toHaveAttribute('autocapitalize', 'off');
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
  });

  it('starts with one input, the website, and sends it', async () => {
    const fetchMock = stubFetch({ status: 201, body: page({ status: 'analyzing' }) }, { body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    expect(screen.getByRole('heading', { name: 'Enter the website you want to grow' })).toBeInTheDocument();
    expect(screen.getByText(/Type your website and the AI does the rest.*about a minute\./)).toBeInTheDocument();
    expect(screen.queryByText(/audiences/)).not.toBeInTheDocument();
    expect(screen.getByText('Nothing goes live without your approval. Every ad is created switched off, so nobody sees it until you turn it on.')).toBeInTheDocument();
    expect(screen.getByTestId('growth-pilot-start-button')).toBeDisabled();
    expect(screen.getByText('Proposes what to grow')).toBeInTheDocument();
    expect(screen.queryByText(/targets/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent(fetchMock, 0)).toEqual({ url: BASE, body: { siteUrl: 'easysign.co.il' } });
    // Analyzing: the page asks the server to read the site, then shows what it proposed.
    expect(sent(fetchMock, 1).url).toBe(`${BASE}/advance`);
    expect(await screen.findByTestId('growth-pilot-center')).toBeInTheDocument();
  });

  it('tells someone starting over that the current pilot goes to the archive, and not a first-time visitor', () => {
    const first = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    expect(screen.queryByTestId('growth-pilot-start-over-note')).not.toBeInTheDocument();
    first.unmount();
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    fireEvent.click(screen.getByRole('button', { name: /Start over with another site/ }));
    expect(screen.getByTestId('growth-pilot-start-over-note')).toHaveTextContent('moves it to the archive and begins a new one');
  });

  it('says the same in Hebrew', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'he' });
    fireEvent.click(screen.getByRole('button', { name: heMessages.GrowthPilot.header.startOver }));
    expect(screen.getByTestId('growth-pilot-start-over-note')).toHaveTextContent(heMessages.GrowthPilot.start.startOverNote);
  });

  it('tells a newcomer which address to enter, and ties the hint to the input', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    const hint = screen.getByText(/Not sure which address\? Use your home page/).closest('p') as HTMLElement;
    expect(hint).toHaveTextContent('you do not need to log in or install anything');
    expect(hint).toHaveTextContent('No website yet? Any public page that describes what you sell works');
    expect(screen.getByTestId('growth-pilot-site-input')).toHaveAttribute('aria-describedby', hint.id);
  });

  it('says why an address was refused', async () => {
    stubFetch({ status: 400, body: { error: 'invalid_site' } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a website address, like example.com.');
  });

  it.each([
    ['not_configured', 'will not help. Please contact GrowthOS support.'],
    ['provider_billing', 'will not help. Please contact GrowthOS support.'],
    ['quota_exceeded', "Today's AI limit is used up, so nothing was changed. It resets tomorrow - come back then and try again."],
  ])('does not say "try again in a minute" when the AI refusal is %s', async (code, text) => {
    stubFetch({ status: 503, body: { error: 'provider_failed', code } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert).not.toHaveTextContent('Try again in a minute');
  });

  it('tells someone who typed something that is not an address so at once, without calling the server', () => {
    const fetchMock = stubFetch();
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'my shop' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a website address, like example.com.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('tells someone who pasted an email to enter the website, without calling the server', () => {
    const fetchMock = stubFetch();
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    const input = screen.getByTestId('growth-pilot-site-input');
    fireEvent.change(input, { target: { value: ' me@easysign.co.il ' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    expect(screen.getByRole('alert')).toHaveTextContent('That looks like an email address. Enter your website instead, like example.com.');
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'easysign.co.il' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ties the address error to the field for screen readers and clears it on typing', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    const input = screen.getByTestId('growth-pilot-site-input');
    expect(input).not.toHaveAttribute('aria-invalid');
    fireEvent.change(input, { target: { value: 'me@easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const errorId = screen.getByRole('alert').id;
    expect(errorId).toBeTruthy();
    expect(input.getAttribute('aria-describedby')).toContain(errorId);
    fireEvent.change(input, { target: { value: 'easysign.co.il' } });
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input.getAttribute('aria-describedby')).not.toContain(errorId);
  });

  it('says the email mistake in Hebrew', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'he' });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'me@easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    expect(screen.getByRole('alert')).toHaveTextContent(heMessages.GrowthPilot.errors.invalid_site_email);
  });

  it.each([
    ['en', 'We could not reach GrowthOS. Check your internet connection and try again - nothing was lost.'],
    ['he', heMessages.GrowthPilot.errors.offline],
  ] as const)('says the connection dropped, not "something went wrong" (%s)', async (locale, text) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it.each([
    ['en', 'You were signed out. Reload the page and sign in again - nothing was lost.'],
    ['he', heMessages.GrowthPilot.errors.unauthorized],
  ] as const)('a lost session says to sign in again, not "try again in a minute" (%s)', async (locale, text) => {
    stubFetch({ status: 401, body: { error: 'unauthorized' } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert.textContent ?? '').not.toMatch(/unauthorized/i);
  });

  it.each([
    ['en', 401, 'unauthenticated', 'You were signed out. Reload the page and sign in again - nothing was lost.'],
    ['he', 401, 'unauthenticated', heMessages.GrowthPilot.errors.unauthorized],
    ['en', 403, 'forbidden', 'You do not have permission to make this change in this project. Ask the project owner to give you access, then try again.'],
    ['he', 403, 'forbidden', heMessages.GrowthPilot.errors.forbidden],
  ] as const)('the real %s %i answer (%s) says what to do, not "try again in a minute"', async (locale, status, code, text) => {
    stubFetch({ status, body: { error: code } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it.each([
    ['en', 'We could not do that just now, and nothing was changed. Try again in a minute. If it keeps happening, reload the page.'],
    ['he', heMessages.GrowthPilot.errors.generic],
  ] as const)('an unknown error says nothing was changed and what to do, not "something went wrong" (%s)', async (locale, text) => {
    stubFetch({ status: 500, body: { error: 'some_internal_code' } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(text);
    expect(alert.textContent ?? '').not.toMatch(/some_internal_code|went wrong/i);
  });

  it.each([
    ['automation_stopped', 'Resume automation'],
    ['meta_unavailable', 'Ad platform connections'],
  ])('explains %s in plain words with where to go next', async (code, place) => {
    stubFetch({ status: 409, body: { error: code } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={null} />, { locale: 'en' });
    fireEvent.change(screen.getByTestId('growth-pilot-site-input'), { target: { value: 'easysign.co.il' } });
    fireEvent.click(screen.getByTestId('growth-pilot-start-button'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(place);
    if (code === 'automation_stopped') expect(alert).toHaveTextContent('Open AI helper and choose');
    expect(alert.textContent ?? '').not.toMatch(/kill switch|Meta ad account|_/i);
  });

  it('while another caller reads the site, looks again until it is done', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = stubFetch({ body: page({ status: 'analyzing' }) }, { body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'analyzing' })} />, { locale: 'en' });
    expect(screen.getByTestId('growth-pilot-analyzing')).toHaveTextContent(`Reading ${isolate('easysign.co.il')}`);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(5000);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('growth-pilot-center')).toBeInTheDocument();
  });

  it('tells the person when checking on the reading fails, and clears it once it works again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = vi.fn();
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(page({ status: 'analyzing' })), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'analyzing' })} />, { locale: 'en' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet connection');
    await vi.advanceTimersByTimeAsync(5000);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('shows a failed read with the reason, and tries the same address again', async () => {
    const fetchMock = stubFetch({ status: 201, body: page({ status: 'analyzing' }) }, { body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'failed', failureCode: 'site_http_error' })} />, { locale: 'en' });
    const failed = screen.getByTestId('growth-pilot-failed');
    expect(failed).toHaveTextContent(`We could not finish reading ${isolate('easysign.co.il')}`);
    expect(failed).toHaveTextContent('The site did not open for us');
    expect(failed).toHaveTextContent('does not let tools like ours in');
    expect(failed).not.toHaveTextContent('only opens for people in a browser');
    fireEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(sent(fetchMock, 0)).toEqual({ url: BASE, body: { siteUrl: 'https://easysign.co.il/' } }));
  });

  it('says so when Try again cannot reach us, instead of seeming to do nothing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'failed', failureCode: 'site_http_error' })} />, { locale: 'en' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('growth-pilot-failed')).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet connection');
    expect(screen.getByTestId('growth-pilot-failed')).toContainElement(screen.getByRole('alert'));
  });

  it('keeps the old address in the box after a failed read, so a typo is fixed instead of retyped', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'failed', failureCode: 'site_http_error' })} />, { locale: 'en' });
    fireEvent.click(within(screen.getByTestId('growth-pilot-failed')).getByRole('button', { name: 'Use another address' }));
    expect(screen.getByTestId('growth-pilot-site-input')).toHaveValue('https://easysign.co.il/');
  });

  it('starts with an empty box when starting over from a working pilot', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    fireEvent.click(screen.getByRole('button', { name: 'Start over with another site' }));
    expect(screen.getByTestId('growth-pilot-site-input')).toHaveValue('');
  });

  it('says a slow site is worth another try, and a redirect loop is not', () => {
    const slow = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'failed', failureCode: 'site_timeout' })} />, { locale: 'en' });
    expect(screen.getByTestId('growth-pilot-failed')).toHaveTextContent('The site took too long to answer');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    slow.unmount();
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'failed', failureCode: 'site_too_many_redirects' })} />, { locale: 'en' });
    expect(screen.getByTestId('growth-pilot-failed')).toHaveTextContent('keeps sending visitors in a circle');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says a private address or a page with no text cannot be read, and offers no useless retry', () => {
    const view = (failureCode: string) => renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'failed', failureCode })} />, { locale: 'en' });
    const blocked = view('site_blocked_url');
    expect(screen.getByTestId('growth-pilot-failed')).toHaveTextContent('not a public website page');
    expect(screen.getByTestId('growth-pilot-failed')).not.toHaveTextContent('site_blocked_url');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Use another address' })).toBeInTheDocument();
    blocked.unmount();
    view('site_empty_page');
    expect(screen.getByTestId('growth-pilot-failed')).toHaveTextContent('no text we can read');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('offers only the next steps that can work after a failed read', () => {
    const view = (failureCode: string) => renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'failed', failureCode })} />, { locale: 'en' });
    const nothing = view('nothing_found');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Use another address' })).toBeInTheDocument();
    nothing.unmount();
    const quota = view('quota_exceeded');
    // The limit resets tomorrow: without a Try again button the card could never be left, but another address would not help.
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use another address' })).toBeNull();
    expect(screen.getByTestId('growth-pilot-failed')).toHaveTextContent('resets tomorrow - come back then and press Try again.');
    quota.unmount();
    // Fixed on our side (e.g. AI credit topped up): the card must never be a dead end.
    const unavailable = view('provider_billing');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use another address' })).toBeInTheDocument();
    expect(screen.getByTestId('growth-pilot-failed')).toHaveTextContent('contact GrowthOS support');
    expect(screen.getByTestId('growth-pilot-failed')).not.toHaveTextContent('provider_billing');
    unavailable.unmount();
    view('provider_failed');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('puts every proposal in front of the person to approve, reject or change', async () => {
    const approved = page({ proposals: [{ ...PROPOSAL, status: 'approved' }], targets: [{ ...page().targets[0], status: 'active' }] });
    const fetchMock = stubFetch({ body: approved });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    const card = screen.getByTestId('growth-pilot-proposal');
    expect(card).toHaveTextContent('Digital signature');
    expect(card).toHaveTextContent('Service');
    expect(card).toHaveTextContent('For: Small law firms');
    expect(screen.getByRole('heading', { name: /Waiting for your approval/ })).toHaveTextContent('1');
    expect(screen.getByText('Approve a proposal and it becomes something the pilot works on.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What we are growing' })).toBeInTheDocument();
    expect(screen.getByTestId('growth-pilot-new-target')).toHaveTextContent('Something else to grow');

    fireEvent.click(within(card).getByTestId('growth-pilot-approve'));
    await waitFor(() => expect(sent(fetchMock)).toEqual({ url: `${BASE}/proposals/pr1`, body: { action: 'approve' } }));
    expect(await screen.findByTestId('growth-pilot-target')).toHaveTextContent('Active');
    expect(screen.getByText(/The AI is working on the next step/)).toBeInTheDocument();
  });

  it('does not ask for an approval that is not there when nothing is waiting and nothing is being grown', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [{ ...page().targets[0], status: 'rejected' }] })} />, { locale: 'en' });
    const empty = screen.getByText(/Nothing is being grown yet\. An idea you say yes to appears here\./);
    expect(empty).toHaveTextContent('Press "Something else to grow" at the top');
    expect(screen.getByTestId('growth-pilot-new-target')).toHaveTextContent('Something else to grow');
    expect(screen.queryByText('Approve a proposal and it becomes something the pilot works on.')).not.toBeInTheDocument();
  });

  it('says what happens next when nothing waits: working, paused or all caught up, in both languages', () => {
    const quiet = page({ proposals: [], targets: [] });
    const { unmount } = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={quiet} />, { locale: 'en' });
    expect(screen.getByText(/You are all caught up/)).toHaveTextContent('Something else to grow');
    expect(screen.queryByText(/Nothing waits/)).not.toBeInTheDocument();
    unmount();
    const paused = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ status: 'paused', proposals: [] })} />, { locale: 'en' });
    expect(screen.getByText(/The pilot is paused, so nothing new/)).toHaveTextContent('Press Resume');
    paused.unmount();
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={quiet} />, { locale: 'he' });
    expect(screen.getByText(heMessages.GrowthPilot.waiting.empty)).toBeInTheDocument();
    expect(heMessages.GrowthPilot.waiting.empty).toContain(heMessages.GrowthPilot.header.newTarget);
    expect(heMessages.GrowthPilot.waiting.emptyPaused).toContain(heMessages.GrowthPilot.header.resume);
    expect(heMessages.GrowthPilot.waiting.emptyWorking).toBeTruthy();
  });

  it('tells the person what Reject does, in English and Hebrew', () => {
    const { unmount } = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    expect(within(screen.getByTestId('growth-pilot-proposal')).getByTestId('growth-pilot-reject-hint')).toHaveTextContent('nothing is published and no money is spent');
    expect(screen.getByTestId('growth-pilot-reject-hint')).toHaveTextContent(`"${enMessages.GrowthPilot.waiting.change}"`);
    unmount();
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'he' });
    expect(screen.getByTestId('growth-pilot-reject-hint')).toHaveTextContent(heMessages.GrowthPilot.waiting.rejectHint);
    expect(heMessages.GrowthPilot.waiting.rejectHint).toContain(heMessages.GrowthPilot.waiting.change);
  });

  it('says so after a proposal is rejected, and not after an approval or a failure', async () => {
    const fetchMock = stubFetch({ body: page({ proposals: [] }) });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    expect(screen.queryByTestId('growth-pilot-rejected-notice')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('growth-pilot-reject'));
    const notice = await screen.findByTestId('growth-pilot-rejected-notice');
    expect(sent(fetchMock).body).toEqual({ action: 'reject' });
    expect(notice).toHaveTextContent('Nothing was changed and no money was spent');
    expect(notice).toHaveAttribute('role', 'status');
    expect(enMessages.GrowthPilot.waiting.rejectedDone).toContain(enMessages.GrowthPilot.header.newTarget);
    expect(heMessages.GrowthPilot.waiting.rejectedDone).toContain(heMessages.GrowthPilot.header.newTarget);
  });

  it('shows no rejected line when rejecting failed', async () => {
    stubFetch({ status: 500, body: { error: 'generic' } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    fireEvent.click(screen.getByTestId('growth-pilot-reject'));
    await waitFor(() => expect(screen.getByTestId('growth-pilot-reject')).not.toBeDisabled());
    expect(screen.queryByTestId('growth-pilot-rejected-notice')).not.toBeInTheDocument();
  });

  it('says what approving a proposed thing to grow does, in English and Hebrew', () => {
    const { unmount } = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    expect(screen.getByTestId('growth-pilot-approve-hint')).toHaveTextContent('Nothing goes live yet.');
    unmount();
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'he' });
    expect(screen.getByTestId('growth-pilot-approve-hint')).toHaveTextContent(heMessages.GrowthPilot.waiting.approveHint.target);
  });

  it('addresses the person, not a third party, in the Hebrew approve hint and the protected-ad note', () => {
    expect(heMessages.GrowthPilot.waiting.approveHint.target).toContain('עבורכם');
    expect(heMessages.GrowthPilot.waiting.approveHint.target).not.toContain('עבורו');
    expect(JSON.stringify(heMessages)).not.toContain('כבויים עבורו');
  });

  it('puts the cursor in the change box as soon as "Ask for a change" is pressed', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    expect(screen.queryByTestId('growth-pilot-change-input')).toBeNull();
    fireEvent.click(screen.getByTestId('growth-pilot-change'));
    expect(screen.getByTestId('growth-pilot-change-input')).toHaveFocus();
  });

  it('puts the cursor in the "Something else to grow" box when it opens, and ties the hint to it', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    expect(screen.queryByTestId('growth-pilot-new-target-input')).toBeNull();
    fireEvent.click(screen.getByTestId('growth-pilot-new-target'));
    const input = screen.getByTestId('growth-pilot-new-target-input');
    expect(input).toHaveFocus();
    expect(input).toHaveAccessibleDescription(/A product, a service or a group of people/);
  });

  it('sends a change request to the AI and shows it while the AI rewrites', async () => {
    const fetchMock = stubFetch({ body: page({ proposals: [{ ...PROPOSAL, status: 'revising', changes: [{ text: 'Only Tel Aviv', on: 'x', outcome: 'pending', failureCode: null }] }] }) });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    fireEvent.click(screen.getByTestId('growth-pilot-change'));
    fireEvent.change(screen.getByTestId('growth-pilot-change-input'), { target: { value: 'Only Tel Aviv' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to the AI' }));
    await waitFor(() => expect(sent(fetchMock)).toEqual({ url: `${BASE}/proposals/pr1`, body: { action: 'revise', request: 'Only Tel Aviv' } }));
    expect(await screen.findByText('The AI is updating this proposal...')).toBeInTheDocument();
    expect(screen.getByText('You asked: Only Tel Aviv')).toBeInTheDocument();
  });

  it('says when the AI could not make a change, and asks for a new target in the person words', async () => {
    const failedChange = { ...PROPOSAL, changes: [{ text: 'x', on: 'x', outcome: 'failed' as const, failureCode: 'quota_exceeded' }] };
    const fetchMock = stubFetch({ status: 201, body: page() });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [failedChange] })} />, { locale: 'en' });
    expect(screen.getByTestId('growth-pilot-proposal')).toHaveTextContent('The AI could not make that change (today\'s AI limit is used up, it resets tomorrow). The proposal is unchanged.');
    expect(screen.getByTestId('growth-pilot-proposal')).not.toHaveTextContent('ask again');
    expect(heMessages.GrowthPilot.waiting.changeFailed.trim().endsWith('.')).toBe(true);
    expect(heMessages.GrowthPilot.waiting.changeFailed.split('. ')).toHaveLength(2);
    fireEvent.click(screen.getByTestId('growth-pilot-new-target'));
    const form = screen.getByTestId('growth-pilot-new-target-form');
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'Accountants in the north' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Propose it' }));
    await waitFor(() => expect(sent(fetchMock)).toEqual({ url: `${BASE}/targets`, body: { request: 'Accountants in the north' } }));
  });

  it.each(['en', 'he'] as const)('tells screen readers the new idea is being worked on while it is proposed (%s)', async (locale) => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale });
    fireEvent.click(screen.getByTestId('growth-pilot-new-target'));
    const note = screen.getByTestId('growth-pilot-new-target-working');
    expect(note).toBeEmptyDOMElement();
    fireEvent.change(screen.getByTestId('growth-pilot-new-target-input'), { target: { value: 'Accountants' } });
    fireEvent.submit(screen.getByTestId('growth-pilot-new-target-form'));
    await waitFor(() => expect(note).toHaveTextContent(locale === 'en' ? 'Thinking up the idea - this can take a few seconds.' : heMessages.GrowthPilot.newTarget.working));
  });

  it('words the activity log without the word "target"', () => {
    const activity: GrowthActivityView[] = [
      { id: 'a1', kind: 'targets_proposed', byPilot: true, subject: null, count: 3, targetId: null, detail: null, on: '2026-10-13T10:00:00Z' },
      { id: 'a2', kind: 'target_requested', byPilot: false, subject: 'Accountants', count: null, targetId: null, detail: null, on: '2026-10-13T11:00:00Z' },
    ];
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ activity })} />, { locale: 'en' });
    const log = screen.getByTestId('growth-pilot-activity');
    expect(log).toHaveTextContent('Suggested 3 things to grow');
    expect(log).toHaveTextContent('You asked us to grow something new: Accountants');
    expect(log).not.toHaveTextContent(/target/i);
  });

  it('tells the person a failed step turned nothing on and cost nothing, but not for live changes', () => {
    const activity: GrowthActivityView[] = [
      { id: 'f1', kind: 'analysis_failed', byPilot: true, subject: null, count: null, targetId: null, detail: null, on: '2026-10-13T10:00:00Z' },
      { id: 'f2', kind: 'budget_change_failed', byPilot: true, subject: 'Accountants', count: null, targetId: null, detail: null, on: '2026-10-13T11:00:00Z' },
    ];
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ activity })} />, { locale: 'en' });
    const log = screen.getByTestId('growth-pilot-activity');
    expect(within(log).getAllByText('Nothing was turned on and no money was spent. Try again from this page.')).toHaveLength(1);
    expect(within(log).getAllByText('Nothing was changed - your live ads keep running as they were. Try again from this page.')).toHaveLength(1);
  });

  it('says what the empty activity log will fill with', () => {
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ activity: [] })} />, { locale: 'en' });
    const section = screen.getByRole('region', { name: 'What the pilot did' });
    expect(section).toHaveTextContent('will be listed here');
    expect(section).not.toHaveTextContent(/^What the pilot didNothing yet\.$/);
  });

  it('explains what Pause does, and that running ads are untouched', async () => {
    stubFetch({ body: page({ status: 'paused' }) });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'en' });
    expect(screen.getByTestId('growth-pilot-status-hint')).toHaveTextContent('Ads you already turned on keep running');
    fireEvent.click(screen.getByTestId('growth-pilot-pause'));
    await waitFor(() => expect(screen.getByTestId('growth-pilot-status-hint')).toHaveTextContent('Press Resume to continue'));
    expect(screen.getByTestId('growth-pilot-status-hint')).toHaveTextContent('keep running');
  });

  it('pauses the pilot, and reads in Hebrew with the activity worded', async () => {
    const fetchMock = stubFetch({ body: page({ status: 'paused' }) });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page()} />, { locale: 'he' });
    expect(screen.getByTestId('growth-pilot-status')).toHaveTextContent(heMessages.GrowthPilot.header.active);
    // "Suggested one thing to grow", worded by the Hebrew plural rule.
    expect(screen.getByTestId('growth-pilot-activity')).toHaveTextContent('\u05d4\u05e6\u05d9\u05e2 \u05d3\u05d1\u05e8 \u05d0\u05d7\u05d3 \u05dc\u05e7\u05d3\u05dd');
    fireEvent.click(screen.getByTestId('growth-pilot-pause'));
    await waitFor(() => expect(sent(fetchMock)).toEqual({ url: `${BASE}/pause`, body: { paused: true } }));
    expect(await screen.findByText(heMessages.GrowthPilot.header.paused)).toBeInTheDocument();
  });

  describe('ads', () => {
    const ACTIVE_TARGET = { id: 't1', kind: 'service' as const, name: 'Pro plan', description: '20 documents', audience: 'Small offices', status: 'active' as const, origin: 'site' as const, briefId: 'b1', adsStatus: 'ready' as const, adsFailure: null, landingPageId: null, landingStatus: 'published' as const, landingFailure: null, audienceStatus: 'approved' as const, audienceFailure: null, publishStatus: 'none' as const, publishFailure: null, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
    const ADS: GrowthProposalView = { ...PROPOSAL, id: 'ad1', kind: 'ads', briefId: 'b1', previewImageIds: ['i1', 'i2'], draft: { kind: 'service', name: 'Pro plan', description: '', audience: '', reason: '' } };

    it('says a paused target makes nothing new instead of promising "Next: ads"', () => {
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [{ ...ACTIVE_TARGET, status: 'paused' as const }] })} />, { locale: 'en' });
      const line = screen.getByTestId('growth-pilot-target-ads');
      expect(line).toHaveTextContent('Paused: nothing new is made for this one');
      expect(line).not.toHaveTextContent('Next:');
    });

    it('says approving ads publishes nothing yet', () => {
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ADS], targets: [ACTIVE_TARGET] })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-approve-hint')).toHaveTextContent('They are not published yet');
    });

    it('shows the ads with previews, a way into the Ad Studio, and the same approve / change / reject', async () => {
      const fetchMock = stubFetch({ body: page({ proposals: [{ ...ADS, status: 'revising', changes: [{ text: 'Brighter', on: 'x', outcome: 'pending', failureCode: null }] }], targets: [ACTIVE_TARGET] }) });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ADS], targets: [ACTIVE_TARGET] })} />, { locale: 'en' });
      const card = screen.getByTestId('growth-pilot-proposal');
      expect(card).toHaveTextContent(`Ads for ${isolate('Pro plan')}`);
      const images = within(screen.getByTestId('growth-pilot-ads-preview')).getAllByRole('img');
      expect(images.map((image) => image.getAttribute('alt'))).toEqual(['Ad image 1 of 2', 'Ad image 2 of 2']);
      expect(images.map((image) => image.getAttribute('src'))).toEqual(['/api/orgs/o/projects/p/ad-studio/briefs/b1/images/i1/media', '/api/orgs/o/projects/p/ad-studio/briefs/b1/images/i2/media']);
      expect(screen.getByTestId('growth-pilot-open-studio')).toHaveAttribute('href', '/orgs/o/projects/p/ad-studio?brief=b1&step=review');
      expect(screen.getByTestId('growth-pilot-target-ads')).toHaveTextContent('Ads are waiting for your approval');

      fireEvent.click(screen.getByTestId('growth-pilot-change'));
      expect(screen.getByTestId('growth-pilot-change-input')).toHaveAttribute('placeholder', expect.stringContaining('brighter photos'));
      fireEvent.change(screen.getByTestId('growth-pilot-change-input'), { target: { value: 'Brighter' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send to the AI' }));
      await waitFor(() => expect(sent(fetchMock)).toEqual({ url: BASE + '/proposals/ad1', body: { action: 'revise', request: 'Brighter' } }));
      expect(await screen.findByText('The AI is rewriting the ideas and making new images...')).toBeInTheDocument();
    });

    it('keeps advancing while ads are being made, one unit per call, and stops when they are ready', async () => {
      const building = page({ proposals: [], targets: [{ ...ACTIVE_TARGET, adsStatus: 'building' }] });
      const fetchMock = stubFetch({ body: building }, { body: page({ proposals: [ADS], targets: [ACTIVE_TARGET] }) });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={building} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-target-ads')).toHaveAttribute('data-ads', 'building');
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2), { timeout: 4000 });
      expect(fetchMock.mock.calls.every((call) => call[0] === BASE + '/advance')).toBe(true);
      expect(await screen.findByText(`Ads for ${isolate('Pro plan')}`)).toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, 1800));
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('never shows a raw failure code: unknown ones become a plain sentence, in Hebrew too', () => {
      const target = { ...ACTIVE_TARGET, publishStatus: 'failed' as const, publishFailure: 'meta_error_190', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], createdOn: '', updatedOn: '', adsStatus: 'failed' as const, adsFailure: 'no_images' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      expect(screen.getByText('Publishing failed (something went wrong, try again in a minute). No ad was switched on, so nothing was spent.')).toBeInTheDocument();
      expect(screen.getByText('The ads could not be made (no image passed the quality check, ask for a change to try again). Open the details for what to do next.')).toBeInTheDocument();
      expect(view.container).not.toHaveTextContent('meta_error_190');
      view.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'he' });
      expect(he.container).not.toHaveTextContent('meta_error_190');
      expect(he.container).not.toHaveTextContent('no_images');
    });

    it.each([
      ['automation_stopped', 'Resume automation', heMessages.GrowthPilot.reasons.automation_stopped],
      ['meta_unavailable', 'Ad platform connections', heMessages.GrowthPilot.reasons.meta_unavailable],
      ['platform_error', 'did not answer', heMessages.GrowthPilot.reasons.platform_error],
    ])('a stored %s failure says what to do instead of "something went wrong", in both languages', (code, hint, hebrew) => {
      const target = { ...ACTIVE_TARGET, publishStatus: 'failed' as const, publishFailure: code, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], createdOn: '', updatedOn: '' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      expect(view.container).toHaveTextContent(hint);
      expect(view.container).not.toHaveTextContent('something went wrong');
      expect(view.container).not.toHaveTextContent(code);
      view.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'he' });
      expect(he.container).toHaveTextContent(hebrew);
    });

    it('reassures that a failed publish spent nothing, once, and says the same in Hebrew', () => {
      const target = { ...ACTIVE_TARGET, publishStatus: 'failed' as const, publishFailure: 'quota_exceeded', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      const line = screen.getByText(/^Publishing failed/);
      expect(line).toHaveTextContent('too many requests right now, try again in a few minutes). No ad was switched on, so nothing was spent.');
      expect(line.textContent?.match(/nothing was spent/g)).toHaveLength(1);
      view.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'he' });
      expect(he.container).toHaveTextContent('שום מודעה לא הופעלה, ולכן לא הוצא כסף');
    });

    it('says when trying again will not help (AI account out of credit) and never leaks the code, in Hebrew too', () => {
      const target = { ...ACTIVE_TARGET, adsStatus: 'failed' as const, adsFailure: 'provider_billing', publishStatus: 'failed' as const, publishFailure: 'upload_failed', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      expect(view.container).toHaveTextContent('trying again will not help - please contact GrowthOS support');
      expect(view.container).toHaveTextContent('the upload to Facebook and Instagram did not go through');
      expect(view.container).not.toHaveTextContent('provider_billing');
      expect(view.container).not.toHaveTextContent('upload_failed');
      view.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'he' });
      expect(he.container).toHaveTextContent('ניסיון נוסף לא יעזור');
      expect(he.container).not.toHaveTextContent('provider_billing');
    });

    it('words a timed-out or idea-less ads run in plain language, in Hebrew too', () => {
      const target = { ...ACTIVE_TARGET, adsStatus: 'failed' as const, adsFailure: 'timed_out', publishStatus: 'failed' as const, publishFailure: 'no_concepts', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      expect(view.container).toHaveTextContent('it took too long and was given up');
      expect(view.container).toHaveTextContent('could not come up with ideas');
      expect(view.container).not.toHaveTextContent('something went wrong');
      expect(view.container).not.toHaveTextContent('timed_out');
      view.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'he' });
      expect(he.container).toHaveTextContent('לקח יותר מדי זמן');
      expect(he.container).not.toHaveTextContent('no_concepts');
    });

    it('explains a restricted ad account in words, in both languages', () => {
      const target = { ...ACTIVE_TARGET, publishStatus: 'failed' as const, publishFailure: 'meta_account_restricted', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      expect(view.container).toHaveTextContent('Facebook has restricted your ad account');
      expect(view.container).not.toHaveTextContent('meta_account_restricted');
      expect(view.container).not.toHaveTextContent('something went wrong');
      view.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'he' });
      expect(he.container).toHaveTextContent('הגבילה את חשבון המודעות');
      expect(he.container).not.toHaveTextContent('meta_account_restricted');
    });

    it('explains a publish failure the person can act on instead of "try again"', () => {
      const target = { ...ACTIVE_TARGET, publishStatus: 'failed' as const, publishFailure: 'account_action_required', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      expect(view.container).toHaveTextContent("verify your ad account in Facebook's ad tool, Ads Manager, at");
      expect(view.container).not.toHaveTextContent('account_action_required');
      view.unmount();
      const auth = { ...target, publishFailure: 'auth_failed', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [auth] })} />, { locale: 'en' });
      expect(screen.getByText(/reconnect your ad account in Ad platform connections/)).toBeInTheDocument();
    });

    it('says what to do when the saved Facebook login is incomplete instead of "try again"', () => {
      const target = { ...ACTIVE_TARGET, publishStatus: 'failed' as const, publishFailure: 'invalid_credential', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      expect(view.container).toHaveTextContent('login looks incomplete or wrong, save the connection again in Ad platform connections');
      expect(view.container).not.toHaveTextContent('something went wrong');
      expect(view.container).not.toHaveTextContent('invalid_credential');
      view.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'he' });
      expect(he.container).toHaveTextContent('נראים חסרים או שגויים');
      expect(he.container).not.toHaveTextContent('invalid_credential');
    });

    it('does not blame the daily AI limit when the ad platform rate-limits a publish', () => {
      const target = { ...ACTIVE_TARGET, publishStatus: 'failed' as const, publishFailure: 'quota_exceeded', videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'en' });
      expect(view.container).toHaveTextContent('Facebook and Instagram are receiving too many requests');
      expect(view.container).not.toHaveTextContent('AI limit');
      view.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [target] })} />, { locale: 'he' });
      expect(he.container).toHaveTextContent('פייסבוק ואינסטגרם מקבלות כרגע יותר מדי בקשות');
    });

    it('says why ads failed, and starts them for an approved target that has none yet', async () => {
      const waiting = page({ proposals: [], targets: [{ ...ACTIVE_TARGET, briefId: null, adsStatus: 'none' }] });
      const fetchMock = stubFetch({ body: page({ proposals: [], targets: [{ ...ACTIVE_TARGET, adsStatus: 'failed', adsFailure: 'quota_exceeded' }] }) });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={waiting} />, { locale: 'en' });
      await waitFor(() => expect(sent(fetchMock).url).toBe(BASE + '/advance'));
      expect(await screen.findByText('The ads could not be made (today\'s AI limit is used up, it resets tomorrow). Open the details for what to do next.')).toBeInTheDocument();
    });
  });

  describe('landing pages', () => {
    const CONTENT = { eyebrow: 'For small offices', headline: 'Sign 20 documents a month', subheadline: 'On WhatsApp, for 20 ILS.', benefits: [{ title: 'Fast', text: 'Signed in seconds' }], steps: ['Upload', 'Send'], faq: [{ question: 'Price?', answer: '20 ILS a month' }], ctaText: 'Start now', closingHeadline: 'Ready to sign?' };
    const PAGE = { id: 'lp1', targetId: 't1', slug: 'abcDEF123456', status: 'draft' as const, content: CONTENT, dir: 'ltr' as const, ctaUrl: 'https://easy-sign.co.il/?utm_source=growthos&utm_medium=landing_page&utm_campaign=abcDEF123456', publishedOn: null };
    const TARGET = { id: 't1', kind: 'service' as const, name: 'Pro plan', description: '20 documents', audience: 'Small offices', status: 'active' as const, origin: 'site' as const, briefId: 'b1', adsStatus: 'approved' as const, adsFailure: null, landingPageId: 'lp1', landingStatus: 'ready' as const, landingFailure: null, audienceStatus: 'approved' as const, audienceFailure: null, publishStatus: 'none' as const, publishFailure: null, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
    const PROPOSAL_LP: GrowthProposalView = { ...PROPOSAL, id: 'p-lp', kind: 'landing_page', landingPageId: 'lp1', draft: { kind: 'service', name: 'Pro plan', description: '', audience: '', reason: '' } };

    it('warns that approving the page puts it online', () => {
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PROPOSAL_LP], targets: [TARGET], landingPages: [PAGE] })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-approve-hint')).toHaveTextContent('the page goes online at a public address');
    });

    it('shows the page it proposes, as visitors will see it, with the button leading to the tagged site', () => {
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PROPOSAL_LP], targets: [TARGET], landingPages: [PAGE] })} />, { locale: 'en' });
      const card = screen.getByTestId('growth-pilot-proposal');
      expect(card).toHaveTextContent(`Web page for ${isolate('Pro plan')}`);
      expect(card).toHaveTextContent('The page people see after they click your ad.');
      expect(card).toHaveTextContent('Sign 20 documents a month - On WhatsApp, for 20 ILS.');
      expect(screen.queryByTestId('growth-pilot-landing-preview')).toBeNull();
      fireEvent.click(screen.getByTestId('growth-pilot-landing-toggle'));
      const preview = screen.getByTestId('growth-pilot-landing-preview');
      expect(within(preview).getByRole('heading', { level: 1 })).toHaveTextContent('Sign 20 documents a month');
      expect(within(preview).getByTestId('growth-landing-cta')).toHaveAttribute('href', PAGE.ctaUrl);
      expect(preview).toHaveTextContent('/lp/abcDEF123456');
      expect(screen.getByTestId('growth-pilot-target-landing')).toHaveTextContent('Web page waiting for your approval');
    });

    it('links a published page from its target, and says why one could not be written', () => {
      renderWithIntl(
        <GrowthPilotApp
          orgId="o"
          projectId="p"
          initial={page({ proposals: [], targets: [{ ...TARGET, landingStatus: 'published' }, { ...TARGET, id: 't2', landingPageId: null, landingStatus: 'failed', landingFailure: 'quota_exceeded', audienceStatus: 'approved' as const, audienceFailure: null, publishStatus: 'none' as const, publishFailure: null, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' }], landingPages: [{ ...PAGE, status: 'published' }] })}
        />,
        { locale: 'en' },
      );
      const [live, failed] = screen.getAllByTestId('growth-pilot-target-landing');
      expect(live).toHaveTextContent('Web page live');
      expect(within(live).getByTestId('growth-pilot-landing-link')).toHaveAttribute('href', '/lp/abcDEF123456');
      expect(failed).toHaveTextContent('The web page could not be written (today\'s AI limit is used up, it resets tomorrow). Open the details for what to do next.');
    });
  });

  describe('audiences', () => {
    const TARGET = { id: 't1', kind: 'audience' as const, name: 'Freelancers', description: 'Self-employed', audience: 'Fast', status: 'active' as const, origin: 'site' as const, briefId: 'b1', adsStatus: 'approved' as const, adsFailure: null, landingPageId: null, landingStatus: 'published' as const, landingFailure: null, audienceStatus: 'ready' as const, audienceFailure: null, publishStatus: 'none' as const, publishFailure: null, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
    const PLAN = { summary: 'Freelancers in Israel who sign contracts', targeting: { countries: ['IL'], ageMin: 25, ageMax: 65, genders: [] as ('male' | 'female')[], customAudiences: [], interests: [{ id: 'i1', name: 'Freelancer', sizeLower: 1, sizeUpper: 2 }] }, unresolvedInterests: ['Paperwork'], reach: { lower: 52000, upper: 81000 }, meta: 'ok' };
    const AUDIENCE: GrowthProposalView = { ...PROPOSAL, id: 'p-aud', kind: 'audience', audience: PLAN, draft: { kind: 'audience', name: 'Freelancers', description: '', audience: '', reason: '' } };

    it('shows who the ads reach - countries, ages, genders, matched interests, the reach - for approval', () => {
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [AUDIENCE], targets: [TARGET] })} />, { locale: 'en' });
      const card = screen.getByTestId('growth-pilot-proposal');
      expect(card).toHaveTextContent(`Who will see the ads for ${isolate('Freelancers')}`);
      const audience = screen.getByTestId('growth-pilot-audience');
      expect(audience).toHaveTextContent('Freelancers in Israel who sign contracts');
      expect(audience).toHaveTextContent('Israel');
      expect(audience).toHaveTextContent('Ages 25-65+');
      expect(audience).toHaveTextContent('Everyone');
      expect(screen.getAllByTestId('growth-pilot-audience-interest').map((chip) => chip.textContent)).toEqual(['Freelancer']);
      expect(audience).toHaveTextContent('Paperwork');
      expect(screen.getByTestId('growth-pilot-audience-reach')).toHaveTextContent(/Facebook and Instagram estimate 52K-81K people a month/);
      expect(screen.queryByTestId('growth-pilot-audience-meta')).toBeNull();
      expect(screen.getByTestId('growth-pilot-target-audience')).toHaveTextContent('The people to reach are waiting for your approval');
    });

    it('an approved audience says what happens next, in English and Hebrew', () => {
      const { unmount } = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [{ ...TARGET, audienceStatus: 'approved' }] })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-target-audience')).toHaveTextContent('the ads will be shown to these people once you publish them');
      unmount();
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [{ ...TARGET, audienceStatus: 'approved' }] })} />, { locale: 'he' });
      expect(screen.getByTestId('growth-pilot-target-audience')).toHaveTextContent('כשתפרסמו אותן');
    });

    it('without Meta says how to get the interests matched, and shows a failed audience with its reason', () => {
      const noMeta = { ...AUDIENCE, audience: { ...PLAN, meta: 'no_meta_credential', reach: null, targeting: { ...PLAN.targeting, interests: [], genders: ['female' as const] } } };
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [noMeta], targets: [{ ...TARGET, audienceStatus: 'failed', audienceFailure: 'quota_exceeded' }] })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-audience-meta')).toHaveTextContent('Connect your Facebook and Instagram ad account');
      expect(screen.getByTestId('growth-pilot-audience')).toHaveTextContent('Women');
      expect(screen.queryByTestId('growth-pilot-audience-reach')).toBeNull();
      expect(screen.getByTestId('growth-pilot-audience-meta').textContent ?? '').not.toMatch(/^Meta /);
      expect(screen.getByTestId('growth-pilot-target-audience')).toHaveTextContent('We could not work out who to reach (today\'s AI limit is used up, it resets tomorrow). Open the details for what to do next.');
    });

    it('puts the connect link right under the "connect your ad account" note, only when that is what is missing', () => {
      const href = '/api/integrations/meta/start?orgId=o';
      const noMeta = { ...AUDIENCE, audience: { ...PLAN, meta: 'no_meta_credential', reach: null } };
      const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" metaConnectHref={href} initial={page({ proposals: [noMeta], targets: [TARGET] })} />, { locale: 'en' });
      const link = within(screen.getByTestId('growth-pilot-audience-meta')).getByTestId('growth-pilot-audience-connect-meta');
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveTextContent('Connect Facebook and Instagram');
      view.unmount();
      // Meta answered badly: connecting again would not help, so no link.
      const failed = { ...AUDIENCE, audience: { ...PLAN, meta: 'meta_error', reach: null } };
      const second = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" metaConnectHref={href} initial={page({ proposals: [failed], targets: [TARGET] })} />, { locale: 'en' });
      expect(screen.queryByTestId('growth-pilot-audience-connect-meta')).toBeNull();
      second.unmount();
      // No link available (no permission): the note stays, without a dead link.
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [noMeta], targets: [TARGET] })} />, { locale: 'he' });
      expect(screen.queryByTestId('growth-pilot-audience-connect-meta')).toBeNull();
    });
  });

  describe('publishing', () => {
    const TARGET = { id: 't1', kind: 'service' as const, name: 'Free plan', description: '', audience: '', status: 'active' as const, origin: 'site' as const, briefId: 'b1', adsStatus: 'approved' as const, adsFailure: null, landingPageId: null, landingStatus: 'published' as const, landingFailure: null, audienceStatus: 'approved' as const, audienceFailure: null, publishStatus: 'ready' as const, publishFailure: null, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
    const PLAN = { destination: 'meta' as const, imageIds: ['i1', 'i2'], dailyBudget: 20, linkUrl: 'https://app.growthos.io/lp/abc', campaignName: 'EasySign - Free plan', countries: ['IL'] };
    const PUBLISH: GrowthProposalView = { ...PROPOSAL, id: 'pub1', kind: 'publish', briefId: 'b1', publish: PLAN, previewImageIds: ['i1', 'i2'], draft: { kind: 'service', name: 'Free plan', description: '', audience: '', reason: '' } };

    it('does not scold a newcomer for an empty budget box: a calm hint first, a warning only for zero', () => {
      const empty: GrowthProposalView = { ...PUBLISH, publish: { ...PLAN, dailyBudget: undefined as unknown as number } };
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [empty], targets: [TARGET] })} />, { locale: 'en' });
      const box = screen.getByTestId('growth-pilot-budget');
      expect(box).toHaveValue(null);
      expect(box).toBeValid();
      expect(box).toHaveAccessibleDescription(/^Not sure what to enter\? A small amount is fine to start/);
      expect(document.getElementById('growth-pilot-budget-hint')).not.toHaveClass('text-destructive');
      expect(screen.getByTestId('growth-pilot-approve')).toBeDisabled();
      fireEvent.change(box, { target: { value: '0' } });
      expect(document.getElementById('growth-pilot-budget-hint')).toHaveClass('text-destructive');
    });

    it.each(['en', 'he'] as const)('tells screen readers the decision is being worked on while it is saved (%s)', async (locale) => {
      vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale });
      const card = screen.getByTestId('growth-pilot-proposal');
      expect(within(card).getByTestId('growth-pilot-working')).toBeEmptyDOMElement();
      fireEvent.click(within(card).getByTestId('growth-pilot-approve'));
      const note = await within(card).findByRole('status');
      await waitFor(() => expect(note).toHaveTextContent(locale === 'en' ? 'Working on it - this can take a few seconds.' : heMessages.GrowthPilot.waiting.working));
    });

    it.each(['en', 'he'] as const)('when publishing fails because Meta is not connected, the error offers the connect link (%s)', async (locale) => {
      stubFetch({ status: 409, body: { error: 'meta_unavailable' } });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" metaConnectHref="/api/integrations/meta/start?orgId=o" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale });
      fireEvent.click(within(screen.getByTestId('growth-pilot-proposal')).getByTestId('growth-pilot-approve'));
      const alert = await screen.findByRole('alert');
      const link = within(alert).getByTestId('growth-pilot-error-connect-meta');
      expect(link).toHaveAttribute('href', '/api/integrations/meta/start?orgId=o');
      expect(link).toHaveTextContent(locale === 'en' ? 'Connect Facebook and Instagram' : heMessages.GrowthPilot.publish.status.connect);
    });

    it.each(['en', 'he'] as const)('when publishing fails because automation is paused, the error links to the AI helper (%s)', async (locale) => {
      stubFetch({ status: 409, body: { error: 'automation_stopped' } });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale });
      fireEvent.click(within(screen.getByTestId('growth-pilot-proposal')).getByTestId('growth-pilot-approve'));
      const alert = await screen.findByRole('alert');
      const link = within(alert).getByTestId('growth-pilot-error-open-automation');
      expect(link.getAttribute('href')).toMatch(/\/orgs\/o\/projects\/p\/automation$/);
      expect(link).toHaveTextContent(locale === 'en' ? 'Open AI helper' : heMessages.GrowthPilot.errors.automationOpen);
    });

    it('other errors, and a missing connect link, show no connect link', async () => {
      stubFetch({ status: 409, body: { error: 'meta_unavailable' } });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale: 'en' });
      fireEvent.click(within(screen.getByTestId('growth-pilot-proposal')).getByTestId('growth-pilot-approve'));
      expect(await screen.findByRole('alert')).toHaveTextContent('Ad platform connections');
      expect(screen.queryByTestId('growth-pilot-error-connect-meta')).toBeNull();
    });

    it('publishes the approved images paused, at the budget the person sets - a yes or no, not a change for the AI', async () => {
      const fetchMock = stubFetch({ body: page({ proposals: [], targets: [{ ...TARGET, publishStatus: 'published' }] }) }, { body: { status: 'ok', since: 'a', until: 'b', summary: { totals: { spend: 0, impressions: 0, clicks: 0, linkClicks: 0, conversions: 0, ctr: null, cpc: null, costPerConversion: null }, daily: [], byTarget: {} } } });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale: 'en' });
      const card = screen.getByTestId('growth-pilot-proposal');
      expect(card).toHaveTextContent(`Publish the ads for ${isolate('Free plan')}`);
      expect(screen.getByTestId('growth-pilot-publish')).toHaveTextContent('The 2 approved images go to Facebook and Instagram as ready-but-switched-off ads');
      expect(screen.getByTestId('growth-pilot-publish')).toHaveTextContent('https://app.growthos.io/lp/abc');
      expect(screen.getByTestId('growth-pilot-publish')).toHaveTextContent('The page people open after clicking: https://app.growthos.io/lp/abc');
      expect(screen.getByTestId('growth-pilot-publish')).toHaveTextContent('Shown in: Israel');
      expect(within(screen.getByTestId('growth-pilot-ads-preview')).getAllByRole('img')).toHaveLength(2);
      expect(within(card).queryByTestId('growth-pilot-change')).toBeNull();
      expect(screen.getByTestId('growth-pilot-budget')).toHaveAccessibleDescription('The most you will spend per day, in your ad account currency, once you turn the ads on. Nothing is spent before that.');
      fireEvent.change(screen.getByTestId('growth-pilot-budget'), { target: { value: '0' } });
      expect(within(card).getByTestId('growth-pilot-approve')).toBeDisabled();
      expect(screen.getByTestId('growth-pilot-budget')).toHaveAccessibleDescription(/Enter a daily budget above zero to publish/);
      expect(screen.getByTestId('growth-pilot-budget')).toBeInvalid();
      fireEvent.change(screen.getByTestId('growth-pilot-budget'), { target: { value: '35' } });
      expect(screen.getByTestId('growth-pilot-budget')).toHaveAccessibleDescription(/^The most you will spend/);
      expect(screen.getByTestId('growth-pilot-budget')).toBeValid();
      fireEvent.click(within(card).getByTestId('growth-pilot-approve'));
      await waitFor(() => expect(sent(fetchMock)).toEqual({ url: BASE + '/proposals/pub1', body: { action: 'approve', dailyBudget: 35 } }));
      expect(await screen.findByTestId('growth-pilot-target-publish')).toHaveTextContent('On Facebook and Instagram, switched off - not showing to anyone');
    });

    it('names the countries in the reader\'s language instead of codes', () => {
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale: 'he' });
      expect(screen.getByTestId('growth-pilot-publish')).toHaveTextContent('ישראל');
      expect(screen.getByTestId('growth-pilot-publish')).not.toHaveTextContent('IL');
    });

    it('turning on is its own decision, saying it starts spending', () => {
      const ACTIVATE = { ...PUBLISH, id: 'act1', kind: 'activate' as const };
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ACTIVATE], targets: [{ ...TARGET, publishStatus: 'published' }] })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-proposal')).toHaveTextContent(`Turn on the ads for ${isolate('Free plan')}`);
      expect(screen.getByTestId('growth-pilot-publish')).toHaveTextContent('Turning them on makes them visible and starts spending - up to 20 a day');
      expect(screen.getByTestId('growth-pilot-approve')).toHaveTextContent('Turn on the ads');
      expect(screen.queryByTestId('growth-pilot-budget')).toBeNull();
    });

    it('tells a newcomer where to turn the ads on, only while that card is waiting', () => {
      const ACTIVATE = { ...PUBLISH, id: 'act1', kind: 'activate' as const };
      const published = [{ ...TARGET, publishStatus: 'published' as const }];
      const waiting = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ACTIVATE], targets: published })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-turn-on-waiting')).toHaveTextContent('turn them on in the "Turn on the ads" card waiting for your approval');
      waiting.unmount();
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ACTIVATE], targets: published })} />, { locale: 'he' });
      expect(screen.getByTestId('growth-pilot-turn-on-waiting')).toHaveTextContent('הפעילו אותן בכרטיס');
      he.unmount();
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: published })} />, { locale: 'en' });
      expect(screen.queryByTestId('growth-pilot-turn-on-waiting')).toBeNull();
      expect(screen.getByTestId('growth-pilot-turn-on-declined')).toHaveTextContent('The ads stay switched off and nothing is spent');
    });

    it('when no turn-on card is waiting, says the ads stay off and how to turn them on, in English and Hebrew', () => {
      const ACTIVATE = { ...PUBLISH, id: 'act1', kind: 'activate' as const };
      const published = [{ ...TARGET, publishStatus: 'published' as const }];
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: published })} />, { locale: 'he' });
      expect(screen.getByTestId('growth-pilot-turn-on-declined')).toHaveTextContent('נשארות כבויות');
      he.unmount();
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ACTIVATE], targets: published })} />, { locale: 'en' });
      expect(screen.queryByTestId('growth-pilot-turn-on-declined')).toBeNull();
    });

    it('when the ads link exists, the declined turn-on line points to it, in English and Hebrew', () => {
      const published = [{ ...TARGET, publishStatus: 'published' as const, adsManagerUrl: 'https://business.facebook.com/x' }];
      const he = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: published })} />, { locale: 'he' });
      expect(screen.getByTestId('growth-pilot-turn-on-declined')).toHaveTextContent('היכנסו דרך הקישור');
      he.unmount();
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: published })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-turn-on-declined')).toHaveTextContent('use the "Open in Facebook Ads Manager" link here');
      expect(screen.getByTestId('growth-pilot-ads-manager')).toBeTruthy();
    });

    it('Reject on the publish and turn-on cards says what it really does, in English and Hebrew', () => {
      const ACTIVATE = { ...PUBLISH, id: 'act1', kind: 'activate' as const };
      const published = [{ ...TARGET, publishStatus: 'published' as const }];
      const publish = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-reject-hint')).toHaveTextContent('the ads are not sent to Facebook and Instagram and no money is spent');
      publish.unmount();
      const activate = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ACTIVATE], targets: published })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-reject-hint')).toHaveTextContent('the ads stay switched off and no money is spent');
      expect(screen.getByTestId('growth-pilot-reject-hint')).not.toHaveTextContent('nothing is published');
      activate.unmount();
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ACTIVATE], targets: published })} />, { locale: 'he' });
      expect(screen.getByTestId('growth-pilot-reject-hint')).toHaveTextContent(heMessages.GrowthPilot.waiting.rejectHintActivate);
    });

    it('rejecting the turn-on card says the ads stay off, not "want something else"', async () => {
      const ACTIVATE = { ...PUBLISH, id: 'act1', kind: 'activate' as const };
      const published = [{ ...TARGET, publishStatus: 'published' as const }];
      // The first call is the results box that a published target loads on its own; the second is the Reject.
      stubFetch({ status: 500, body: { error: 'generic' } }, { body: page({ proposals: [], targets: published }) });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ACTIVATE], targets: published })} />, { locale: 'en' });
      fireEvent.click(screen.getByTestId('growth-pilot-reject'));
      const notice = await screen.findByTestId('growth-pilot-rejected-notice');
      expect(notice).toHaveTextContent('Your ads stay switched off and no money was spent.');
      expect(notice).toHaveTextContent('turn them on in your Facebook and Instagram ad account');
      expect(notice).not.toHaveTextContent('Something else to grow');
      expect(heMessages.GrowthPilot.waiting.rejectedTurnOnDone).toContain(heMessages.GrowthPilot.publish.status.turnOnDeclined.split('. ')[1]);
    });

    it('rejecting the ads card points to "Suggestions for changes", not "Something else to grow"', async () => {
      const ADS_CARD: GrowthProposalView = { ...PROPOSAL, id: 'ad9', kind: 'ads', briefId: 'b1', previewImageIds: [], draft: { kind: 'service', name: 'Pro plan', description: '', audience: '', reason: '' } };
      stubFetch({ body: page({ proposals: [], targets: [TARGET] }) });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ADS_CARD], targets: [TARGET] })} />, { locale: 'en' });
      fireEvent.click(screen.getByTestId('growth-pilot-reject'));
      const notice = await screen.findByTestId('growth-pilot-rejected-notice');
      expect(notice).toHaveTextContent('Nothing was published and no money was spent.');
      expect(notice).toHaveTextContent('Suggestions for changes');
      expect(notice).not.toHaveTextContent('Something else to grow');
      expect(heMessages.GrowthPilot.waiting.rejectedPartDone).toBeTruthy();
      // The notice links straight to the idea it tells people to open.
      expect(screen.getByTestId('growth-pilot-rejected-idea-link')).toHaveAttribute('href', `/orgs/o/projects/p/growth-pilot/targets/${ADS_CARD.targetId}`);
      expect(heMessages.GrowthPilot.waiting.rejectedPartOpenIdea).toBeTruthy();
    });

    it('rejecting the publish card says the ads were not sent, not "want something else"', async () => {
      stubFetch({ body: page({ proposals: [], targets: [TARGET] }) });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale: 'en' });
      fireEvent.click(screen.getByTestId('growth-pilot-reject'));
      const notice = await screen.findByTestId('growth-pilot-rejected-notice');
      expect(notice).toHaveTextContent('The ads were not sent to Facebook and Instagram and no money was spent.');
      expect(notice).toHaveTextContent('Changed your mind? Open the ads in the Ad Studio and publish them from there.');
      expect(notice).not.toHaveTextContent('Something else to grow');
      expect(heMessages.GrowthPilot.waiting.rejectedPublishDone).toBeTruthy();
      expect(screen.getByTestId('growth-pilot-rejected-studio-link')).toHaveTextContent('Open the Ad Studio');
      expect(screen.getByTestId('growth-pilot-rejected-studio-link')).toHaveAttribute('href', expect.stringContaining('/orgs/o/projects/p/ad-studio'));
      expect(heMessages.GrowthPilot.waiting.rejectedPublishOpenStudio).toBeTruthy();
    });

    it('turning on asks once more, naming the daily spend, and sends nothing until the person says yes', async () => {
      const ACTIVATE = { ...PUBLISH, id: 'act1', kind: 'activate' as const };
      const fetchMock = stubFetch({ body: page({ proposals: [], targets: [{ ...TARGET, publishStatus: 'running' }] }) });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [ACTIVATE], targets: [{ ...TARGET, publishStatus: 'published' }] })} />, { locale: 'en' });
      fireEvent.click(screen.getByTestId('growth-pilot-approve'));
      expect(screen.getByTestId('growth-pilot-approve')).toHaveTextContent('Yes, turn on - spend up to 20 a day');
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/proposals/'))).toBe(false);
      fireEvent.click(screen.getByTestId('growth-pilot-activate-cancel'));
      expect(screen.getByTestId('growth-pilot-approve')).toHaveTextContent('Turn on the ads');
      fireEvent.click(screen.getByTestId('growth-pilot-approve'));
      fireEvent.click(screen.getByTestId('growth-pilot-approve'));
      await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === BASE + '/proposals/act1')).toBe(true));
      const call = fetchMock.mock.calls.findIndex(([url]) => url === BASE + '/proposals/act1');
      expect(sent(fetchMock, call).body).toEqual({ action: 'approve' });
    });

    it('explains "paused" in plain words in both languages, never the platform term alone', () => {
      for (const [locale, word] of [['en', 'switched-off'], ['he', 'כבוי']] as const) {
        const view = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [PUBLISH], targets: [TARGET] })} />, { locale });
        expect(screen.getByTestId('growth-pilot-publish')).toHaveTextContent(word);
        expect(screen.getByTestId('growth-pilot-publish')).not.toHaveTextContent(/paused|ad set|מושה/);
        view.unmount();
      }
    });

    it('shows how to connect Meta when that is what publishing waits for', () => {
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" metaConnectHref="/api/integrations/meta/start?orgId=o" initial={page({ proposals: [], targets: [{ ...TARGET, publishStatus: 'needs_meta' }] })} />, { locale: 'en' });
      const line = screen.getByTestId('growth-pilot-target-publish');
      expect(line).toHaveTextContent('Ready to publish once your Facebook and Instagram ad account is connected.');
      expect(within(line).getByTestId('growth-pilot-connect-meta')).toHaveAttribute('href', '/api/integrations/meta/start?orgId=o');
    });

    it('tells the person how to publish later after they chose not to publish', () => {
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [{ ...TARGET, publishStatus: 'rejected' }] })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-target-publish')).toHaveTextContent(/no money was spent\. Changed your mind\? Open the ads in the Ad Studio and publish them from there\./);
    });

    it('hides publish and activate approval controls when canExecute is false while keeping reject and non-platform approvals available (KAN-152)', () => {
      const ACTIVATE = { ...PUBLISH, id: 'act1', kind: 'activate' as const };
      const publishView = renderWithIntl(
        <GrowthPilotApp orgId="o" projectId="p" canExecute={false} initial={page({ proposals: [PUBLISH, PROPOSAL], targets: [TARGET] })} />,
        { locale: 'en' },
      );
      const [publishCard, targetCard] = screen.getAllByTestId('growth-pilot-proposal');
      expect(within(publishCard).queryByTestId('growth-pilot-budget')).toBeNull();
      expect(within(publishCard).queryByTestId('growth-pilot-approve')).toBeNull();
      expect(within(publishCard).getByTestId('growth-pilot-reject')).toBeInTheDocument();
      expect(within(publishCard).getByTestId('growth-pilot-needs-owner')).toHaveTextContent('Only an owner or admin can publish or turn on ads.');
      expect(within(targetCard).queryByTestId('growth-pilot-needs-owner')).toBeNull();
      expect(within(targetCard).getByTestId('growth-pilot-approve')).toBeInTheDocument();
      publishView.unmount();

      renderWithIntl(
        <GrowthPilotApp orgId="o" projectId="p" canExecute={false} initial={page({ proposals: [ACTIVATE], targets: [{ ...TARGET, publishStatus: 'published' }] })} />,
        { locale: 'en' },
      );
      const activateCard = screen.getByTestId('growth-pilot-proposal');
      expect(within(activateCard).queryByTestId('growth-pilot-approve')).toBeNull();
      expect(within(activateCard).getByTestId('growth-pilot-reject')).toBeInTheDocument();
    });
  });

  it('shows each published target its own clicks and spend from Meta', async () => {
    const TARGET = { id: 't1', kind: 'service' as const, name: 'Free plan', description: '', audience: '', status: 'active' as const, origin: 'site' as const, briefId: 'b1', adsStatus: 'approved' as const, adsFailure: null, landingPageId: null, landingStatus: 'published' as const, landingFailure: null, audienceStatus: 'approved' as const, audienceFailure: null, publishStatus: 'running' as const, publishFailure: null, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
    const totals = { spend: 84.5, impressions: 1000, clicks: 310, linkClicks: 200, conversions: 3, ctr: 0.31, cpc: 0.27, costPerConversion: 28.17 };
    stubFetch({ body: { status: 'ok', since: 'a', until: 'b', summary: { totals, daily: [], byTarget: { t1: totals } } } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [TARGET] })} />, { locale: 'en' });
    expect(await screen.findByTestId('growth-pilot-target-results')).toHaveTextContent('310 clicks, 84.5 spent');
    expect(screen.getByTestId('growth-pilot-target-publish')).toHaveTextContent('Ads are running');
  });

  it('says "1 click", not "1 clicks", when a target has a single click', async () => {
    const TARGET = { id: 't1', kind: 'service' as const, name: 'Free plan', description: '', audience: '', status: 'active' as const, origin: 'site' as const, briefId: 'b1', adsStatus: 'approved' as const, adsFailure: null, landingPageId: null, landingStatus: 'published' as const, landingFailure: null, audienceStatus: 'approved' as const, audienceFailure: null, publishStatus: 'running' as const, publishFailure: null, videoStatus: 'none' as const, videoFailure: null, liveAds: 0, changeRequests: [], dailyBudget: null, budgetCurrency: null, adsManagerUrl: null, createdOn: '', updatedOn: '' };
    const totals = { spend: 2, impressions: 50, clicks: 1, linkClicks: 1, conversions: 0, ctr: 0.02, cpc: 2, costPerConversion: null };
    stubFetch({ body: { status: 'ok', since: 'a', until: 'b', summary: { totals, daily: [], byTarget: { t1: totals } } } });
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ proposals: [], targets: [TARGET] })} />, { locale: 'en' });
    expect(await screen.findByTestId('growth-pilot-target-results')).toHaveTextContent('1 click, 2 spent');
  });

  describe('overview and details', () => {
    const LIVE = liveTarget({ id: 't1', name: 'Free plan' });
    const READY = targetView({ id: 't2', name: 'Law firms', adsStatus: 'ready', landingStatus: 'ready', audienceStatus: 'ready' });
    const ADS = { ...PROPOSAL, id: 'ads2', kind: 'ads' as const, targetId: 't2', briefId: 'b2', draft: { kind: 'service' as const, name: 'Law firms', description: '', audience: '', reason: '' } };

    it('shows overall progress, the counts, and the single most important decision with the way to it', () => {
      stubFetch({ body: { status: 'none' } });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ targets: [LIVE, READY], proposals: [ADS] })} />, { locale: 'en' });
      const overview = screen.getByTestId('growth-pilot-overview');
      expect(within(overview).getByTestId('growth-pilot-overview-waiting')).toHaveTextContent('1decision waits for you');
      expect(within(overview).getByTestId('growth-pilot-next')).toHaveAttribute('data-next', 'ads');
      expect(within(overview).getByTestId('growth-pilot-next')).toHaveTextContent('Look at the ads made for');
      expect(within(overview).getByTestId('growth-pilot-next-go')).toHaveAttribute('href', '#proposal-ads2');
      expect(document.getElementById('proposal-ads2')).not.toBeNull();
      // The live target: 6 of 7 steps (no results yet); the other: only the idea, 1 of 7.
      expect(within(overview).getByTestId('growth-pilot-overview-percent')).toHaveTextContent('50%');
    });

    it('says nothing waits when the person is all caught up', () => {
      stubFetch({ body: { status: 'none' } });
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ targets: [{ ...READY, adsStatus: 'approved', audienceStatus: 'approved', landingStatus: 'published', publishStatus: 'rejected' }], proposals: [] })} />, { locale: 'en' });
      expect(screen.getByTestId('growth-pilot-next')).toHaveAttribute('data-next', 'none');
    });

    it('links each promoted item, and the feed lines about it, to its details page, with its progress', () => {
      stubFetch({ body: { status: 'none' } });
      const activity = [
        { id: 'a1', kind: 'ads_ready' as const, byPilot: true, subject: 'Law firms', count: 3, targetId: 't2', detail: null, on: '2026-10-13T10:00:00Z' },
        { id: 'a2', kind: 'proposal_approved' as const, byPilot: false, subject: 'Free plan', count: null, targetId: null, detail: null, on: '2026-10-13T09:00:00Z' },
        { id: 'a3', kind: 'pilot_paused' as const, byPilot: false, subject: null, count: null, targetId: null, detail: null, on: '2026-10-13T08:00:00Z' },
      ];
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ targets: [LIVE, READY], proposals: [ADS], activity })} />, { locale: 'en' });
      const cards = screen.getAllByTestId('growth-pilot-target');
      expect(within(cards[0]).getByTestId('growth-pilot-target-details')).toHaveAttribute('href', '/orgs/o/projects/p/growth-pilot/targets/t1');
      expect(within(cards[1]).getByTestId('growth-pilot-target-title-link')).toHaveAttribute('href', '/orgs/o/projects/p/growth-pilot/targets/t2');
      expect(within(cards[1]).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '14');
      const links = within(screen.getByTestId('growth-pilot-activity')).getAllByTestId('growth-pilot-activity-link');
      expect(links.map((link) => link.getAttribute('href'))).toEqual(['/orgs/o/projects/p/growth-pilot/targets/t2', '/orgs/o/projects/p/growth-pilot/targets/t1']);
    });

    it('previews new words proposed for a live page, not the live words', () => {
      stubFetch({ body: { status: 'none' } });
      const CONTENT = { eyebrow: 'e', headline: 'Live words', subheadline: 's', benefits: [], steps: [], faq: [], ctaText: 'Go', closingHeadline: 'c' };
      const LP = { id: 'lp1', targetId: 't1', slug: 'abcDEF123456', status: 'published' as const, content: CONTENT, dir: 'ltr' as const, ctaUrl: 'https://a.co/', publishedOn: null };
      const change = { ...PROPOSAL, id: 'lpc', kind: 'landing_page' as const, landingPageId: 'lp1', landingContent: { ...CONTENT, headline: 'Proposed words' } };
      renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ targets: [LIVE], proposals: [change], landingPages: [LP] })} />, { locale: 'en' });
      const card = screen.getByTestId('growth-pilot-proposal');
      expect(card).toHaveTextContent('Proposed words');
      expect(card).not.toHaveTextContent('Live words');
      expect(card).toHaveTextContent('New words for your live web page');
    });
  });
});

describe('GrowthPilotApp target card links to Meta', () => {
  it('opens the campaign in Meta Ads Manager from the card once the ads are on Meta, and not before', () => {
    stubFetch({ body: { status: 'none' } });
    const url = 'https://adsmanager.facebook.com/adsmanager/manage/ads?act=99&selected_campaign_ids=2385';
    const { unmount } = renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ targets: [liveTarget({ adsManagerUrl: url })], proposals: [] })} />, { locale: 'en' });
    const link = within(screen.getByTestId('growth-pilot-target')).getByTestId('growth-pilot-ads-manager');
    expect(link).toHaveAttribute('href', url);
    expect(link).toHaveAttribute('target', '_blank');
    unmount();
    renderWithIntl(<GrowthPilotApp orgId="o" projectId="p" initial={page({ targets: [liveTarget({ adsManagerUrl: url, publishStatus: 'failed', publishFailure: 'rejected' })], proposals: [] })} />, { locale: 'en' });
    expect(screen.queryByTestId('growth-pilot-ads-manager')).toBeNull();
  });
});
