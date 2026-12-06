import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { AD_SHARE_AUDIO_MAX_BYTES, defaultAdShareAudioEdits, type AdShareAudioSuggestionView } from '@growthos/shared';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import heMessages from '@/messages/he.json';
import {
  RECORDING_MIME_PRIORITY,
  SharedAudioEditor,
  computeEffectivePlaybackRate,
  generateFallbackWaveformPeaks,
  inferAudioMimeType,
  pickSupportedRecordingMimeType,
  type SharedVideoAdWithAudio,
} from './shared-audio-editor';

const BASE_VIDEO: SharedVideoAdWithAudio = {
  src: '/api/share/ads/TOK-1/briefs/b1/videos/v2',
  videoId: 'v2',
  version: 2,
  vertical: true,
  copy: { headline: 'Bright Smile', primaryText: 'Book your scan', description: '' },
  durationSeconds: 12,
  scriptLines: [
    { sceneId: 's1', index: 1, durationSeconds: 6, text: 'Hook: ready for a brighter smile?' },
    { sceneId: 's2', index: 2, durationSeconds: 6, text: 'CTA: book your free 3D scan today.' },
  ],
};

function makeSuggestion(overrides: Partial<AdShareAudioSuggestionView> = {}): AdShareAudioSuggestionView {
  return {
    id: 'sug-1',
    shareLinkId: 'lnk-1',
    briefId: 'b1',
    baseVideoId: 'v2',
    resultingVideoId: null,
    authorName: 'Dana',
    note: 'Warmer delivery',
    mimeType: 'audio/mp4',
    durationSeconds: 8.5,
    byteLength: 4096,
    edits: defaultAdShareAudioEdits(),
    status: 'pending',
    rejectionNote: null,
    createdOn: '2026-12-06T10:00:00.000Z',
    decidedOn: null,
    audioSrc: '/api/share/ads/TOK-1/audio-suggestions/sug-1/media',
    ...overrides,
  };
}

class FakeMediaRecorder {
  static supported: string[] = ['audio/mp4', 'audio/webm'];
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = vi.fn((mime: string) => FakeMediaRecorder.supported.includes(mime));

  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  mimeType: string;
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(
    public stream: MediaStream,
    options?: MediaRecorderOptions,
  ) {
    this.mimeType = options?.mimeType ?? 'audio/webm';
    FakeMediaRecorder.instances.push(this);
  }

  start = vi.fn(() => {
    this.state = 'recording';
  });

  pause = vi.fn(() => {
    this.state = 'paused';
  });

  resume = vi.fn(() => {
    this.state = 'recording';
  });

  stop = vi.fn(() => {
    this.state = 'inactive';
    const chunk = new Blob(['audio-data'], { type: this.mimeType });
    this.ondataavailable?.({ data: chunk } as unknown as BlobEvent);
    this.onstop?.();
  });
}

function stubMediaMocks() {
  const trackStop = vi.fn();
  const fakeStream = {
    getTracks: () => [{ stop: trackStop }],
  } as unknown as MediaStream;

  const getUserMedia = vi.fn(async () => fakeStream);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });

  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => 'blob:mock-take'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});

  return { getUserMedia, trackStop };
}

