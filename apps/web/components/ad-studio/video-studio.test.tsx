import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { NextIntlClientProvider, createTranslator } from 'next-intl';
import enMessages from '@/messages/en.json';
import { sceneFingerprint, type AdStudioScene } from '@growthos/shared';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import type { AdStudioClipView, AdStudioVideoView } from '@/lib/ad-studio/view';
import heMessages from '@/messages/he.json';
import { VideoStudio } from './video-studio';

const refresh = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));

const SCENES: AdStudioScene[] = [
  { id: 'a', durationSeconds: 5, visualPrompt: 'A lawyer at a desk', voiceover: '', onScreenText: '' },
  { id: 'b', durationSeconds: 8, visualPrompt: 'A phone showing a signature', voiceover: '', onScreenText: '' },
];
const CONTEXT = { format: 'vertical' as const, language: 'en', voice: null, settings: null };
const fp = (index: number) => sceneFingerprint(SCENES[index], CONTEXT);
const BASE = '/api/orgs/o/projects/p/ad-studio/briefs/b1';

function clip(id: string, sceneId: string, version: number, status: AdStudioClipView['status'], fingerprint: string, extra: Partial<AdStudioClipView> = {}): AdStudioClipView {
  return {
    id,
    sceneId,
    version,
    kind: 'render',
    status,
    failureReason: null,
    sceneFingerprint: fingerprint,
    durationSeconds: 5,
    parentClipId: null,
    instruction: null,
    requestedOn: '2026-09-27T10:00:00.000Z',
    completedOn: null,
    qa: null,
    ...extra,
  };
}

function renderStudio(props: Partial<React.ComponentProps<typeof VideoStudio>> = {}, locale: 'en' | 'he' = 'en') {
  return renderWithIntl(
    <VideoStudio
      orgId="o"
      projectId="p"
      briefId="b1"
      scenes={SCENES}
      format="vertical"
      language="en"
      initialClips={[]}
      initialVideos={[]}
      videoAvailable
      videoSecondsLeft={300}
      {...props}
    />,
    { locale },
  );
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  refresh.mockReset();
});

