import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import enMessages from '@/messages/en.json';
import heMessages from '@/messages/he.json';
import { AdPrepublishShareBar } from './ad-prepublish-share-bar';
import { ShareLinksPanel, shareUrl, type ShareLinkRow } from './share-links-panel';

const TOKEN = 'A'.repeat(43);
const API = '/api/orgs/o/projects/p/ad-studio/share-links';
const BRIEFS = [
  { id: 'b1', name: 'Spring sale' },
  { id: 'b2', name: 'New clinic' },
];

const row = (extra: Partial<ShareLinkRow> = {}): ShareLinkRow => ({
  id: 'h1',
  briefIds: null,
  label: 'Dana',
  createdOn: '2026-11-01T10:00:00.000Z',
  expiresOn: '2026-12-01T10:00:00.000Z',
  revokedOn: null,
  status: 'active',
  ...extra,
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ShareLinksPanel', () => {
  it('makes a link for one ad, shows its address once to copy, and adds it to the list', async () => {
    const fetchMock = vi.fn(async () => json({ token: TOKEN, link: row({ id: 'h2', briefIds: ['b2'], label: 'Client' }) }, 201));
    vi.stubGlobal('fetch', fetchMock);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[]} />);

    expect(screen.getByText('No links yet.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('What to share'), { target: { value: 'b2' } });
    fireEvent.change(screen.getByLabelText('For whom (optional)'), { target: { value: 'Client' } });
    fireEvent.change(screen.getByLabelText('Link works for'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));

    const created = await screen.findByTestId('ad-share-created');
    expect(fetchMock).toHaveBeenCalledWith(API, expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(String(((fetchMock.mock.calls[0] as unknown[])[1] as RequestInit).body))).toEqual({ briefIds: ['b2'], label: 'Client', expiresInDays: 7 });
    const address = within(created).getByLabelText('Share link') as HTMLInputElement;
    expect(address.value).toBe(shareUrl(window.location.origin, 'en', TOKEN));
    fireEvent.click(within(created).getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(address.value));
    expect(await within(created).findByRole('button', { name: 'Copied' })).toBeInTheDocument();

    const rows = screen.getAllByTestId('ad-share-link-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Client');
    expect(rows[0]).toHaveTextContent('New clinic');
    expect(rows[0]).toHaveTextContent('Active');
  });

  it('shares all ads by default, or the one ad of the shortcut', async () => {
    const fetchMock = vi.fn(async () => json({ token: TOKEN, link: row() }, 201));
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    await screen.findByTestId('ad-share-created');
    expect(JSON.parse(String(((fetchMock.mock.calls[0] as unknown[])[1] as RequestInit).body))).toEqual({ briefIds: null, label: '', expiresInDays: 30 });
    unmount();

    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={[BRIEFS[0]]} initialLinks={[]} defaultBriefId="b1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(((fetchMock.mock.calls[1] as unknown[])[1] as RequestInit).body))).toMatchObject({ briefIds: ['b1'] });
  });

  it('turns a link off after a confirmation; expired and turned-off links cannot be turned off again', async () => {
    const fetchMock = vi.fn(async () => json({ link: row({ status: 'revoked', revokedOn: '2026-11-06T10:00:00.000Z' }) }));
    vi.stubGlobal('fetch', fetchMock);
    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[row(), row({ id: 'h9', label: '', status: 'expired' })]} />);

    const [active, expired] = screen.getAllByTestId('ad-share-link-row');
    expect(within(expired).queryByRole('button', { name: 'Turn off' })).toBeNull();
    expect(expired).toHaveTextContent('Link without a name');
    expect(expired).toHaveTextContent('Expired');

    fireEvent.click(within(active).getByRole('button', { name: 'Turn off' }));
    expect(within(active).getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(within(active).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(within(active).getByText('Turned off')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(`${API}/h1`, { method: 'DELETE' });
  });

  it('does not say the link is still active when the audio switch on a link fails to save', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'boom' }, 500)));
    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[row({ allowAudioSuggestions: true })]} />);
    fireEvent.click(screen.getByTestId('share-toggle-audio-h1'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(enMessages.AdShare.manage.audioToggleFailed);
    expect(alert).not.toHaveTextContent('still active');
    expect(screen.getByTestId('share-toggle-audio-h1')).toHaveAttribute('aria-pressed', 'true');
  });

  it('says so when the link could not be made', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'forbidden' }, 403)));
    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No link was made. Try again in a minute.');
    expect(alert).not.toHaveTextContent('internet');
    expect(screen.queryByTestId('ad-share-created')).toBeNull();
  });

  it('only mentions the internet when the link request never reached GrowthOS', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No link was made. Check your internet connection');
  });

  it('does not blame the internet when the server refuses to turn a link off', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'boom' }, 500)));
    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[row()]} />);
    const [active] = screen.getAllByTestId('ad-share-link-row');
    fireEvent.click(within(active).getByRole('button', { name: 'Turn off' }));
    fireEvent.click(within(active).getByRole('button', { name: 'Turn off' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('still active');
    expect(alert).not.toHaveTextContent('internet');
  });

  it('has server and offline wording for both link failures in Hebrew', () => {
    const m = heMessages.AdShare.manage;
    expect(m.createError).not.toContain('אינטרנט');
    expect(m.createOfflineError).toContain('אינטרנט');
    expect(m.revokeError).not.toContain('אינטרנט');
    expect(m.revokeOfflineError).toContain('אינטרנט');
  });

  it('says the link is still active when turning it off fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[row()]} />);
    const [active] = screen.getAllByTestId('ad-share-link-row');
    fireEvent.click(within(active).getByRole('button', { name: 'Turn off' }));
    fireEvent.click(within(active).getByRole('button', { name: 'Turn off' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('still active');
  });

  it('reads in Hebrew and builds a Hebrew address', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ token: TOKEN, link: row() }, 201)));
    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[]} />, { locale: 'he' });
    expect(screen.getByRole('heading', { name: heMessages.AdShare.manage.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: heMessages.AdShare.manage.create }));
    const address = (await screen.findByLabelText(heMessages.AdShare.manage.linkLabel)) as HTMLInputElement;
    expect(address.value).toContain(`/he/share/ads/${TOKEN}`);
    expect(address).toHaveAttribute('dir', 'ltr');
  });

  it('supports pre-publication share mode preset and defaultIncludeDrafts/defaultIncludeResults props', async () => {
    const fetchMock = vi.fn(async () =>
      json({ token: TOKEN, link: row({ id: 'h-pre', includeDrafts: true, includeResults: false }) }, 201),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[]} />);
    fireEvent.click(screen.getByTestId('share-mode-prepublish'));
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    await screen.findByTestId('ad-share-created');
    expect(JSON.parse(String(((fetchMock.mock.calls[0] as unknown[])[1] as RequestInit).body))).toEqual({
      briefIds: null,
      label: '',
      expiresInDays: 30,
      includeResults: false,
      includeDrafts: true,
    });
    expect(screen.getByTestId('ad-share-link-row')).toHaveTextContent('Before launch');
    unmount();

    renderWithIntl(
      <ShareLinksPanel orgId="o" projectId="p" briefs={[BRIEFS[0]]} initialLinks={[]} defaultBriefId="b1" defaultIncludeDrafts defaultIncludeResults={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(((fetchMock.mock.calls[1] as unknown[])[1] as RequestInit).body))).toEqual({
      briefIds: ['b1'],
      label: '',
      expiresInDays: 30,
      includeResults: false,
      includeDrafts: true,
    });
  });

  it('supports allowAudioSuggestions checkbox on create and live PATCH toggle on active rows', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === API && init?.method === 'POST') {
        return json(
          { token: TOKEN, link: row({ id: 'h-no-audio', allowAudioSuggestions: false }) },
          201,
        );
      }
      if (url === `${API}/h-no-audio` && init?.method === 'PATCH') {
        return json({ link: row({ id: 'h-no-audio', allowAudioSuggestions: true }) });
      }
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithIntl(<ShareLinksPanel orgId="o" projectId="p" briefs={BRIEFS} initialLinks={[]} />);

    const checkbox = screen.getByTestId('share-allow-audio-checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    await screen.findByTestId('ad-share-created');
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toMatchObject({
      allowAudioSuggestions: false,
    });

    const statusBadge = screen.getByTestId('share-audio-status-h-no-audio');
    expect(statusBadge).toHaveTextContent(enMessages.AdStudio.share.audioSuggestionsDisabled);

    const toggleBtn = screen.getByTestId('share-toggle-audio-h-no-audio');
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggleBtn);

    await waitFor(() =>
      expect(screen.getByTestId('share-audio-status-h-no-audio')).toHaveTextContent(
        enMessages.AdStudio.share.audioSuggestionsEnabled,
      ),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `${API}/h-no-audio`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ allowAudioSuggestions: true }),
      }),
    );
  });

  it('exposes quick allowAudioSuggestions toggle in AdPrepublishShareBar', async () => {
    const fetchMock = vi.fn(async () =>
      json({ link: row({ id: 'h1', briefIds: ['b1'], allowAudioSuggestions: false }) }),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderWithIntl(
      <AdPrepublishShareBar
        orgId="o"
        projectId="p"
        briefId="b1"
        briefName="Spring sale"
        initialLinks={[row({ id: 'h1', briefIds: ['b1'], allowAudioSuggestions: true })]}
      />,
    );

    const toggle = screen.getByTestId('ad-prepublish-audio-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveTextContent(enMessages.AdStudio.share.audioSuggestionsEnabled);

    fireEvent.click(toggle);
    await waitFor(() =>
      expect(screen.getByTestId('ad-prepublish-audio-toggle')).toHaveTextContent(
        enMessages.AdStudio.share.audioSuggestionsDisabled,
      ),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `${API}/h1`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ allowAudioSuggestions: false }),
      }),
    );
  });

  it('says nothing changed when the quick audio toggle fails or the connection drops', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 500 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    renderWithIntl(
      <AdPrepublishShareBar
        orgId="o"
        projectId="p"
        briefId="b1"
        briefName="Spring sale"
        initialLinks={[row({ id: 'h1', briefIds: ['b1'], allowAudioSuggestions: true })]}
      />,
    );

    fireEvent.click(screen.getByTestId('ad-prepublish-audio-toggle'));
    expect(await screen.findByTestId('ad-prepublish-audio-error')).toHaveTextContent(
      enMessages.AdShare.manage.audioToggleFailed,
    );
    expect(screen.getByTestId('ad-prepublish-audio-toggle')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('ad-prepublish-audio-toggle'));
    await waitFor(() =>
      expect(screen.getByTestId('ad-prepublish-audio-error')).toHaveTextContent(
        enMessages.AdShare.manage.audioToggleOffline,
      ),
    );
  });
});