describe('shared-audio-editor pure helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('checks MediaRecorder MIME priority order and returns the first supported type', () => {
    FakeMediaRecorder.supported = ['audio/webm', 'audio/webm;codecs=opus'];
    FakeMediaRecorder.isTypeSupported.mockClear();
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);

    expect(RECORDING_MIME_PRIORITY).toEqual([
      'audio/mp4',
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
    ]);
    expect(pickSupportedRecordingMimeType()).toBe('audio/webm;codecs=opus');
    expect(FakeMediaRecorder.isTypeSupported).toHaveBeenNthCalledWith(1, 'audio/mp4');
    expect(FakeMediaRecorder.isTypeSupported).toHaveBeenNthCalledWith(2, 'audio/webm;codecs=opus');

    FakeMediaRecorder.supported = [];
    expect(pickSupportedRecordingMimeType()).toBeUndefined();
  });

  it('infers allowed MIME types from file.type or file extension fallback', () => {
    expect(inferAudioMimeType({ type: 'audio/webm;codecs=opus', name: 'rec.webm' })).toBe('audio/webm');
    expect(inferAudioMimeType({ type: '', name: 'voiceover.m4a' })).toBe('audio/mp4');
    expect(inferAudioMimeType({ type: 'application/octet-stream', name: 'take.mp3' })).toBe('audio/mpeg');
    expect(inferAudioMimeType({ type: 'application/pdf', name: 'brief.pdf' })).toBeNull();
  });

  it('computes fitToVideo playbackRate clamped at 1.25x and generates deterministic waveform peaks', () => {
    expect(
      computeEffectivePlaybackRate(
        { fitToVideo: false, trimStartSec: 0, trimEndSec: 15, offsetSec: 0 },
        15,
        10,
      ),
    ).toBe(1);

    expect(
      computeEffectivePlaybackRate(
        { fitToVideo: true, trimStartSec: 0, trimEndSec: 12, offsetSec: 0 },
        12,
        10,
      ),
    ).toBe(1.2);

    expect(
      computeEffectivePlaybackRate(
        { fitToVideo: true, trimStartSec: 0, trimEndSec: 20, offsetSec: 2 },
        20,
        10,
      ),
    ).toBe(1.25);

    const a = generateFallbackWaveformPeaks(4096, 8, 16);
    const b = generateFallbackWaveformPeaks(4096, 8, 16);
    expect(a).toHaveLength(16);
    expect(a).toEqual(b);
  });
});