describe('VideoStudio', () => {
  it('shows progress on the ruler, the render-all cost against what is left today, and asks to render every scene', () => {
    renderStudio({ initialClips: [clip('c1', 'a', 1, 'ready', fp(0))], videoSecondsLeft: 20 });
    expect(screen.getByTestId('ad-studio-video-progress')).toHaveTextContent('1 of 2 scenes made');
    expect(screen.getByRole('button', { name: 'Make all scenes (8s)' })).toBeEnabled();
    expect(screen.getByTestId('ad-studio-render-all-cost')).toHaveTextContent('Uses 8 seconds of the 20 seconds of video left today.');
    const scene1 = within(screen.getByTestId('ad-studio-video-scene-1'));
    expect(scene1.getByTestId('ad-studio-clip-player')).toHaveAttribute('src', `${BASE}/clips/c1/media#t=0.1`);
    expect(scene1.getByTestId('ad-studio-scene-video-state')).toHaveTextContent('Ready');
    expect(within(screen.getByTestId('ad-studio-video-scene-2')).getByText('Not made yet.')).toBeInTheDocument();
    expect(screen.getByText(/Words on the screen are not put into the video itself/)).toBeInTheDocument();
  });

  it('refuses render-all over the daily limit and says why', () => {
    renderStudio({ videoSecondsLeft: 6 });
    expect(screen.getByRole('button', { name: 'Make all scenes (13s)' })).toBeDisabled();
    expect(screen.getByTestId('ad-studio-render-all-cost')).toHaveTextContent('Needs 13 seconds of video, but only 6 seconds are left today.');
    expect(within(screen.getByTestId('ad-studio-video-scene-2')).getByRole('button', { name: 'Make (8s)' })).toBeDisabled();
  });

  it('marks a clip made from an older version of the scene as out of date', () => {
    renderStudio({ initialClips: [clip('c1', 'a', 1, 'ready', 'an-older-fingerprint')] });
    const scene1 = within(screen.getByTestId('ad-studio-video-scene-1'));
    expect(scene1.getByTestId('ad-studio-scene-video-state')).toHaveTextContent('Out of date');
    expect(scene1.getByTestId('ad-studio-out-of-date-badge')).toHaveTextContent('Out of date');
    expect(scene1.getByRole('button', { name: 'Make again (5s)' })).toBeEnabled();
    // The next step on an out-of-date scene is the filled button; bringing your own media is folded away.
    expect(scene1.getByTestId('ad-studio-scene-render-1')).toHaveClass('bg-primary');
    const ownMedia = scene1.getByTestId('ad-studio-scene-own-media-1');
    expect(ownMedia.tagName).toBe('DETAILS');
    expect(ownMedia).not.toHaveAttribute('open');
    expect(ownMedia).toHaveTextContent('Use your own clip or image instead');
    expect(within(ownMedia).getByTestId('ad-studio-scene-upload-clip-1')).toBeInTheDocument();
  });

  it('badges a clip the AI check flagged as needing a look, not as ready (en + he)', () => {
    const flagged = { status: 'issues' as const, issues: [{ kind: 'visual' as const, severity: 'major' as const, detail: 'The watch changes', atSeconds: 0.6 }], transcript: null, checkedOn: '2026-11-27T22:52:21.000Z' };
    const clips = [clip('c1', 'a', 1, 'ready', fp(0), { qa: flagged }), clip('c2', 'b', 1, 'ready', fp(1))];
    const { unmount } = renderStudio({ initialClips: clips });
    expect(within(screen.getByTestId('ad-studio-video-scene-1')).getByTestId('ad-studio-scene-video-state')).toHaveTextContent('Needs a look');
    expect(within(screen.getByTestId('ad-studio-video-scene-2')).getByTestId('ad-studio-scene-video-state')).toHaveTextContent('Ready');
    unmount();
    renderStudio({ initialClips: clips }, 'he');
    expect(within(screen.getByTestId('ad-studio-video-scene-1')).getAllByText(heMessages.AdStudio.video.legend.needsLook).length).toBeGreaterThan(0);
  });

  it('keeps a scene with a current clip on a quiet re-make button', () => {
    renderStudio({ initialClips: [clip('c1', 'a', 1, 'ready', fp(0))] });
    expect(within(screen.getByTestId('ad-studio-video-scene-1')).getByTestId('ad-studio-scene-render-1')).not.toHaveClass('bg-primary');
    expect(within(screen.getByTestId('ad-studio-video-scene-2')).getByTestId('ad-studio-scene-render-2')).toHaveClass('bg-primary');
  });

  it('starts a render, then polls the status route while it generates until the clip is ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const generating = clip('c1', 'a', 1, 'generating', fp(0));
    const fetchMock = vi.fn(async (url: string) => {
      if (url === `${BASE}/scenes/a/render`) return json({ clips: [generating], videos: [] });
      if (url === `${BASE}/render-status`) return json({ clips: [{ ...generating, status: 'ready' }], videos: [] });
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderStudio();
    const scene1 = within(screen.getByTestId('ad-studio-video-scene-1'));
    fireEvent.click(scene1.getByRole('button', { name: 'Make (5s)' }));
    await waitFor(() => expect(scene1.getByRole('status')).toHaveTextContent('Generating'));
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/scenes/a/render`, { method: 'POST' });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });
    await waitFor(() => expect(scene1.getByTestId('ad-studio-scene-video-state')).toHaveTextContent('Ready'));
    // A status call that hangs is given up on, so it never blocks the next poll.
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/render-status`, { cache: 'no-store', signal: expect.any(AbortSignal) });
    expect(refresh).toHaveBeenCalled();
  });

  it('keeps polling while the final video is being joined, then shows the stuck one as failed with a try-again button', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const qa = { status: 'passed' as const, issues: [], transcript: null, checkedOn: null };
    const ready = [clip('c1', 'a', 1, 'ready', fp(0), { qa }), clip('c2', 'b', 1, 'ready', fp(1), { qa })];
    const assembling: AdStudioVideoView = { id: 'v1', status: 'assembling', failureReason: null, clipIds: ['c1', 'c2'], durationSeconds: 13, requestedOn: '2026-11-10T10:00:00.000Z', assembledOn: null };
    const fetchMock = vi.fn(async (url: string) => {
      if (url === `${BASE}/render-status`) return json({ clips: ready, videos: [{ ...assembling, status: 'failed', failureReason: 'timed_out' }] });
      if (url === `${BASE}/assemble`) return json({ clips: ready, videos: [{ ...assembling, id: 'v2', status: 'ready', assembledOn: '2026-11-10T10:20:00.000Z' }] });
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    // Loaded with a video still marked as being joined (its request died), and nothing else in flight.
    renderStudio({ initialClips: ready, initialVideos: [assembling] });
    expect(screen.getByTestId('ad-studio-final-assembling')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });
    await waitFor(() => expect(screen.getByTestId('ad-studio-final-failure')).toHaveTextContent('it took too long, so it was stopped - try again'));
    fireEvent.click(screen.getByTestId('ad-studio-final-retry'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`${BASE}/assemble`, { method: 'POST' }));
  });

  it('offers a try-again button on a failed scene, and says when a render is slow', async () => {
    const fetchMock = vi.fn(async () => json({ clips: [clip('c9', 'b', 2, 'generating', fp(1))], videos: [] }));
    vi.stubGlobal('fetch', fetchMock);
    renderStudio({ initialClips: [clip('c1', 'b', 1, 'failed', fp(1), { failureReason: 'timed_out' })] });
    const scene2 = within(screen.getByTestId('ad-studio-video-scene-2'));
    expect(scene2.getByTestId('ad-studio-clip-failure')).toHaveTextContent('it took too long');
    fireEvent.click(scene2.getByTestId('ad-studio-clip-retry'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`${BASE}/scenes/b/render`, { method: 'POST' }));
    // The new render was requested long ago (the fixture's date): the page says it is slow and when it stops.
    await waitFor(() => expect(scene2.getByTestId('ad-studio-clip-slow')).toHaveTextContent('within 15 minutes'));
  });

  it('turns a billing refusal into a sentence and shows the failed clip with its reason', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/render-status')
          ? json({ clips: [clip('c1', 'b', 1, 'failed', fp(1), { failureReason: 'provider_billing' })], videos: [] })
          : json({ error: 'provider_failed', code: 'provider_billing' }, 502),
      ),
    );
    renderStudio();
    fireEvent.click(within(screen.getByTestId('ad-studio-video-scene-2')).getByRole('button', { name: 'Make (8s)' }));
    await waitFor(() => expect(screen.getByTestId('ad-studio-video-message')).toHaveTextContent('The AI helper is not available because of a problem on our side'));
    expect(within(screen.getByTestId('ad-studio-video-scene-2')).getByTestId('ad-studio-clip-failure')).toHaveTextContent('Failed: the AI service is not available on our side right now, so please contact GrowthOS support');
  });

  it('edits a finished clip by instruction and lists versions newest first', async () => {
    const fetchMock = vi.fn(async () => json({ clips: [clip('c1', 'a', 1, 'ready', fp(0)), clip('c2', 'a', 2, 'generating', fp(0), { kind: 'edit', instruction: 'make it night' })], videos: [] }));
    vi.stubGlobal('fetch', fetchMock);
    renderStudio({ initialClips: [clip('c1', 'a', 1, 'ready', fp(0))] });
    const scene1 = within(screen.getByTestId('ad-studio-video-scene-1'));
    fireEvent.change(scene1.getByPlaceholderText(/make it night/), { target: { value: 'make it night' } });
    fireEvent.click(scene1.getByRole('button', { name: 'Edit video' }));
    await waitFor(() => expect(scene1.getByTestId('ad-studio-versions')).toHaveTextContent('2 versions'));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/scenes/a/edit`);
    expect(JSON.parse(String(init.body))).toEqual({ instruction: 'make it night' });
    const versions = scene1.getAllByText(/^Version \d$/).map((node) => node.textContent);
    expect(versions).toEqual(['Version 2', 'Version 1']);
    expect(scene1.getByText('Edit: make it night')).toBeInTheDocument();
  });

  it('keeps general video instructions saved and re-editable, guards daily limits, retains text on failure, and saves + runs on confirm', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // Always shown whenever scenes exist, even before any clip is ready.
    const noClips = renderStudio({ initialClips: [] });
    expect(screen.getByTestId('ad-studio-video-instructions')).toBeInTheDocument();
    expect(screen.getByTestId('ad-studio-video-instructions-run')).toBeDisabled();
    noClips.unmount();

    // Pre-saved instructions appear in the input with the saved badge; confirm stays disabled until edited when clips match.
    const savedSettings = { resolution: '720p' as const, style: 'commercial' as const, music: 'auto' as const, instructions: 'Israeli characters' };
    const savedFp = (index: number) => sceneFingerprint(SCENES[index], { ...CONTEXT, settings: savedSettings });
    const readyWithInstructions = [
      clip('c1', 'a', 1, 'ready', savedFp(0), { durationSeconds: 5 }),
      clip('c2', 'b', 1, 'ready', savedFp(1), { durationSeconds: 8 }),
    ];
    const alreadySaved = renderStudio({
      initialClips: readyWithInstructions,
      videoSettings: savedSettings,
      videoSecondsLeft: 10,
    });
    expect(screen.getByTestId('ad-studio-video-instructions-input')).toHaveValue('Israeli characters');
    expect(screen.getByTestId('ad-studio-video-instructions-status')).toHaveTextContent(enMessages.AdStudio.video.instructionsSavedBadge);
    expect(screen.getByTestId('ad-studio-video-instructions-run')).toBeDisabled();

    // Editing instructions recalculates prospective cost (13s > 10s left): confirm & run disables, Save only remains enabled.
    fireEvent.change(screen.getByTestId('ad-studio-video-instructions-input'), { target: { value: 'Israeli characters in Tel Aviv' } });
    expect(screen.getByTestId('ad-studio-video-instructions-status')).toHaveTextContent(enMessages.AdStudio.video.instructionsUnsavedBadge);
    expect(screen.getByTestId('ad-studio-video-instructions-hint')).toHaveTextContent('Needs 13 seconds of video across 2 scenes, but only 10 seconds are left today.');
    expect(screen.getByTestId('ad-studio-video-instructions-run')).toBeDisabled();
    expect(screen.getByTestId('ad-studio-video-instructions-save')).toBeEnabled();
    alreadySaved.unmount();

    // Failure keeps typed instructions intact; Save only persists without running; Confirm & make saves, runs, keeps text, and polls.
    const newSettings = { ...savedSettings, instructions: 'Israeli characters in Tel Aviv' };
    const newGenerating = [
      ...readyWithInstructions,
      clip('r1', 'a', 2, 'generating', sceneFingerprint(SCENES[0], { ...CONTEXT, settings: newSettings }), { durationSeconds: 5 }),
      clip('r2', 'b', 2, 'generating', sceneFingerprint(SCENES[1], { ...CONTEXT, settings: newSettings }), { durationSeconds: 8 }),
    ];
    const newReady = [
      ...readyWithInstructions,
      { ...newGenerating[2], status: 'ready' as const },
      { ...newGenerating[3], status: 'ready' as const },
    ];
    let putCount = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === `${BASE}/video-settings` && init?.method === 'PUT') {
        putCount += 1;
        if (putCount === 1) return json({ error: 'invalid_video_settings', code: 'instructions_too_long' }, 400);
        const body = JSON.parse(String(init.body)) as { settings: { instructions: string } };
        return json({ brief: { videoSettings: { ...savedSettings, instructions: body.settings.instructions } } });
      }
      if (url === `${BASE}/render-all`) return json({ started: 2, clips: newGenerating, videos: [] });
      if (url === `${BASE}/render-status`) return json({ clips: newReady, videos: [] });
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderStudio({ initialClips: readyWithInstructions, videoSettings: savedSettings, videoSecondsLeft: 300 });
    const input = screen.getByTestId('ad-studio-video-instructions-input');
    fireEvent.change(input, { target: { value: 'Israeli characters in Tel Aviv' } });
    fireEvent.click(screen.getByTestId('ad-studio-video-instructions-run'));
    await waitFor(() => expect(screen.getByTestId('ad-studio-video-message')).toHaveTextContent(enMessages.AdStudio.advanced.errors.instructions_too_long));
    expect(input).toHaveValue('Israeli characters in Tel Aviv');

    // Confirm & make saves via PUT /video-settings, calls POST /render-all, keeps the saved text, and polls until ready.
    fireEvent.click(screen.getByTestId('ad-studio-video-instructions-run'));
    await waitFor(() => expect(screen.getByTestId('ad-studio-video-instructions-status')).toHaveTextContent(enMessages.AdStudio.video.instructionsSavedBadge));
    expect(input).toHaveValue('Israeli characters in Tel Aviv');
    const putCall = fetchMock.mock.calls.find(([u, i]) => u === `${BASE}/video-settings` && (i as RequestInit)?.method === 'PUT' && putCount >= 2) as unknown as [string, RequestInit];
    expect(JSON.parse(String(putCall[1].body))).toEqual({ settings: { instructions: 'Israeli characters in Tel Aviv' } });
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/render-all`, { method: 'POST' });
    expect(screen.getByTestId('ad-studio-video-instructions-hint')).toHaveTextContent(enMessages.AdStudio.video.instructionsHintBusy);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });
    await waitFor(() => expect(screen.getByTestId('ad-studio-video-instructions-hint')).toHaveTextContent(enMessages.AdStudio.video.instructionsHintUpToDate));
  });

  it('saves general instructions via Save only and before top-header Make all scenes when dirty', async () => {
    const savedSettings = { resolution: '720p' as const, style: 'commercial' as const, music: 'auto' as const, instructions: 'Warm Tel Aviv light' };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === `${BASE}/video-settings` && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { settings: { instructions: string } };
        return json({ brief: { videoSettings: { ...savedSettings, instructions: body.settings.instructions } } });
      }
      if (url === `${BASE}/render-all` || url === `${BASE}/scenes/a/render`) return json({ started: 2, clips: [], videos: [] });
      return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderStudio({ initialClips: [], videoSecondsLeft: 300 });
    const input = screen.getByTestId('ad-studio-video-instructions-input');
    fireEvent.change(input, { target: { value: 'Warm Tel Aviv light' } });
    fireEvent.click(screen.getByTestId('ad-studio-video-instructions-save'));
    await waitFor(() => expect(screen.getByTestId('ad-studio-video-message')).toHaveTextContent(enMessages.AdStudio.video.instructionsSaved));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue('Warm Tel Aviv light');

    // Editing again and clicking header "Make all scenes (13s)" saves instructions first, then starts render-all.
    fireEvent.change(input, { target: { value: 'Israeli office' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make all scenes (13s)' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`${BASE}/render-all`, { method: 'POST' }));
    expect(fetchMock.mock.calls.map(([u]) => u)).toEqual([`${BASE}/video-settings`, `${BASE}/video-settings`, `${BASE}/render-all`]);
    expect(input).toHaveValue('Israeli office');

    // Editing again and rendering a single scene also saves dirty instructions first.
    fireEvent.change(input, { target: { value: 'Tel Aviv cafe' } });
    const scene1 = within(screen.getByTestId('ad-studio-video-scene-1'));
    fireEvent.click(scene1.getByRole('button', { name: 'Make (5s)' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`${BASE}/scenes/a/render`, { method: 'POST' }));
    expect(fetchMock.mock.calls.map(([u]) => u)).toEqual([
      `${BASE}/video-settings`,
      `${BASE}/video-settings`,
      `${BASE}/render-all`,
      `${BASE}/video-settings`,
      `${BASE}/scenes/a/render`,
    ]);
    expect(input).toHaveValue('Tel Aviv cafe');
  });

  it('shows the general video instructions card in Hebrew', () => {
    renderStudio({ initialClips: [], videoSecondsLeft: 40 }, 'he');
    expect(screen.getByTestId('ad-studio-video-instructions')).toHaveTextContent(heMessages.AdStudio.video.instructionsLabel);
    expect(screen.getByTestId('ad-studio-video-instructions-run')).toBeDisabled();
  });

  it('assembles once every scene has a current clip and shows the finished player with its length', async () => {
    const clips = [clip('c1', 'a', 1, 'ready', fp(0)), clip('c2', 'b', 1, 'ready', fp(1))];
    const video: AdStudioVideoView = { id: 'v1', status: 'ready', failureReason: null, clipIds: ['c1', 'c2'], durationSeconds: 12.97, requestedOn: '2026-09-27T10:00:00.000Z', assembledOn: '2026-09-27T10:01:00.000Z' };
    const fetchMock = vi.fn(async () => json({ video, clips, videos: [video] }));
    vi.stubGlobal('fetch', fetchMock);
    renderStudio({ initialClips: clips });
    expect(screen.getByTestId('ad-studio-final-transition-hint')).toHaveTextContent('Scenes are joined with a quick, smooth fade between clips.');
    expect(screen.getByText('No assembled video yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Assemble video' }));
    await waitFor(() => expect(screen.getByTestId('ad-studio-final-player')).toHaveAttribute('src', `${BASE}/videos/v1/media#t=0.1`));
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/assemble`, { method: 'POST' });
    expect(screen.getByTestId('ad-studio-final-meta')).toHaveTextContent('13s · assembled');
    expect(screen.queryByText(/Assemble again to include them/)).not.toBeInTheDocument();
  });

  it('asks before assembling when a scene in the video failed the AI check', () => {
    const flagged = { status: 'issues' as const, issues: [{ kind: 'audio' as const, severity: 'major' as const, detail: 'A word is cut off', atSeconds: 2 }], transcript: null, checkedOn: '2026-10-12T10:00:00.000Z' };
    const clips = [clip('c1', 'a', 1, 'ready', fp(0)), clip('c2', 'b', 1, 'ready', fp(1), { qa: flagged })];
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderStudio({ initialClips: clips });
    fireEvent.click(screen.getByRole('button', { name: 'Assemble video' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('The AI check spotted something off in scene 2.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Assemble video' })).toBeInTheDocument();
  });

  it('keeps assembly off until every scene is ready, and says an older video is out of date', () => {
    const video: AdStudioVideoView = { id: 'v1', status: 'ready', failureReason: null, clipIds: ['old1', 'old2'], durationSeconds: 13, requestedOn: '2026-09-27T09:00:00.000Z', assembledOn: '2026-09-27T09:01:00.000Z' };
    renderStudio({ initialClips: [clip('c1', 'a', 1, 'ready', fp(0))], initialVideos: [video] });
    expect(screen.getByRole('button', { name: 'Assemble video' })).toBeDisabled();
    expect(screen.getByText(/Every scene needs a ready, current clip/)).toBeInTheDocument();
    expect(screen.getByText(/Assemble again to include them/)).toBeInTheDocument();
  });

  it('asks for a saved script first, disables generation without a video model, and renders in Hebrew', () => {
    const { unmount } = renderStudio({ scenes: [] });
    expect(screen.getByText(/Save a script first/)).toBeInTheDocument();
    unmount();
    const second = renderStudio({ videoAvailable: false });
    expect(screen.getByText(/Making video clips is not switched on yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make all scenes (13s)' })).toBeDisabled();
    second.unmount();
    renderStudio({}, 'he');
    expect(screen.getByTestId('ad-studio-video-progress')).toHaveTextContent(createTranslator({ locale: 'he', messages: heMessages as any, namespace: 'AdStudio' })('video.progress', { rendered: 0, total: 2 }));
  });
});

describe('VideoStudio narration and the phone layout', () => {
  // Hebrew as escapes (no Hebrew in code files): a word, and the same word with nikud.
  const plain = '\u05e9\u05dc\u05d5\u05dd';
  const vocalized = '\u05e9\u05c1\u05b8\u05dc\u05d5\u05b9\u05dd';

  it('shows what the narrator reads, with nikud once it is there, and says nikud is added on render until then', () => {
    const scenes: AdStudioScene[] = [
      { ...SCENES[0], voiceover: plain, pronunciation: vocalized },
      { ...SCENES[1], voiceover: plain },
    ];
    renderStudio({ scenes, language: 'he' }, 'he');
    const [first, second] = screen.getAllByTestId('ad-studio-scene-narration');
    expect(first).toHaveTextContent(heMessages.AdStudio.narration.readWithNikud);
    expect(within(first).getByText(vocalized)).toHaveAttribute('lang', 'he');
    expect(second).toHaveTextContent(heMessages.AdStudio.narration.label);
    expect(second).toHaveTextContent(heMessages.AdStudio.narration.willVocalize);
  });

  it('is an accordion on phones: the first scene open, the others one header line until tapped', () => {
    renderStudio();
    const first = screen.getByTestId('ad-studio-video-scene-1');
    const second = screen.getByTestId('ad-studio-video-scene-2');
    expect(first).toHaveAttribute('data-open', 'true');
    expect(second).toHaveAttribute('data-open', 'false');
    const toggle = screen.getByTestId('ad-studio-video-scene-2-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Collapsed bodies are hidden below the md breakpoint only; desktop always shows them.
    expect(document.getElementById(toggle.getAttribute('aria-controls') as string)).toHaveClass('max-md:hidden');
    fireEvent.click(toggle);
    expect(second).toHaveAttribute('data-open', 'true');
    expect(document.getElementById(toggle.getAttribute('aria-controls') as string)).not.toHaveClass('max-md:hidden');
  });

  it('renders the same markup on the server whenever it renders a scene in progress, then counts in the browser', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ clips: [clip('c1', 'a', 1, 'generating', fp(0))], videos: [] })));
    const studio = (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <VideoStudio orgId="o" projectId="p" briefId="b1" scenes={SCENES} format="vertical" language="en" initialClips={[clip('c1', 'a', 1, 'generating', fp(0))]} initialVideos={[]} videoAvailable videoSecondsLeft={300} />
      </NextIntlClientProvider>
    );
    // Two server renders a second apart give identical markup: no clock in it (hydration error #418).
    vi.useFakeTimers({ now: new Date('2026-09-27T10:01:05.000Z') });
    const first = renderToString(studio);
    vi.setSystemTime(new Date('2026-09-27T10:01:06.000Z'));
    expect(renderToString(studio)).toBe(first);
    expect(first).not.toMatch(/1:0[56]/);
    vi.useRealTimers();
    renderStudio({ initialClips: [clip('c1', 'a', 1, 'generating', fp(0), { requestedOn: new Date(Date.now() - 65_000).toISOString() })] });
    expect(await screen.findByText(/1:0[5-9]/)).toBeInTheDocument();
  });
});
