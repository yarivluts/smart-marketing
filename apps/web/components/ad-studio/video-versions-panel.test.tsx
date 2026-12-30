import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { AdShareAudioSuggestionView } from '@growthos/shared';
import enMessages from '@/messages/en.json';
import heMessages from '@/messages/he.json';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import { ClientRequestsPanel } from './client-requests-panel';
import { VideoStudio } from './video-studio';
import { VideoVersionsPanel, type AdStudioVersionedVideoView } from './video-versions-panel';

const refresh = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), refresh }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

const BASE = '/api/orgs/o/projects/p/ad-studio/briefs/b1';

const VIDEOS: AdStudioVersionedVideoView[] = [
  {
    id: 'v1',
    status: 'ready',
    failureReason: null,
    clipIds: ['c1', 'c2'],
    durationSeconds: 13,
    requestedOn: '2026-11-01T10:00:00.000Z',
    assembledOn: '2026-11-01T10:01:00.000Z',
    version: 1,
    label: 'Original assembly',
    chosen: true,
    source: 'assembled',
    parentVideoId: null,
    audioSuggestionId: null,
  },
  {
    id: 'v2',
    status: 'ready',
    failureReason: null,
    clipIds: ['c1', 'c2'],
    durationSeconds: 13.4,
    requestedOn: '2026-11-02T10:00:00.000Z',
    assembledOn: '2026-11-02T10:02:00.000Z',
    version: 2,
    label: 'Warm client cut',
    chosen: false,
    source: 'audio_suggestion',
    parentVideoId: 'v1',
    audioSuggestionId: 'sug-done',
  },
];

const SUGGESTIONS: AdShareAudioSuggestionView[] = [
  {
    id: 'sug-1',
    shareLinkId: 'lnk-1',
    briefId: 'b1',
    baseVideoId: 'v1',
    resultingVideoId: null,
    authorName: 'Dana',
    note: 'Please emphasize the guarantee at the start',
    mimeType: 'audio/mp4',
    durationSeconds: 12.5,
    byteLength: 420_000,
    edits: {
      trimStartSec: 0.5,
      trimEndSec: 11.5,
      offsetSec: 1.2,
      volume: 1.1,
      mixMode: 'mix',
      originalVolume: 0.25,
      fitToVideo: true,
      playbackRate: 1.15,
    },
    status: 'pending',
    rejectionNote: null,
    createdOn: '2026-11-03T09:00:00.000Z',
    decidedOn: null,
    audioSrc: '/api/orgs/o/projects/p/ad-studio/briefs/b1/audio-suggestions/sug-1/media',
  },
  {
    id: 'sug-rej',
    shareLinkId: 'lnk-1',
    briefId: 'b1',
    baseVideoId: 'v1',
    resultingVideoId: null,
    authorName: 'Noam',
    note: 'Alternative take',
    mimeType: 'audio/webm',
    durationSeconds: 10,
    byteLength: 250_000,
    edits: {
      trimStartSec: 0,
      trimEndSec: null,
      offsetSec: 0,
      volume: 1,
      mixMode: 'replace',
      originalVolume: 0,
      fitToVideo: false,
      playbackRate: 1,
    },
    status: 'rejected',
    rejectionNote: 'Background hum on mic',
    createdOn: '2026-11-02T08:00:00.000Z',
    decidedOn: '2026-11-02T09:00:00.000Z',
    audioSrc: '/api/orgs/o/projects/p/ad-studio/briefs/b1/audio-suggestions/sug-rej/media',
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  refresh.mockReset();
});

