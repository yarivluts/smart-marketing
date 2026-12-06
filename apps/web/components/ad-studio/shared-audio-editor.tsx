'use client';

import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Check,
  FileAudio,
  Headphones,
  Mic,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Send,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AD_SHARE_AUDIO_AUTHOR_MAX,
  AD_SHARE_AUDIO_MAX_BYTES,
  AD_SHARE_AUDIO_MAX_DURATION_SEC,
  AD_SHARE_AUDIO_NOTE_MAX,
  AD_SHARE_AUDIO_VOLUME_MAX,
  AD_SHARE_AUDIO_VOLUME_MIN,
  defaultAdShareAudioEdits,
  isAllowedAdShareAudioMimeType,
  normalizeAudioMimeType,
  sanitizeAdShareAudioEdits,
  type AdShareAudioEdits,
  type AdShareAudioMixMode,
  type AdShareAudioSuggestionStatus,
  type AdShareAudioSuggestionView,
} from '@growthos/shared';
import type { SharedVideoAd } from '@/lib/ad-studio/share-view';
import { cn } from '@/lib/utils';

export interface SharedVideoScriptLine {
  sceneId: string;
  index: number;
  durationSeconds: number;
  text: string;
}

export type SharedVideoAdWithAudio = SharedVideoAd & {
  videoId?: string;
  version?: number | null;
  scriptLines?: SharedVideoScriptLine[];
};

export const RECORDING_MIME_PRIORITY = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
] as const;

const EXTENSION_MIME_MAP: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  wav: 'audio/wav',
  wave: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  aac: 'audio/aac',
  flac: 'audio/flac',
  webm: 'audio/webm',
};

const WAVEFORM_BAR_COUNT = 64;
const MAX_FIT_PLAYBACK_RATE = 1.25;
const EMPTY_SUGGESTIONS: readonly AdShareAudioSuggestionView[] = [];

export function pickSupportedRecordingMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  for (const mime of RECORDING_MIME_PRIORITY) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore browser quirks when probing codec support.
    }
  }
  return undefined;
}

export function inferAudioMimeType(file: { type?: string; name?: string }): string | null {
  const rawType = typeof file.type === 'string' ? file.type.trim() : '';
  if (rawType && isAllowedAdShareAudioMimeType(rawType)) {
    return normalizeAudioMimeType(rawType);
  }
  const name = typeof file.name === 'string' ? file.name.trim().toLowerCase() : '';
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = name.slice(dotIdx + 1);
    const mapped = EXTENSION_MIME_MAP[ext];
    if (mapped && isAllowedAdShareAudioMimeType(mapped)) {
      return mapped;
    }
  }
  return null;
}

export function computeEffectivePlaybackRate(
  edits: Pick<AdShareAudioEdits, 'fitToVideo' | 'trimStartSec' | 'trimEndSec' | 'offsetSec'>,
  takeDurationSec: number,
  videoDurationSec: number,
): number {
  if (!edits.fitToVideo) return 1;
  const effectiveEnd = edits.trimEndSec ?? takeDurationSec;
  const trimmedDuration = Math.max(0.1, effectiveEnd - edits.trimStartSec);
  const remainingVideo = Math.max(0.5, videoDurationSec - edits.offsetSec);
  if (trimmedDuration <= remainingVideo) return 1;
  const ratio = trimmedDuration / remainingVideo;
  return Math.min(MAX_FIT_PLAYBACK_RATE, Math.round(ratio * 1000) / 1000);
}

export function generateFallbackWaveformPeaks(
  seedByteLength: number,
  durationSec: number,
  bars = WAVEFORM_BAR_COUNT,
): number[] {
  const safeBars = Math.max(8, bars);
  const seed = Math.max(1, Math.round(seedByteLength + durationSec * 97));
  const peaks: number[] = [];
  for (let i = 0; i < safeBars; i += 1) {
    const phase = (i + 1) * 0.43 + (seed % 19);
    const wave = Math.abs(Math.sin(phase) * 0.65 + Math.cos(phase * 0.37) * 0.35);
    peaks.push(Math.max(0.14, Math.min(0.96, Math.round((0.18 + wave * 0.78) * 100) / 100)));
  }
  return peaks;
}

export function extractWaveformPeaksFromBuffer(
  audioBuffer: AudioBuffer,
  bars = WAVEFORM_BAR_COUNT,
): number[] {
  const safeBars = Math.max(8, bars);
  const channel = audioBuffer.getChannelData(0);
  if (!channel || channel.length === 0) {
    return generateFallbackWaveformPeaks(1024, audioBuffer.duration || 1, safeBars);
  }
  const blockSize = Math.max(1, Math.floor(channel.length / safeBars));
  const rawPeaks: number[] = [];
  let maxPeak = 0;
  for (let i = 0; i < safeBars; i += 1) {
    const start = i * blockSize;
    const end = Math.min(channel.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j += 1) {
      const abs = Math.abs(channel[j] ?? 0);
      if (abs > peak) peak = abs;
    }
    rawPeaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }
  if (maxPeak <= 0.001) {
    return generateFallbackWaveformPeaks(channel.length, audioBuffer.duration || 1, safeBars);
  }
  return rawPeaks.map((p) => Math.max(0.1, Math.min(1, Math.round((p / maxPeak) * 100) / 100)));
}

export function formatAudioSeconds(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${mins}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function isRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function fileExtensionForMime(mimeType: string): string {
  const normalized = normalizeAudioMimeType(mimeType);
  for (const [ext, mime] of Object.entries(EXTENSION_MIME_MAP)) {
    if (mime === normalized) return ext;
  }
  return 'webm';
}

function createSafeObjectUrl(blob: Blob): string {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(blob);
  }
  return '';
}