describe('SharedAudioEditor component', () => {
  beforeEach(() => {
    FakeMediaRecorder.instances = [];
    FakeMediaRecorder.supported = ['audio/mp4', 'audio/webm'];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders playsInline video, teleprompter lines, and Hebrew translations cleanly', () => {
    stubMediaMocks();
    renderWithIntl(
      <SharedAudioEditor
        token="TOK-1"
        briefId="b1"
        briefName="Spring promo"
        video={BASE_VIDEO}
        onClose={vi.fn()}
      />,
    );

    const videoEl = screen.getByTestId('audio-editor-video') as HTMLVideoElement;
    expect(videoEl).toHaveAttribute('playsinline');
    expect(screen.getByTestId('audio-teleprompter-list')).toHaveTextContent('Hook: ready for a brighter smile?');

    fireEvent.click(screen.getByTestId('audio-teleprompter-toggle'));
    expect(screen.queryByTestId('audio-teleprompter-list')).toBeNull();

    renderWithIntl(
      <SharedAudioEditor
        token="TOK-1"
        briefId="b1"
        briefName="Spring promo"
        video={BASE_VIDEO}
        onClose={vi.fn()}
      />,
      { locale: 'he' },
    );
    expect(screen.getByRole('heading', { name: heMessages.AdStudio.sharedAudioEditor.title })).toBeInTheDocument();
  });

  it('handles mic permission denied and unsupported browser gracefully with one-tap switch to Upload', async () => {
    const { getUserMedia } = stubMediaMocks();
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));

    renderWithIntl(
      <SharedAudioEditor
        token="TOK-1"
        briefId="b1"
        briefName="Spring promo"
        video={BASE_VIDEO}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('audio-record-start'));
    const errorBox = await screen.findByTestId('audio-mic-error');
    expect(errorBox).toHaveTextContent('Microphone access was blocked');

    fireEvent.click(screen.getByTestId('audio-switch-to-upload'));
    expect(screen.getByTestId('audio-upload-panel')).toBeInTheDocument();

    // Unsupported MediaRecorder fallback
    vi.stubGlobal('MediaRecorder', undefined);
    fireEvent.click(screen.getByTestId('audio-tab-record'));
    fireEvent.click(screen.getByTestId('audio-record-start'));
    expect(await screen.findByTestId('audio-mic-error')).toHaveTextContent('not supported on this device');
  });

  it('records with pause/resume/stop, supports 3-2-1 countdown, syncs muted video, and creates a take', async () => {
    const { getUserMedia, trackStop } = stubMediaMocks();

    renderWithIntl(
      <SharedAudioEditor
        token="TOK-1"
        briefId="b1"
        briefName="Spring promo"
        video={BASE_VIDEO}
        onClose={vi.fn()}
      />,
    );

    // Immediate recording with Pause -> Resume -> Stop
    fireEvent.click(screen.getByTestId('audio-record-start'));
    await waitFor(() => expect(screen.getByTestId('audio-record-pause')).toBeInTheDocument());

    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const videoEl = screen.getByTestId('audio-editor-video') as HTMLVideoElement;
    expect(videoEl.muted).toBe(true);
    expect(FakeMediaRecorder.instances[0]?.mimeType).toBe('audio/mp4');

    fireEvent.click(screen.getByTestId('audio-record-pause'));
    expect(FakeMediaRecorder.instances[0]?.pause).toHaveBeenCalled();
    expect(screen.getByTestId('audio-record-resume')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('audio-record-resume'));
    expect(FakeMediaRecorder.instances[0]?.resume).toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('audio-record-stop'));
    await waitFor(() => expect(screen.getByTestId('audio-take-tab-1')).toBeInTheDocument());
    expect(trackStop).toHaveBeenCalled();

    // Countdown 3-2-1 mode
    vi.useFakeTimers();
    fireEvent.click(screen.getByTestId('audio-countdown-toggle'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('audio-record-start'));
      await Promise.resolve();
    });
    expect(screen.getByTestId('audio-countdown-banner')).toHaveTextContent('Starting in 3...');

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('audio-countdown-banner')).toHaveTextContent('Starting in 2...');

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(FakeMediaRecorder.instances).toHaveLength(2);
    vi.useRealTimers();
  });

  it('validates uploaded files, manages multi-take tray, edits mix/trim/offset/fitToVideo, and previews safely', async () => {
    stubMediaMocks();
    renderWithIntl(
      <SharedAudioEditor
        token="TOK-1"
        briefId="b1"
        briefName="Spring promo"
        video={BASE_VIDEO}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('audio-tab-upload'));
    const input = screen.getByTestId('audio-upload-input');

    // Too large
    const bigFile = new File(['x'], 'huge.mp3', { type: 'audio/mpeg' });
    Object.defineProperty(bigFile, 'size', { value: AD_SHARE_AUDIO_MAX_BYTES + 1 });
    fireEvent.change(input, { target: { files: [bigFile] } });
    expect(await screen.findByTestId('audio-upload-error')).toHaveTextContent('larger than 25 MB');

    // Invalid format
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [badFile] } });
    expect(await screen.findByTestId('audio-upload-error')).toHaveTextContent('Unsupported audio format');

    // Valid uploads -> Take 1 and Take 2
    const file1 = new File(['audio-1'], 'take1.mp3', { type: 'audio/mpeg' });
    fireEvent.change(input, { target: { files: [file1] } });
    await waitFor(() => expect(screen.getByTestId('audio-take-tab-1')).toBeInTheDocument());

    const file2 = new File(['audio-2'], 'take2.m4a', { type: '' });
    fireEvent.change(input, { target: { files: [file2] } });
    await waitFor(() => expect(screen.getByTestId('audio-take-tab-2')).toBeInTheDocument());

    expect(screen.getByTestId('audio-waveform-canvas')).toBeInTheDocument();

    // Volume > 1.0 clamps HTMLAudioElement.volume safely at 1 without throwing
    fireEvent.change(screen.getByTestId('audio-recorded-volume'), { target: { value: '1.8' } });
    const audioEl = screen.getByTestId('audio-editor-audio-el') as HTMLAudioElement;
    expect(audioEl.volume).toBeLessThanOrEqual(1);

    // Replace vs Mix mode
    const videoEl = screen.getByTestId('audio-editor-video') as HTMLVideoElement;
    fireEvent.click(screen.getByTestId('audio-preview-play-toggle'));
    expect(videoEl.muted).toBe(true);

    fireEvent.click(screen.getByTestId('audio-mode-mix'));
    expect(screen.getByTestId('audio-original-volume')).toBeInTheDocument();
    expect(videoEl.muted).toBe(false);

    // A/B Original audio toggle
    fireEvent.click(screen.getByTestId('audio-compare-original'));
    expect(audioEl.muted).toBe(true);
    expect(videoEl.muted).toBe(false);
    fireEvent.click(screen.getByTestId('audio-compare-original'));

    // Trim, offset, fitToVideo, restart, and delete take
    fireEvent.change(screen.getByTestId('audio-trim-start'), { target: { value: '1.0' } });
    fireEvent.change(screen.getByTestId('audio-trim-end'), { target: { value: '11.0' } });
    fireEvent.change(screen.getByTestId('audio-offset'), { target: { value: '4.0' } });
    fireEvent.click(screen.getByTestId('audio-fit-to-video'));
    expect(screen.getByText('1.25x')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('audio-preview-restart'));
    expect(videoEl.currentTime).toBe(0);

    fireEvent.click(screen.getByTestId('audio-delete-take-1'));
    expect(screen.queryByTestId('audio-take-tab-1')).toBeNull();
  });

  it('submits FormData, adds returned item to list, renders outdated hint, and handles errors', async () => {
    stubMediaMocks();

    const outdatedItem = makeSuggestion({
      id: 'sug-old',
      baseVideoId: 'v1',
      status: 'version_created',
      authorName: 'Old Take',
      note: 'Previous cut',
    });

    let submittedBody: FormData | null = null;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            item: makeSuggestion({
              id: 'sug-new',
              baseVideoId: 'v2',
              authorName: 'Dana Cohen',
              note: 'Punchier opening',
              status: 'pending',
            }),
          }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response('{}', { status: 500 }));

    vi.stubGlobal('fetch', async (url: RequestInfo | URL, init?: RequestInit) => {
      submittedBody = (init?.body as FormData) ?? null;
      return fetchMock(url, init);
    });

    const onSubmitted = vi.fn();
    renderWithIntl(
      <SharedAudioEditor
        token="TOK-1"
        briefId="b1"
        briefName="Spring promo"
        video={BASE_VIDEO}
        existingSuggestions={[outdatedItem]}
        onSubmitted={onSubmitted}
        onClose={vi.fn()}
      />,
    );

    const list = screen.getByTestId('shared-audio-suggestions-list');
    expect(within(list).getByText('Saved as video version')).toBeInTheDocument();
    expect(within(list).getByTestId('shared-audio-outdated-hint')).toBeInTheDocument();
    expect(within(list).getByTestId('shared-audio-suggestion-player-sug-old')).toHaveAttribute(
      'src',
      outdatedItem.audioSrc,
    );

    // Upload a file so submit button is enabled
    fireEvent.click(screen.getByTestId('audio-tab-upload'));
    const validFile = new File(['voice'], 'voice.mp3', { type: 'audio/mpeg' });
    fireEvent.change(screen.getByTestId('audio-upload-input'), { target: { files: [validFile] } });
    await waitFor(() => expect(screen.getByTestId('audio-take-tab-1')).toBeInTheDocument());

    fireEvent.change(screen.getByTestId('audio-author-input'), { target: { value: 'Dana Cohen' } });
    fireEvent.change(screen.getByTestId('audio-note-input'), { target: { value: 'Punchier opening' } });
    fireEvent.click(screen.getByTestId('audio-submit-btn'));

    expect(await screen.findByTestId('audio-submit-success')).toBeInTheDocument();
    expect(onSubmitted).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/share/ads/TOK-1/audio-suggestions', expect.any(Object));
    expect(submittedBody).toBeInstanceOf(FormData);
    expect((submittedBody as unknown as FormData).get('briefId')).toBe('b1');
    expect((submittedBody as unknown as FormData).get('baseVideoId')).toBe('v2');
    expect((submittedBody as unknown as FormData).get('authorName')).toBe('Dana Cohen');
    expect((submittedBody as unknown as FormData).get('note')).toBe('Punchier opening');
    expect(JSON.parse(String((submittedBody as unknown as FormData).get('edits')))).toMatchObject({
      mixMode: 'replace',
    });

    expect(within(screen.getByTestId('shared-audio-suggestions-list')).getByText('Waiting for team review')).toBeInTheDocument();

    // Failed retry shows submitError
    fireEvent.click(screen.getByTestId('audio-submit-btn'));
    expect(await screen.findByTestId('audio-submit-error')).toBeInTheDocument();
  });
});