describe('VideoVersionsPanel', () => {
  it('lists video versions highest first, previews a version, renames inline, and activates another version', async () => {
    const onPreviewVideo = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `${BASE}/videos/v2` && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { label?: string | null; chosen?: boolean };
        if (body.label !== undefined) {
          return json({ video: { ...VIDEOS[1], label: body.label } });
        }
        if (body.chosen) {
          return json({ video: { ...VIDEOS[1], chosen: true } });
        }
      }
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithIntl(
      <VideoVersionsPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        videos={VIDEOS}
        initialSuggestions={[]}
        previewVideoId="v2"
        onPreviewVideo={onPreviewVideo}
      />,
    );

    const rows = within(screen.getByTestId('video-versions-list')).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('v2');
    expect(rows[0]).toHaveTextContent('Warm client cut');
    expect(rows[0]).toHaveTextContent(enMessages.AdStudio.videoVersions.sourceAudioSuggestion);
    expect(rows[1]).toHaveTextContent('v1');
    expect(rows[1]).toHaveTextContent(enMessages.AdStudio.videoVersions.activeBadge);
    expect(rows[1]).toHaveTextContent(enMessages.AdStudio.videoVersions.sourceAssembled);

    expect(screen.getByTestId('video-versions-preview-banner')).toHaveTextContent('v2');

    // Preview v1
    fireEvent.click(screen.getByTestId('video-version-preview-v1'));
    expect(onPreviewVideo).toHaveBeenCalledWith('v1');

    // Rename v2
    fireEvent.click(screen.getByTestId('video-version-rename-v2'));
    const renameForm = screen.getByTestId('video-version-rename-form-v2');
    fireEvent.change(within(renameForm).getByRole('textbox'), {
      target: { value: 'Director cut' },
    });
    fireEvent.click(within(renameForm).getByRole('button', { name: enMessages.AdStudio.videoVersions.saveLabelBtn }));

    await waitFor(() => expect(rows[0]).toHaveTextContent('Director cut'));
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/videos/v2`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ label: 'Director cut' }),
      }),
    );

    // Set v2 as active
    fireEvent.click(screen.getByTestId('video-version-activate-v2'));
    await waitFor(() => expect(screen.getByTestId('video-version-active-badge-v2')).toBeInTheDocument());
    expect(screen.queryByTestId('video-version-active-badge-v1')).toBeNull();
    expect(onPreviewVideo).toHaveBeenCalledWith(null);
    expect(refresh).toHaveBeenCalled();
  });

  it('says nothing was changed when setting the active version fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    renderWithIntl(
      <VideoVersionsPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        videos={VIDEOS}
        initialSuggestions={[]}
        previewVideoId={null}
        onPreviewVideo={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId('video-version-activate-v2'));
    await waitFor(() =>
      expect(screen.getByText(enMessages.AdStudio.videoVersions.actionError)).toBeInTheDocument(),
    );
    expect(enMessages.AdStudio.videoVersions.actionError).toMatch(/nothing was changed/);
    expect(enMessages.AdStudio.videoVersions.actionError).toMatch(/internet connection/);
    expect(heMessages.AdStudio.videoVersions.actionError).toMatch(/לא השתנה דבר/);
    expect(screen.queryByTestId('video-version-active-badge-v2')).toBeNull();
  });

  it('does not blame the internet when the server refuses to set the active version', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    renderWithIntl(
      <VideoVersionsPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        videos={VIDEOS}
        initialSuggestions={[]}
        previewVideoId={null}
        onPreviewVideo={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId('video-version-activate-v2'));
    await waitFor(() =>
      expect(screen.getByText(enMessages.AdStudio.videoVersions.actionServerError)).toBeInTheDocument(),
    );
    expect(enMessages.AdStudio.videoVersions.actionServerError).toMatch(/nothing was changed/);
    expect(enMessages.AdStudio.videoVersions.actionServerError).not.toMatch(/internet/);
    expect(heMessages.AdStudio.videoVersions.actionServerError).toMatch(/לא השתנה דבר/);
    expect(heMessages.AdStudio.videoVersions.actionServerError).not.toMatch(/אינטרנט/);
    expect(screen.queryByTestId('video-version-active-badge-v2')).toBeNull();
  });

  it('reviews pending audio suggestions with approve_active, create_version, reject, and reopen from archive', async () => {
    const onPreviewVideo = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `${BASE}/audio-suggestions/sug-1/decide` && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as {
          action: string;
          label?: string;
          rejectionNote?: string;
        };
        if (body.action === 'create_version') {
          return json({
            suggestion: { ...SUGGESTIONS[0], status: 'version_created', resultingVideoId: 'v3' },
            video: {
              id: 'v3',
              status: 'ready',
              failureReason: null,
              clipIds: ['c1', 'c2'],
              durationSeconds: 13,
              requestedOn: '2026-11-03T10:00:00.000Z',
              assembledOn: '2026-11-03T10:01:00.000Z',
              version: 3,
              label: body.label ?? 'Dana',
              chosen: false,
              source: 'audio_suggestion',
              parentVideoId: 'v1',
              audioSuggestionId: 'sug-1',
            },
          });
        }
        if (body.action === 'reject') {
          return json({
            suggestion: {
              ...SUGGESTIONS[0],
              status: 'rejected',
              rejectionNote: body.rejectionNote ?? null,
            },
          });
        }
      }
      if (url === `${BASE}/audio-suggestions/sug-rej/decide` && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { action: string; label?: string };
        if (body.action === 'reopen') {
          return json({
            suggestion: { ...SUGGESTIONS[1], status: 'pending', rejectionNote: null },
          });
        }
        if (body.action === 'approve_active') {
          return json({
            suggestion: { ...SUGGESTIONS[1], status: 'approved', resultingVideoId: 'v4' },
            video: {
              id: 'v4',
              status: 'ready',
              failureReason: null,
              clipIds: ['c1', 'c2'],
              durationSeconds: 13,
              requestedOn: '2026-11-04T10:00:00.000Z',
              assembledOn: '2026-11-04T10:01:00.000Z',
              version: 4,
              label: body.label ?? 'Noam',
              chosen: true,
              source: 'audio_suggestion',
              parentVideoId: 'v1',
              audioSuggestionId: 'sug-rej',
            },
          });
        }
      }
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithIntl(
      <VideoVersionsPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        videos={VIDEOS}
        initialSuggestions={SUGGESTIONS}
        previewVideoId={null}
        onPreviewVideo={onPreviewVideo}
      />,
    );

    const card = screen.getByTestId('audio-suggestion-card-sug-1');
    expect(card).toHaveTextContent('Dana');
    expect(card).toHaveTextContent('Please emphasize the guarantee at the start');
    expect(card).toHaveTextContent(enMessages.AdStudio.videoVersions.mixBlendLabel);
    expect(card).toHaveTextContent('0.5');
    expect(card).toHaveTextContent('1.2');
    expect(card).toHaveTextContent('1.15x');
    expect(screen.getByTestId('audio-suggestion-player-sug-1')).toHaveAttribute(
      'src',
      SUGGESTIONS[0].audioSrc,
    );

    // Click base version reference previews v1
    fireEvent.click(screen.getByTestId('audio-suggestion-base-sug-1'));
    expect(onPreviewVideo).toHaveBeenCalledWith('v1');

    // Create new version without switching active video
    fireEvent.change(screen.getByTestId('audio-suggestion-label-sug-1'), {
      target: { value: 'Dana alt cut' },
    });
    fireEvent.click(screen.getByTestId('audio-suggestion-create-version-sug-1'));

    await waitFor(() => expect(screen.getByTestId('video-version-row-v3')).toBeInTheDocument());
    expect(screen.getByTestId('video-version-row-v3')).toHaveTextContent('Dana alt cut');
    // Existing active version v1 stays active
    expect(screen.getByTestId('video-version-active-badge-v1')).toBeInTheDocument();
    expect(screen.queryByTestId('video-version-active-badge-v3')).toBeNull();
    fireEvent.click(screen.getByTestId('video-versions-open-created'));
    expect(onPreviewVideo).toHaveBeenCalledWith('v3');

    // Switch to Rejected archive, inspect note, reopen sug-rej, then approve & set active
    fireEvent.click(screen.getByTestId('audio-suggestions-tab-rejected'));
    const rejCard = screen.getByTestId('audio-suggestion-card-sug-rej');
    expect(rejCard).toHaveTextContent('Noam');
    expect(rejCard).toHaveTextContent('Background hum on mic');

    fireEvent.click(screen.getByTestId('audio-suggestion-reopen-sug-rej'));
    await waitFor(() =>
      expect(screen.getByTestId('audio-suggestion-card-sug-rej')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('audio-suggestions-tab-pending')).toHaveTextContent('1');

    fireEvent.click(screen.getByTestId('audio-suggestion-approve-sug-rej'));
    await waitFor(() => expect(screen.getByTestId('video-version-row-v4')).toBeInTheDocument());
    expect(screen.getByTestId('video-version-active-badge-v4')).toBeInTheDocument();
  });

  it('rejects a pending suggestion with a note while keeping it in rejected archive', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { action: string; rejectionNote?: string };
      return json({
        suggestion: {
          ...SUGGESTIONS[0],
          status: 'rejected',
          rejectionNote: body.rejectionNote ?? null,
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithIntl(
      <VideoVersionsPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        videos={VIDEOS}
        initialSuggestions={[SUGGESTIONS[0]]}
        previewVideoId={null}
        onPreviewVideo={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByTestId('audio-suggestion-rejection-note-sug-1'), {
      target: { value: 'Too much echo' },
    });
    fireEvent.click(screen.getByTestId('audio-suggestion-reject-sug-1'));

    await waitFor(() => expect(screen.getByTestId('audio-suggestions-empty')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/audio-suggestions/sug-1/decide`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ action: 'reject', rejectionNote: 'Too much echo' }),
      }),
    );

    fireEvent.click(screen.getByTestId('audio-suggestions-tab-rejected'));
    expect(screen.getByTestId('audio-suggestion-card-sug-1')).toHaveTextContent('Too much echo');
    expect(screen.getByTestId('audio-suggestion-reopen-sug-1')).toBeInTheDocument();
  });

  it('renders cleanly in Hebrew and produces deterministic SSR markup', () => {
    renderWithIntl(
      <VideoVersionsPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        videos={VIDEOS}
        initialSuggestions={SUGGESTIONS}
        previewVideoId={null}
        onPreviewVideo={vi.fn()}
      />,
      { locale: 'he' },
    );

    expect(screen.getByRole('heading', { name: heMessages.AdStudio.videoVersions.heading })).toBeInTheDocument();
    expect(screen.getByTestId('audio-suggestions-tab-pending')).toHaveTextContent(
      heMessages.AdStudio.videoVersions.pendingTab,
    );

    const node = (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <VideoVersionsPanel
          orgId="o"
          projectId="p"
          briefId="b1"
          videos={VIDEOS}
          initialSuggestions={SUGGESTIONS}
          previewVideoId={null}
          onPreviewVideo={vi.fn()}
        />
      </NextIntlClientProvider>
    );
    vi.useFakeTimers({ now: new Date('2026-11-05T10:00:00.000Z') });
    const first = renderToString(node);
    vi.setSystemTime(new Date('2026-11-05T10:00:01.000Z'));
    expect(renderToString(node)).toBe(first);
  });

  it('integrates with VideoStudio to show pending audio banner and switch previewed video version', () => {
    renderWithIntl(
      <VideoStudio
        orgId="o"
        projectId="p"
        briefId="b1"
        scenes={[
          { id: 's1', durationSeconds: 5, visualPrompt: 'Scene 1', voiceover: '', onScreenText: '' },
        ]}
        format="vertical"
        language="en"
        initialClips={[]}
        initialVideos={VIDEOS}
        initialAudioSuggestions={SUGGESTIONS}
        videoAvailable
        videoSecondsLeft={120}
      />,
    );

    expect(screen.getByTestId('video-studio-pending-audio-banner')).toHaveTextContent(
      enMessages.AdStudio.videoVersions.pendingBannerTitle,
    );
    expect(screen.getByTestId('ad-studio-final-player')).toHaveAttribute('src', `${BASE}/videos/v1/media#t=0.1`);

    fireEvent.click(screen.getByTestId('video-version-preview-v2'));
    expect(screen.getByTestId('ad-studio-final-player')).toHaveAttribute('src', `${BASE}/videos/v2/media#t=0.1`);
    expect(screen.getByTestId('ad-studio-final-previewing-banner')).toHaveTextContent('v2');
  });

  it('shows pending audio suggestion notification banner in ClientRequestsPanel linking to #video-versions', () => {
    renderWithIntl(
      <ClientRequestsPanel
        orgId="o"
        projectId="p"
        projectName="Acme"
        briefs={[{ id: 'b1', name: 'Spring Launch' }]}
        initialFeedback={[]}
        initialProposals={[]}
        audioSuggestions={SUGGESTIONS}
        shareLinks={[]}
        canCreateShareLink
        aiAvailable
      />,
    );

    expect(screen.getByTestId('client-requests-audio-banner')).toHaveTextContent(
      enMessages.AdStudio.videoVersions.pendingBannerTitle,
    );
    expect(screen.getByTestId('client-requests-audio-cta')).toHaveAttribute(
      'href',
      '/en/orgs/o/projects/p/ad-studio?brief=b1&step=review&item=video#video-versions',
    );
  });
});

describe('audio edit badges use plain words', () => {
  it('avoids "offset", "speed-fit" and "trim" in English and keeps the numbers', () => {
    const v = enMessages.AdStudio.videoVersions;
    expect(v.offsetBadge).not.toMatch(/offset/i);
    expect(v.speedFitBadge).not.toMatch(/speed-fit/i);
    expect(v.trimBadge).not.toMatch(/trim/i);
    for (const key of ['offsetBadge', 'speedFitBadge', 'trimBadge'] as const) {
      expect(heMessages.AdStudio.videoVersions[key]).toMatch(/\{/);
    }
    expect(v.offsetBadge).toContain('{seconds}');
    expect(v.speedFitBadge).toContain('{rate}');
    expect(v.trimBadge).toContain('{start}');
    expect(v.trimBadge).toContain('{end}');
  });
});