function revokeSafeObjectUrl(url: string): void {
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

async function decodeAudioMetrics(
  blob: Blob,
  fallbackDurationSec: number,
): Promise<{ durationSeconds: number; peaks: number[] }> {
  const AudioCtx = getAudioContextConstructor();
  if (AudioCtx && typeof blob.arrayBuffer === 'function') {
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      const buffer = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buffer);
      const duration =
        Number.isFinite(decoded.duration) && decoded.duration > 0
          ? decoded.duration
          : fallbackDurationSec;
      return {
        durationSeconds: Math.min(AD_SHARE_AUDIO_MAX_DURATION_SEC, Math.max(0.2, duration)),
        peaks: extractWaveformPeaksFromBuffer(decoded),
      };
    } catch {
      // Fall through to metadata / deterministic fallback.
    } finally {
      try {
        await ctx?.close?.();
      } catch {
        // Ignore AudioContext close error.
      }
    }
  }

  const probedDuration = await probeAudioElementDuration(blob);
  const durationSeconds = Math.min(
    AD_SHARE_AUDIO_MAX_DURATION_SEC,
    Math.max(0.2, probedDuration ?? fallbackDurationSec),
  );
  return {
    durationSeconds,
    peaks: generateFallbackWaveformPeaks(blob.size, durationSeconds),
  };
}

function probeAudioElementDuration(blob: Blob): Promise<number | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    if (!url) {
      resolve(null);
      return;
    }
    const audio = document.createElement('audio');
    let settled = false;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('error', onError);
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const onLoaded = () => {
      const dur = audio.duration;
      finish(Number.isFinite(dur) && dur > 0 ? dur : null);
    };
    const onError = () => finish(null);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('error', onError);
    audio.src = url;
    // Do not hang in headless/jsdom environments where media events never fire.
    setTimeout(() => finish(null), 250);
  });
}

function statusBadgeStyle(status: AdShareAudioSuggestionStatus): string {
  switch (status) {
    case 'approved':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'version_created':
      return 'bg-primary/15 text-primary';
    case 'rejected':
      return 'bg-muted text-muted-foreground';
    default:
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
  }
}

function statusTranslationKey(
  status: AdShareAudioSuggestionStatus,
): 'statusPending' | 'statusApproved' | 'statusVersionCreated' | 'statusRejected' {
  switch (status) {
    case 'approved':
      return 'statusApproved';
    case 'version_created':
      return 'statusVersionCreated';
    case 'rejected':
      return 'statusRejected';
    default:
      return 'statusPending';
  }
}

export function SubmittedAudioSuggestionsList({
  items,
  currentVideoId,
  showEmpty = true,
  testId = 'shared-audio-suggestions-list',
}: {
  items: readonly AdShareAudioSuggestionView[];
  currentVideoId?: string;
  showEmpty?: boolean;
  testId?: string;
}): React.ReactElement | null {
  const t = useTranslations('AdStudio.sharedAudioEditor');

  if (items.length === 0 && !showEmpty) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2.5" data-testid={testId} dir="auto">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t('submittedHeading')}
      </h4>
      {items.length === 0 ? (
        <p
          className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-3.5 py-3 text-xs text-muted-foreground"
          data-testid="shared-audio-suggestions-empty"
        >
          {t('submittedEmpty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {items.map((item) => {
            const isOutdated = Boolean(currentVideoId && item.baseVideoId && item.baseVideoId !== currentVideoId);
            return (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs"
                data-testid={`shared-audio-suggestion-item-${item.id}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.authorName ? (
                      <span className="font-semibold text-foreground">{item.authorName}</span>
                    ) : null}
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                        statusBadgeStyle(item.status),
                      )}
                      data-testid="shared-audio-suggestion-status"
                    >
                      {t(statusTranslationKey(item.status))}
                    </span>
                  </div>
                  <span className="tabular-nums text-[11px] text-muted-foreground">
                    {t('durationLabel', { duration: formatAudioSeconds(item.durationSeconds) })}
                  </span>
                </div>
                {item.note ? <p className="text-foreground/90">{item.note}</p> : null}
                {item.audioSrc ? (
                  <audio
                    controls
                    preload="metadata"
                    src={item.audioSrc}
                    className="h-10 w-full"
                    data-testid={`shared-audio-suggestion-player-${item.id}`}
                  />
                ) : null}
                {isOutdated ? (
                  <p
                    className="text-[11px] text-amber-700 dark:text-amber-300"
                    data-testid="shared-audio-outdated-hint"
                  >
                    {t('baseVideoOutdatedHint')}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

interface AudioTake {
  id: string;
  index: number;
  blob: Blob;
  fileName: string;
  mimeType: string;
  objectUrl: string;
  durationSeconds: number;
  peaks: number[];
  edits: AdShareAudioEdits;
}

export interface SharedAudioEditorProps {
  token: string;
  briefId: string;
  briefName: string;
  video: SharedVideoAdWithAudio;
  existingSuggestions?: readonly AdShareAudioSuggestionView[];
  onSubmitted?: (item: AdShareAudioSuggestionView) => void;
  onClose: () => void;
}

export function SharedAudioEditor({
  token,
  briefId,
  briefName,
  video,
  existingSuggestions = EMPTY_SUGGESTIONS,
  onSubmitted,
  onClose,
}: SharedAudioEditorProps): React.ReactElement {
  const t = useTranslations('AdStudio.sharedAudioEditor');

  const currentVideoId = video.videoId ?? '';
  const videoDurationSec = Math.max(1, video.durationSeconds || 1);

  const [activeTab, setActiveTab] = useState<'record' | 'upload'>('record');
  const [takes, setTakes] = useState<AudioTake[]>([]);
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const takeCounterRef = useRef(0);
  const takesRef = useRef<AudioTake[]>([]);
  takesRef.current = takes;

  // Recording state
  const [recordState, setRecordState] = useState<'idle' | 'countdown' | 'recording' | 'paused'>('idle');
  const [countdownEnabled, setCountdownEnabled] = useState(false);
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [recordingElapsedSec, setRecordingElapsedSec] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [micErrorKind, setMicErrorKind] = useState<'denied' | 'unsupported' | null>(null);

  // Upload state
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Preview playback state
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [showTeleprompter, setShowTeleprompter] = useState(true);

  // Submission state
  const [authorName, setAuthorName] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [suggestions, setSuggestions] = useState<AdShareAudioSuggestionView[]>(() => [...existingSuggestions]);

  // Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordAccumulatedMsRef = useRef(0);
  const recordSegmentStartMsRef = useRef(0);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);
  const previewRafRef = useRef<number | null>(null);
  const gainSetupRef = useRef<{
    el: HTMLAudioElement;
    ctx: AudioContext;
    gain: GainNode;
  } | null>(null);

  useEffect(() => {
    setSuggestions([...existingSuggestions]);
  }, [existingSuggestions]);

  const activeTake = useMemo(
    () => takes.find((take) => take.id === activeTakeId) ?? takes[takes.length - 1] ?? null,
    [takes, activeTakeId],
  );

  const effectivePlaybackRate = useMemo(() => {
    if (!activeTake) return 1;
    return computeEffectivePlaybackRate(activeTake.edits, activeTake.durationSeconds, videoDurationSec);
  }, [activeTake, videoDurationSec]);

  const scriptTimeline = useMemo(() => {
    const lines = video.scriptLines ?? [];
    let cursor = 0;
    return lines.map((line) => {
      const start = cursor;
      const dur = Math.max(0.5, line.durationSeconds || 1);
      cursor += dur;
      return { ...line, startSec: start, endSec: cursor };
    });
  }, [video.scriptLines]);

  const stopMicMeter = useCallback(() => {
    if (micRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (micAudioCtxRef.current) {
      try {
        void micAudioCtxRef.current.close?.();
      } catch {
        // Ignore close errors.
      }
      micAudioCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const stopStreamTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors.
        }
      }
      mediaStreamRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  }, []);

  // Cleanup everything on unmount.
  useEffect(() => {
    return () => {
      clearTimers();
      stopMicMeter();
      stopStreamTracks();
      if (previewRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(previewRafRef.current);
      }
      if (gainSetupRef.current) {
        try {
          void gainSetupRef.current.ctx.close?.();
        } catch {
          // Ignore close errors.
        }
        gainSetupRef.current = null;
      }
      for (const take of takesRef.current) {
        revokeSafeObjectUrl(take.objectUrl);
      }
    };
  }, [clearTimers, stopMicMeter, stopStreamTracks]);

  // Escape key closes the editor.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const addTakeFromBlob = useCallback(
    async (blob: Blob, fileName: string, mimeType: string, fallbackDurationSec: number) => {
      const { durationSeconds, peaks } = await decodeAudioMetrics(blob, fallbackDurationSec);
      const nextIndex = takeCounterRef.current + 1;
      takeCounterRef.current = nextIndex;
      const id = `take-${nextIndex}`;
      const objectUrl = createSafeObjectUrl(blob);
      const edits = defaultAdShareAudioEdits();
      const newTake: AudioTake = {
        id,
        index: nextIndex,
        blob,
        fileName,
        mimeType,
        objectUrl,
        durationSeconds,
        peaks,
        edits,
      };
      setTakes((prev) => [...prev, newTake]);
      setActiveTakeId(id);
      setSubmitSuccess(false);
      setSubmitError(null);
    },
    [],
  );

  const updateActiveEdits = useCallback(
    (patch: Partial<AdShareAudioEdits>) => {
      if (!activeTake) return;
      setTakes((prev) =>
        prev.map((take) => {
          if (take.id !== activeTake.id) return take;
          const merged = { ...take.edits, ...patch };
          const sanitized = sanitizeAdShareAudioEdits(merged, videoDurationSec);
          const nextEnd =
            sanitized.trimEndSec !== null
              ? Math.min(take.durationSeconds, Math.max(sanitized.trimStartSec + 0.1, sanitized.trimEndSec))
              : null;
          const nextStart = Math.min(sanitized.trimStartSec, (nextEnd ?? take.durationSeconds) - 0.1);
          return {
            ...take,
            edits: {
              ...sanitized,
              trimStartSec: Math.max(0, Math.round(nextStart * 10) / 10),
              trimEndSec: nextEnd !== null ? Math.round(nextEnd * 10) / 10 : null,
            },
          };
        }),
      );
    },
    [activeTake, videoDurationSec],
  );

  const handleDeleteTake = useCallback(
    (takeId: string) => {
      setTakes((prev) => {
        const target = prev.find((item) => item.id === takeId);
        if (target) revokeSafeObjectUrl(target.objectUrl);
        const remaining = prev.filter((item) => item.id !== takeId);
        if (activeTakeId === takeId) {
          setActiveTakeId(remaining[remaining.length - 1]?.id ?? null);
        }
        return remaining;
      });
    },
    [activeTakeId],
  );

  // Mic level meter
  const startMicMeter = useCallback(
    (stream: MediaStream) => {
      const AudioCtx = getAudioContextConstructor();
      if (!AudioCtx) return;
      try {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        micAudioCtxRef.current = ctx;
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (!micAudioCtxRef.current) return;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            const norm = ((data[i] ?? 128) - 128) / 128;
            sum += norm * norm;
          }
          const rms = Math.sqrt(sum / Math.max(1, data.length));
          setMicLevel(Math.min(1, Math.round(rms * 300) / 100));
          if (typeof requestAnimationFrame === 'function') {
            micRafRef.current = requestAnimationFrame(tick);
          }
        };
        tick();
      } catch {
        // Gracefully ignore AudioContext errors in restricted environments.
      }
    },
    [],
  );

  const beginMediaRecorder = useCallback(
    (stream: MediaStream) => {
      const preferredMime = pickSupportedRecordingMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      recordAccumulatedMsRef.current = 0;
      recordSegmentStartMsRef.current = Date.now();
      setRecordingElapsedSec(0);
      setRecordState('recording');

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const totalMs =
          recordAccumulatedMsRef.current +
          (recordSegmentStartMsRef.current > 0 ? Math.max(0, Date.now() - recordSegmentStartMsRef.current) : 0);
        const elapsedSec = Math.max(0.5, Math.round((totalMs / 1000) * 10) / 10);
        const resolvedMime =
          normalizeAudioMimeType(recorder.mimeType || preferredMime || 'audio/webm') || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        const ext = fileExtensionForMime(resolvedMime);
        stopMicMeter();
        stopStreamTracks();
        mediaRecorderRef.current = null;
        setRecordState('idle');
        if (videoRef.current) {
          videoRef.current.pause?.();
        }
        void addTakeFromBlob(blob, `recording-${Date.now()}.${ext}`, resolvedMime, elapsedSec);
      };

      // Sync muted video playback from 0 while recording.
      if (videoRef.current) {
        videoRef.current.muted = true;
        videoRef.current.currentTime = 0;
        setVideoTime(0);
        void videoRef.current.play()?.catch?.(() => {});
      }

      if (typeof recorder.start === 'function') {
        try {
          recorder.start(250);
        } catch {
          recorder.start();
        }
      }

      recordTimerRef.current = setInterval(() => {
        const currentMs = recordAccumulatedMsRef.current + Math.max(0, Date.now() - recordSegmentStartMsRef.current);
        setRecordingElapsedSec(Math.round((currentMs / 1000) * 10) / 10);
      }, 100);
    },
    [addTakeFromBlob, stopMicMeter, stopStreamTracks],
  );

  const handleStartRecording = useCallback(async () => {
    setMicErrorKind(null);
    setSubmitSuccess(false);
    setSubmitError(null);

    if (!isRecordingSupported()) {
      setMicErrorKind('unsupported');
      return;
    }

    // Stop preview playback if running.
    setIsPreviewPlaying(false);
    audioRef.current?.pause?.();
    videoRef.current?.pause?.();

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (error) {
      const errName = error && typeof error === 'object' && 'name' in error ? String((error as { name: unknown }).name) : '';
      setMicErrorKind(errName === 'NotSupportedError' ? 'unsupported' : 'denied');
      return;
    }

    mediaStreamRef.current = stream;
    startMicMeter(stream);

    if (!countdownEnabled) {
      beginMediaRecorder(stream);
      return;
    }

    setRecordState('countdown');
    setCountdownRemaining(3);
    let remaining = 3;
    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownRemaining(0);
        beginMediaRecorder(stream);
      } else {
        setCountdownRemaining(remaining);
      }
    }, 1000);
  }, [beginMediaRecorder, countdownEnabled, startMicMeter]);

  const handlePauseRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recordState !== 'recording') return;
    recordAccumulatedMsRef.current += Math.max(0, Date.now() - recordSegmentStartMsRef.current);
    recordSegmentStartMsRef.current = 0;
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    recorder.pause?.();
    videoRef.current?.pause?.();
    setRecordState('paused');
  }, [recordState]);

  const handleResumeRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recordState !== 'paused') return;
    recordSegmentStartMsRef.current = Date.now();
    recorder.resume?.();
    if (videoRef.current) {
      videoRef.current.muted = true;
      void videoRef.current.play()?.catch?.(() => {});
    }
    recordTimerRef.current = setInterval(() => {
      const currentMs = recordAccumulatedMsRef.current + Math.max(0, Date.now() - recordSegmentStartMsRef.current);
      setRecordingElapsedSec(Math.round((currentMs / 1000) * 10) / 10);
    }, 100);
    setRecordState('recording');
  }, [recordState]);

  const handleStopRecording = useCallback(() => {
    if (recordState === 'countdown') {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      stopMicMeter();
      stopStreamTracks();
      setCountdownRemaining(0);
      setRecordState('idle');
      return;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopMicMeter();
      stopStreamTracks();
      setRecordState('idle');
    }
  }, [recordState, stopMicMeter, stopStreamTracks]);

  const handleUploadedFile = useCallback(
    async (file: File | null | undefined) => {
      if (!file) return;
      setUploadError(null);
      setSubmitSuccess(false);
      setSubmitError(null);

      if (file.size <= 0 || file.size > AD_SHARE_AUDIO_MAX_BYTES) {
        setUploadError(t('fileTooLargeError'));
        return;
      }

      const mimeType = inferAudioMimeType(file);
      if (!mimeType) {
        setUploadError(t('invalidTypeError'));
        return;
      }

      await addTakeFromBlob(file, file.name || `upload.${fileExtensionForMime(mimeType)}`, mimeType, videoDurationSec);
    },
    [addTakeFromBlob, t, videoDurationSec],
  );

  // Apply volume & mix settings to media elements (including optional GainNode for > 1.0 boost).
  const applyPlaybackVolumes = useCallback(
    (take: AudioTake | null, isOriginalCompare: boolean) => {
      const videoEl = videoRef.current;
      const audioEl = audioRef.current;
      if (videoEl) {
        if (isOriginalCompare || !take) {
          videoEl.muted = false;
          videoEl.volume = 1;
        } else if (take.edits.mixMode === 'replace') {
          videoEl.muted = true;
          videoEl.volume = 0;
        } else {
          videoEl.muted = false;
          videoEl.volume = Math.min(1, Math.max(0, take.edits.originalVolume));
        }
      }

      if (audioEl && take) {
        audioEl.muted = isOriginalCompare;
        audioEl.playbackRate = computeEffectivePlaybackRate(
          take.edits,
          take.durationSeconds,
          videoDurationSec,
        );

        const targetGain = take.edits.volume;
        if (targetGain > 1) {
          // Use WebAudio GainNode when available to boost above 1.0x up to 2.0x.
          if (!gainSetupRef.current || gainSetupRef.current.el !== audioEl) {
            const AudioCtx = getAudioContextConstructor();
            if (AudioCtx) {
              try {
                const ctx = new AudioCtx();
                if (typeof ctx.createMediaElementSource === 'function') {
                  const source = ctx.createMediaElementSource(audioEl);
                  const gain = ctx.createGain();
                  source.connect(gain);
                  gain.connect(ctx.destination);
                  gainSetupRef.current = { el: audioEl, ctx, gain };
                }
              } catch {
                // Fallback to clamped HTMLAudioElement.volume.
              }
            }
          }
          if (gainSetupRef.current && gainSetupRef.current.el === audioEl) {
            audioEl.volume = 1;
            gainSetupRef.current.gain.gain.value = Math.min(AD_SHARE_AUDIO_VOLUME_MAX, Math.max(0, targetGain));
            return;
          }
        } else if (gainSetupRef.current && gainSetupRef.current.el === audioEl) {
          gainSetupRef.current.gain.gain.value = 1;
        }

        // Clamp HTMLAudioElement.volume strictly to [0, 1] to prevent IndexSizeError.
        audioEl.volume = Math.min(1, Math.max(0, targetGain));
      }
    },
    [videoDurationSec],
  );

  // Sync audio element to current video timestamp.
  const syncAudioToVideoTime = useCallback(
    (currentVideoSec: number, playing: boolean) => {
      const audioEl = audioRef.current;
      if (!audioEl || !activeTake || compareOriginal) {
        audioEl?.pause?.();
        return;
      }

      const { trimStartSec, trimEndSec, offsetSec } = activeTake.edits;
      const effectiveEnd = trimEndSec ?? activeTake.durationSeconds;
      const rate = computeEffectivePlaybackRate(activeTake.edits, activeTake.durationSeconds, videoDurationSec);
      const audioPos = trimStartSec + (currentVideoSec - offsetSec) * rate;

      if (currentVideoSec < offsetSec || audioPos >= effectiveEnd) {
        audioEl.pause?.();
        if (currentVideoSec < offsetSec) {
          audioEl.currentTime = trimStartSec;
        }
        return;
      }

      audioEl.playbackRate = rate;
      if (Math.abs(audioEl.currentTime - audioPos) > 0.15) {
        audioEl.currentTime = Math.max(trimStartSec, Math.min(effectiveEnd, audioPos));
      }
      if (playing && audioEl.paused) {
        void audioEl.play()?.catch?.(() => {});
      }
    },
    [activeTake, compareOriginal, videoDurationSec],
  );

  useEffect(() => {
    applyPlaybackVolumes(activeTake, compareOriginal);
    if (isPreviewPlaying) {
      syncAudioToVideoTime(videoRef.current?.currentTime ?? videoTime, true);
    }
  }, [activeTake, applyPlaybackVolumes, compareOriginal, isPreviewPlaying, syncAudioToVideoTime, videoTime]);

  const handleTogglePreview = useCallback(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (isPreviewPlaying) {
      videoEl.pause?.();
      audioRef.current?.pause?.();
      setIsPreviewPlaying(false);
      return;
    }

    if (videoEl.currentTime >= videoDurationSec - 0.05) {
      videoEl.currentTime = 0;
      setVideoTime(0);
    }

    applyPlaybackVolumes(activeTake, compareOriginal);
    void gainSetupRef.current?.ctx.resume?.()?.catch?.(() => {});
    syncAudioToVideoTime(videoEl.currentTime, true);
    void videoEl.play()?.catch?.(() => {});
    setIsPreviewPlaying(true);
  }, [activeTake, applyPlaybackVolumes, compareOriginal, isPreviewPlaying, syncAudioToVideoTime, videoDurationSec]);

  const handleRestartPreview = useCallback(() => {
    const videoEl = videoRef.current;
    const audioEl = audioRef.current;
    if (videoEl) {
      videoEl.currentTime = 0;
    }
    setVideoTime(0);
    if (audioEl && activeTake) {
      audioEl.currentTime = activeTake.edits.trimStartSec;
    }
    applyPlaybackVolumes(activeTake, compareOriginal);
    if (videoEl) {
      void gainSetupRef.current?.ctx.resume?.()?.catch?.(() => {});
      syncAudioToVideoTime(0, true);
      void videoEl.play()?.catch?.(() => {});
      setIsPreviewPlaying(true);
    }
  }, [activeTake, applyPlaybackVolumes, compareOriginal, syncAudioToVideoTime]);

  // Draw visual waveform on <canvas>
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeTake) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    const peaks = activeTake.peaks;
    const barSlot = width / Math.max(1, peaks.length);
    const barWidth = Math.max(2, barSlot * 0.68);
    const totalDur = Math.max(0.1, activeTake.durationSeconds);
    const trimStartRatio = activeTake.edits.trimStartSec / totalDur;
    const trimEndRatio = (activeTake.edits.trimEndSec ?? totalDur) / totalDur;

    peaks.forEach((peak, idx) => {
      const ratio = idx / peaks.length;
      const inTrim = ratio >= trimStartRatio && ratio <= trimEndRatio;
      const barH = Math.max(4, peak * (height - 8));
      const x = idx * barSlot + (barSlot - barWidth) / 2;
      const y = (height - barH) / 2;
      ctx.fillStyle = inTrim ? '#6366f1' : '#cbd5e1';
      ctx.fillRect(x, y, barWidth, barH);
    });

    // Draw playhead inside waveform
    const rate = effectivePlaybackRate;
    const audioPos = activeTake.edits.trimStartSec + (videoTime - activeTake.edits.offsetSec) * rate;
    if (audioPos >= 0 && audioPos <= totalDur) {
      const playX = Math.max(0, Math.min(width - 2, (audioPos / totalDur) * width));
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(playX, 0, 2, height);
    }
  }, [activeTake, effectivePlaybackRate, videoTime]);

  const handleSubmit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!activeTake || submitting) return;

      setSubmitting(true);
      setSubmitError(null);
      setSubmitSuccess(false);

      try {
        const sanitizedEdits = sanitizeAdShareAudioEdits(
          {
            ...activeTake.edits,
            playbackRate: effectivePlaybackRate,
          },
          videoDurationSec,
        );
        const formData = new FormData();
        formData.append('audio', activeTake.blob, activeTake.fileName);
        formData.append('briefId', briefId);
        formData.append('baseVideoId', currentVideoId);
        formData.append('authorName', authorName.trim());
        formData.append('note', note.trim());
        formData.append('durationSeconds', String(Math.round(activeTake.durationSeconds * 1000) / 1000));
        formData.append('edits', JSON.stringify(sanitizedEdits));

        const response = await fetch(`/api/share/ads/${encodeURIComponent(token)}/audio-suggestions`, {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          setSubmitError(t('submitError'));
          return;
        }

        const data = (await response.json()) as { item: AdShareAudioSuggestionView };
        setSuggestions((prev) => [data.item, ...prev.filter((item) => item.id !== data.item.id)]);
        onSubmitted?.(data.item);
        setNote('');
        setSubmitSuccess(true);
      } catch {
        setSubmitError(t('submitError'));
      } finally {
        setSubmitting(false);
      }
    },
    [
      activeTake,
      authorName,
      briefId,
      currentVideoId,
      effectivePlaybackRate,
      note,
      onSubmitted,
      submitting,
      t,
      token,
      videoDurationSec,
    ],
  );

  const effectiveTrimEnd = activeTake ? (activeTake.edits.trimEndSec ?? activeTake.durationSeconds) : 0;

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-end justify-center bg-background/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shared-audio-editor-title"
        data-testid="shared-audio-editor"
        dir="auto"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[100dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-border/80 bg-card shadow-2xl sm:max-h-[92vh] sm:rounded-3xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border/70 bg-muted/25 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 id="shared-audio-editor-title" className="text-base font-bold tracking-tight text-foreground sm:text-lg">
              {t('title')}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {briefName ? `${briefName} · ` : ''}
              {t('subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            data-testid="shared-audio-editor-close"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border/70 bg-background text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
            {/* Sticky Video Preview & Teleprompter */}
            <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/20 p-3.5 lg:sticky lg:top-0 lg:col-span-5">
              <div className="flex justify-center overflow-hidden rounded-xl bg-black">
                <video
                  ref={videoRef}
                  src={video.src}
                  playsInline
                  preload="metadata"
                  data-testid="audio-editor-video"
                  onTimeUpdate={(e) => {
                    const current = e.currentTarget.currentTime;
                    setVideoTime(current);
                    if (isPreviewPlaying) {
                      syncAudioToVideoTime(current, true);
                    }
                  }}
                  onEnded={() => {
                    audioRef.current?.pause?.();
                    setIsPreviewPlaying(false);
                  }}
                  onPause={() => {
                    if (recordState !== 'recording') {
                      audioRef.current?.pause?.();
                      setIsPreviewPlaying(false);
                    }
                  }}
                  className={cn(
                    'w-full object-contain',
                    video.vertical ? 'aspect-[9/16] max-h-[240px] sm:max-h-[340px]' : 'aspect-video max-h-[220px] sm:max-h-[280px]',
                  )}
                />
              </div>

              <audio
                ref={audioRef}
                src={activeTake?.objectUrl || undefined}
                preload="auto"
                data-testid="audio-editor-audio-el"
                className="hidden"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-muted-foreground">
                <span>{`${formatAudioSeconds(videoTime)} / ${formatAudioSeconds(videoDurationSec)}`}</span>
                {video.version ? <span>{`v${video.version}`}</span> : null}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <button
                  type="button"
                  onClick={handleTogglePreview}
                  disabled={recordState === 'recording'}
                  data-testid="audio-preview-play-toggle"
                  className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 disabled:opacity-50"
                >
                  {isPreviewPlaying ? (
                    <>
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      {t('pausePreview')}
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      {t('playPreview')}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleRestartPreview}
                  disabled={recordState === 'recording'}
                  data-testid="audio-preview-restart"
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-medium transition hover:bg-muted disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('restartPreview')}
                </button>
                <button
                  type="button"
                  aria-pressed={compareOriginal}
                  onClick={() => setCompareOriginal((prev) => !prev)}
                  data-testid="audio-compare-original"
                  className={cn(
                    'col-span-2 inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition sm:w-full',
                    compareOriginal
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-background text-foreground hover:bg-muted',
                  )}
                >
                  <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('originalAudioBtn')}
                </button>
              </div>

              {scriptTimeline.length > 0 ? (
                <div className="flex flex-col gap-2 border-t border-border/60 pt-2.5">
                  <button
                    type="button"
                    aria-expanded={showTeleprompter}
                    onClick={() => setShowTeleprompter((prev) => !prev)}
                    data-testid="audio-teleprompter-toggle"
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-border/70 bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-muted"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ScrollText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {t('teleprompterToggle')}
                    </span>
                    <span className="tabular-nums text-muted-foreground">{scriptTimeline.length}</span>
                  </button>
                  {showTeleprompter ? (
                    <ol
                      className="flex max-h-40 flex-col gap-1.5 overflow-y-auto rounded-xl border border-border/60 bg-background/80 p-2.5 text-xs"
                      data-testid="audio-teleprompter-list"
                    >
                      {scriptTimeline.map((line) => {
                        const isActiveLine = videoTime >= line.startSec && videoTime < line.endSec;
                        return (
                          <li
                            key={line.sceneId}
                            className={cn(
                              'rounded-lg px-2.5 py-1.5 transition',
                              isActiveLine ? 'bg-primary/10 font-medium text-foreground' : 'text-muted-foreground',
                            )}
                          >
                            <span className="me-1.5 font-semibold tabular-nums text-primary">
                              {`${line.index}.`}
                            </span>
                            {line.text}
                          </li>
                        );
                      })}
                    </ol>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Recording / Upload / Edits / Submit / Submitted List */}
            <div className="flex flex-col gap-4 lg:col-span-7">
              {/* Source Tabs */}
              <div role="tablist" className="grid grid-cols-2 gap-2 rounded-2xl border border-border/70 bg-muted/30 p-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'record'}
                  data-testid="audio-tab-record"
                  onClick={() => setActiveTab('record')}
                  className={cn(
                    'inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition',
                    activeTab === 'record'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  {t('recordTab')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'upload'}
                  data-testid="audio-tab-upload"
                  onClick={() => setActiveTab('upload')}
                  className={cn(
                    'inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition',
                    activeTab === 'upload'
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {t('uploadTab')}
                </button>
              </div>

              {/* Record Panel */}
              {activeTab === 'record' ? (
                <section
                  className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/15 p-4"
                  data-testid="audio-record-panel"
                >
                  {micErrorKind ? (
                    <div
                      role="alert"
                      data-testid="audio-mic-error"
                      className="flex flex-col gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
                    >
                      <p>{micErrorKind === 'unsupported' ? t('unsupportedError') : t('micDeniedError')}</p>
                      <button
                        type="button"
                        data-testid="audio-switch-to-upload"
                        onClick={() => setActiveTab('upload')}
                        className="inline-flex min-h-[44px] w-fit cursor-pointer items-center gap-1.5 rounded-xl bg-background px-3.5 text-xs font-semibold text-foreground shadow-xs transition hover:bg-muted"
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('uploadTab')}
                      </button>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-pressed={countdownEnabled}
                      disabled={recordState !== 'idle'}
                      data-testid="audio-countdown-toggle"
                      onClick={() => setCountdownEnabled((prev) => !prev)}
                      className={cn(
                        'inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition disabled:opacity-50',
                        countdownEnabled
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {countdownEnabled ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                      {t('countdown', { seconds: 3 })}
                    </button>

                    <span className="tabular-nums text-xs font-semibold text-foreground" data-testid="audio-record-timer">
                      {formatAudioSeconds(recordingElapsedSec)}
                    </span>
                  </div>

                  {recordState === 'countdown' ? (
                    <div
                      role="status"
                      data-testid="audio-countdown-banner"
                      className="flex items-center justify-center rounded-xl bg-primary/10 py-3 text-sm font-bold text-primary"
                    >
                      {t('countdown', { seconds: countdownRemaining })}
                    </div>
                  ) : null}

                  {(recordState === 'recording' || recordState === 'paused') ? (
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>{t('micLevelLabel')}</span>
                        <span className="tabular-nums">{`${Math.round(micLevel * 100)}%`}</span>
                      </div>
                      <div
                        role="meter"
                        aria-label={t('micLevelLabel')}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(micLevel * 100)}
                        data-testid="audio-mic-level"
                        className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
                      >
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-[width] duration-75"
                          style={{ width: `${Math.max(4, Math.round(micLevel * 100))}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    {recordState === 'idle' ? (
                      <button
                        type="button"
                        onClick={() => void handleStartRecording()}
                        data-testid="audio-record-start"
                        className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-destructive px-4 text-xs font-semibold text-destructive-foreground shadow-xs transition hover:opacity-90"
                      >
                        <Mic className="h-4 w-4" aria-hidden="true" />
                        {takes.length > 0 ? t('retake') : t('startRecord')}
                      </button>
                    ) : null}

                    {recordState === 'recording' ? (
                      <>
                        <button
                          type="button"
                          onClick={handlePauseRecording}
                          data-testid="audio-record-pause"
                          className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold transition hover:bg-muted"
                        >
                          <Pause className="h-4 w-4" aria-hidden="true" />
                          {t('pauseRecord')}
                        </button>
                        <button
                          type="button"
                          onClick={handleStopRecording}
                          data-testid="audio-record-stop"
                          className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background transition hover:opacity-90"
                        >
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('stopRecord')}
                        </button>
                      </>
                    ) : null}

                    {recordState === 'paused' ? (
                      <>
                        <button
                          type="button"
                          onClick={handleResumeRecording}
                          data-testid="audio-record-resume"
                          className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
                        >
                          <Play className="h-4 w-4" aria-hidden="true" />
                          {t('resumeRecord')}
                        </button>
                        <button
                          type="button"
                          onClick={handleStopRecording}
                          data-testid="audio-record-stop"
                          className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background transition hover:opacity-90"
                        >
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('stopRecord')}
                        </button>
                      </>
                    ) : null}

                    {recordState === 'countdown' ? (
                      <button
                        type="button"
                        onClick={handleStopRecording}
                        data-testid="audio-record-stop"
                        className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold transition hover:bg-muted"
                      >
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('stopRecord')}
                      </button>
                    ) : null}
                  </div>
                </section>
              ) : (
                /* Upload Panel */
                <section
                  className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/15 p-4"
                  data-testid="audio-upload-panel"
                >
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(true);
                    }}
                    onDragLeave={() => setIsDraggingFile(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(false);
                      void handleUploadedFile(e.dataTransfer?.files?.[0]);
                    }}
                    className={cn(
                      'flex min-h-[120px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-4 text-center transition',
                      isDraggingFile
                        ? 'border-primary bg-primary/10'
                        : 'border-border bg-background/60 hover:border-primary/50',
                    )}
                  >
                    <FileAudio className="h-7 w-7 text-primary" aria-hidden="true" />
                    <span className="text-xs font-semibold text-foreground">{t('uploadLabel')}</span>
                    <span className="text-xs text-muted-foreground">{t('uploadDrop')}</span>
                    <span className="text-[11px] text-muted-foreground">{t('uploadHint')}</span>
                    <input
                      type="file"
                      accept="audio/*"
                      data-testid="audio-upload-input"
                      onChange={(e) => {
                        void handleUploadedFile(e.currentTarget.files?.[0]);
                        e.currentTarget.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                  {uploadError ? (
                    <p role="alert" data-testid="audio-upload-error" className="text-xs text-destructive">
                      {uploadError}
                    </p>
                  ) : null}
                </section>
              )}

              {/* Multi-Take Tray */}
              {takes.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2" data-testid="audio-takes-tray">
                  {takes.map((take) => {
                    const selected = activeTake?.id === take.id;
                    return (
                      <div
                        key={take.id}
                        className={cn(
                          'inline-flex items-center overflow-hidden rounded-xl border text-xs transition',
                          selected
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-background text-foreground',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveTakeId(take.id)}
                          data-testid={`audio-take-tab-${take.index}`}
                          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 px-3 font-semibold"
                        >
                          <span>{t('takeLabel', { index: take.index })}</span>
                          <span className="tabular-nums opacity-80">{formatAudioSeconds(take.durationSeconds)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTake(take.id)}
                          aria-label={t('deleteTake')}
                          data-testid={`audio-delete-take-${take.index}`}
                          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border-s border-border/60 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* Basic Synced Video + Audio Editor Controls */}
              {activeTake ? (
                <section
                  className="flex flex-col gap-3.5 rounded-2xl border border-border/70 bg-muted/15 p-4"
                  data-testid="audio-edits-panel"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-foreground">
                      {t('takeLabel', { index: activeTake.index })}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {t('durationLabel', { duration: formatAudioSeconds(activeTake.durationSeconds) })}
                    </span>
                  </div>

                  <canvas
                    ref={canvasRef}
                    width={480}
                    height={64}
                    data-testid="audio-waveform-canvas"
                    className="h-16 w-full rounded-xl border border-border/60 bg-background"
                  />

                  {/* Mix mode toggle */}
                  <div className="grid grid-cols-2 gap-2">
                    {(['replace', 'mix'] as const satisfies readonly AdShareAudioMixMode[]).map((mode) => {
                      const active = activeTake.edits.mixMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={active}
                          data-testid={`audio-mode-${mode}`}
                          onClick={() => updateActiveEdits({ mixMode: mode })}
                          className={cn(
                            'inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition',
                            active
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {mode === 'replace' ? (
                            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {mode === 'replace' ? t('replaceMode') : t('mixMode')}
                        </button>
                      );
                    })}
                  </div>

                  {/* Volumes */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      <span className="flex items-center justify-between">
                        <span>{t('recordedVolume')}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {`${Math.round(activeTake.edits.volume * 100)}%`}
                        </span>
                      </span>
                      <div className="flex min-h-[44px] items-center">
                        <input
                          type="range"
                          min={AD_SHARE_AUDIO_VOLUME_MIN}
                          max={AD_SHARE_AUDIO_VOLUME_MAX}
                          step={0.05}
                          value={activeTake.edits.volume}
                          data-testid="audio-recorded-volume"
                          onChange={(e) => updateActiveEdits({ volume: Number(e.target.value) })}
                          className="h-2 w-full cursor-pointer accent-primary"
                        />
                      </div>
                    </label>

                    {activeTake.edits.mixMode === 'mix' ? (
                      <label className="flex flex-col gap-1 text-xs font-medium">
                        <span className="flex items-center justify-between">
                          <span>{t('originalVolume')}</span>
                          <span className="tabular-nums text-muted-foreground">
                            {`${Math.round(activeTake.edits.originalVolume * 100)}%`}
                          </span>
                        </span>
                        <div className="flex min-h-[44px] items-center">
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={Math.min(1, activeTake.edits.originalVolume)}
                            data-testid="audio-original-volume"
                            onChange={(e) => updateActiveEdits({ originalVolume: Number(e.target.value) })}
                            className="h-2 w-full cursor-pointer accent-primary"
                          />
                        </div>
                      </label>
                    ) : null}
                  </div>

                  {/* Trim & Offset */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      <span>{t('trimStart')}</span>
                      <input
                        type="number"
                        min={0}
                        max={Math.max(0, Math.round((effectiveTrimEnd - 0.1) * 10) / 10)}
                        step={0.1}
                        value={activeTake.edits.trimStartSec}
                        data-testid="audio-trim-start"
                        onChange={(e) => updateActiveEdits({ trimStartSec: Number(e.target.value) || 0 })}
                        className="min-h-[44px] rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      <span>{t('trimEnd')}</span>
                      <input
                        type="number"
                        min={Math.min(activeTake.durationSeconds, Math.round((activeTake.edits.trimStartSec + 0.1) * 10) / 10)}
                        max={Math.round(activeTake.durationSeconds * 10) / 10}
                        step={0.1}
                        value={Math.round(effectiveTrimEnd * 10) / 10}
                        data-testid="audio-trim-end"
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          updateActiveEdits({
                            trimEndSec: Number.isFinite(val) && val < activeTake.durationSeconds ? val : null,
                          });
                        }}
                        className="min-h-[44px] rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      <span>{t('offset')}</span>
                      <input
                        type="number"
                        min={0}
                        max={Math.round(videoDurationSec * 10) / 10}
                        step={0.1}
                        value={activeTake.edits.offsetSec}
                        data-testid="audio-offset"
                        onChange={(e) => updateActiveEdits({ offsetSec: Number(e.target.value) || 0 })}
                        className="min-h-[44px] rounded-xl border border-border bg-background px-3 text-sm tabular-nums"
                      />
                    </label>
                  </div>

                  {/* Fit to video */}
                  <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-border/70 bg-background/70 p-3">
                    <input
                      type="checkbox"
                      checked={activeTake.edits.fitToVideo}
                      data-testid="audio-fit-to-video"
                      onChange={(e) => updateActiveEdits({ fitToVideo: e.target.checked })}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                    />
                    <span className="flex flex-col gap-0.5 text-xs">
                      <span className="flex items-center gap-2 font-semibold text-foreground">
                        <span>{t('fitToVideo')}</span>
                        {activeTake.edits.fitToVideo ? (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] tabular-nums text-primary">
                            {`${effectivePlaybackRate.toFixed(2)}x`}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{t('fitToVideoHint')}</span>
                    </span>
                  </label>
                </section>
              ) : null}

              {/* Submit Form */}
              <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/15 p-4">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  <span>{t('authorNameLabel')}</span>
                  <input
                    type="text"
                    value={authorName}
                    maxLength={AD_SHARE_AUDIO_AUTHOR_MAX}
                    placeholder={t('authorNamePlaceholder')}
                    data-testid="audio-author-input"
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="min-h-[44px] rounded-xl border border-border bg-background px-3 text-sm"
                  />
                </label>

                <label className="flex flex-col gap-1 text-xs font-medium">
                  <span>{t('noteLabel')}</span>
                  <textarea
                    rows={2}
                    value={note}
                    maxLength={AD_SHARE_AUDIO_NOTE_MAX}
                    placeholder={t('notePlaceholder')}
                    data-testid="audio-note-input"
                    onChange={(e) => setNote(e.target.value)}
                    className="rounded-xl border border-border bg-background p-3 text-sm"
                  />
                </label>

                {submitError ? (
                  <p role="alert" data-testid="audio-submit-error" className="text-xs text-destructive">
                    {submitError}
                  </p>
                ) : null}
                {submitSuccess ? (
                  <p role="status" data-testid="audio-submit-success" className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    {t('submitSuccess')}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={!activeTake || submitting}
                  data-testid="audio-submit-btn"
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {submitting ? t('submittingBtn') : t('submitBtn')}
                </button>
              </form>

              {/* Submitted Suggestions */}
              <SubmittedAudioSuggestionsList items={suggestions} currentVideoId={currentVideoId} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
