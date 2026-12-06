/**
 * Pure domain types, constants, sanitization, and validation for external client audio
 * suggestions on shared Ad Studio videos, basic client-side audio/video timeline edits,
 * and admin video versioning.
 */

export const AD_SHARE_AUDIO_MIX_MODES = ['replace', 'mix'] as const;
export type AdShareAudioMixMode = (typeof AD_SHARE_AUDIO_MIX_MODES)[number];

export const AD_SHARE_AUDIO_SUGGESTION_STATUSES = ['pending', 'approved', 'version_created', 'rejected'] as const;
export type AdShareAudioSuggestionStatus = (typeof AD_SHARE_AUDIO_SUGGESTION_STATUSES)[number];

export const AD_SHARE_AUDIO_DECISION_ACTIONS = ['approve_active', 'create_version', 'reject', 'reopen'] as const;
export type AdShareAudioDecisionAction = (typeof AD_SHARE_AUDIO_DECISION_ACTIONS)[number];

export const AD_STUDIO_VIDEO_SOURCES = ['assembled', 'audio_suggestion'] as const;
export type AdStudioVideoSource = (typeof AD_STUDIO_VIDEO_SOURCES)[number];

export const AD_SHARE_AUDIO_MAX_BYTES = 25 * 1024 * 1024;
export const AD_SHARE_AUDIO_AUTHOR_MAX = 80;
export const AD_SHARE_AUDIO_NOTE_MAX = 500;
export const AD_SHARE_AUDIO_LABEL_MAX = 80;
export const AD_SHARE_AUDIO_REJECTION_NOTE_MAX = 500;
export const AD_SHARE_AUDIO_MAX_PER_LINK = 50;
export const AD_SHARE_AUDIO_VOLUME_MIN = 0.2;
export const AD_SHARE_AUDIO_VOLUME_MAX = 2.0;
export const AD_SHARE_AUDIO_PLAYBACK_RATE_MIN = 0.5;
export const AD_SHARE_AUDIO_PLAYBACK_RATE_MAX = 2.0;
export const AD_SHARE_AUDIO_MAX_DURATION_SEC = 180;

export const AD_SHARE_AUDIO_ALLOWED_MIME_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/ogg',
  'audio/aac',
  'audio/flac',
] as const;

export function isAdShareAudioMixMode(value: unknown): value is AdShareAudioMixMode {
  return typeof value === 'string' && (AD_SHARE_AUDIO_MIX_MODES as readonly string[]).includes(value);
}

export function isAdShareAudioSuggestionStatus(value: unknown): value is AdShareAudioSuggestionStatus {
  return typeof value === 'string' && (AD_SHARE_AUDIO_SUGGESTION_STATUSES as readonly string[]).includes(value);
}

export function isAdShareAudioDecisionAction(value: unknown): value is AdShareAudioDecisionAction {
  return typeof value === 'string' && (AD_SHARE_AUDIO_DECISION_ACTIONS as readonly string[]).includes(value);
}

export function isAdStudioVideoSource(value: unknown): value is AdStudioVideoSource {
  return typeof value === 'string' && (AD_STUDIO_VIDEO_SOURCES as readonly string[]).includes(value);
}

/** Strips codec parameters (`audio/webm;codecs=opus` -> `audio/webm`) and checks allowed audio types. */
export function normalizeAudioMimeType(mimeType: string): string {
  return mimeType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
}

export function isAllowedAdShareAudioMimeType(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const base = normalizeAudioMimeType(value);
  return (AD_SHARE_AUDIO_ALLOWED_MIME_TYPES as readonly string[]).includes(base);
}

export interface AdShareAudioEdits {
  trimStartSec: number;
  trimEndSec: number | null;
  offsetSec: number;
  volume: number;
  mixMode: AdShareAudioMixMode;
  originalVolume: number;
  fitToVideo: boolean;
  playbackRate?: number;
}

export interface AdShareAudioSuggestionView {
  id: string;
  shareLinkId: string;
  briefId: string;
  baseVideoId: string;
  resultingVideoId: string | null;
  authorName: string;
  note: string | null;
  mimeType: string;
  durationSeconds: number;
  byteLength: number;
  edits: AdShareAudioEdits;
  status: AdShareAudioSuggestionStatus;
  rejectionNote: string | null;
  createdOn: string;
  decidedOn: string | null;
  audioSrc?: string;
}

export function defaultAdShareAudioEdits(): AdShareAudioEdits {
  return {
    trimStartSec: 0,
    trimEndSec: null,
    offsetSec: 0,
    volume: 1,
    mixMode: 'replace',
    originalVolume: 0.25,
    fitToVideo: false,
    playbackRate: 1,
  };
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Normalizes untrusted audio edit controls into safe, bounded values. Optionally clamps
 * timeline offset against the base video duration when positive and finite.
 */
export function sanitizeAdShareAudioEdits(input: unknown, videoDurationSec?: number): AdShareAudioEdits {
  const defaults = defaultAdShareAudioEdits();
  if (!input || typeof input !== 'object') return defaults;
  const raw = input as Record<string, unknown>;

  const trimStartSec = isFiniteNumber(raw.trimStartSec) ? round3(Math.max(0, raw.trimStartSec)) : defaults.trimStartSec;

  let trimEndSec: number | null = defaults.trimEndSec;
  if (raw.trimEndSec !== null && raw.trimEndSec !== undefined && isFiniteNumber(raw.trimEndSec)) {
    const roundedEnd = round3(raw.trimEndSec);
    if (roundedEnd > trimStartSec) {
      trimEndSec = roundedEnd;
    }
  }

  let offsetSec = isFiniteNumber(raw.offsetSec) ? round3(Math.max(0, raw.offsetSec)) : defaults.offsetSec;
  if (isFiniteNumber(videoDurationSec) && videoDurationSec > 0) {
    offsetSec = round3(clamp(offsetSec, 0, videoDurationSec));
  }

  const volume = isFiniteNumber(raw.volume)
    ? round3(clamp(raw.volume, AD_SHARE_AUDIO_VOLUME_MIN, AD_SHARE_AUDIO_VOLUME_MAX))
    : defaults.volume;

  const mixMode = isAdShareAudioMixMode(raw.mixMode) ? raw.mixMode : defaults.mixMode;

  const originalVolume = isFiniteNumber(raw.originalVolume)
    ? round3(clamp(raw.originalVolume, 0, AD_SHARE_AUDIO_VOLUME_MAX))
    : defaults.originalVolume;

  const fitToVideo = typeof raw.fitToVideo === 'boolean' ? raw.fitToVideo : defaults.fitToVideo;

  const playbackRate = isFiniteNumber(raw.playbackRate)
    ? round3(clamp(raw.playbackRate, AD_SHARE_AUDIO_PLAYBACK_RATE_MIN, AD_SHARE_AUDIO_PLAYBACK_RATE_MAX))
    : defaults.playbackRate;

  return {
    trimStartSec,
    trimEndSec,
    offsetSec,
    volume,
    mixMode,
    originalVolume,
    fitToVideo,
    playbackRate,
  };
}

/** Validates an audio edit payload; returns issue codes, empty when valid. */
export function validateAdShareAudioEdits(input: unknown): string[] {
  if (!input || typeof input !== 'object') return ['invalid_edits'];
  const raw = input as Record<string, unknown>;
  const issues: string[] = [];

  if (!isFiniteNumber(raw.trimStartSec) || raw.trimStartSec < 0) {
    issues.push('invalid_trim_start');
  }

  if (raw.trimEndSec !== null && raw.trimEndSec !== undefined) {
    if (
      !isFiniteNumber(raw.trimEndSec) ||
      raw.trimEndSec < 0 ||
      (isFiniteNumber(raw.trimStartSec) && raw.trimEndSec <= raw.trimStartSec)
    ) {
      issues.push('invalid_trim_end');
    }
  }

  if (!isFiniteNumber(raw.offsetSec) || raw.offsetSec < 0) {
    issues.push('invalid_offset');
  }

  if (!isFiniteNumber(raw.volume) || raw.volume < AD_SHARE_AUDIO_VOLUME_MIN || raw.volume > AD_SHARE_AUDIO_VOLUME_MAX) {
    issues.push('invalid_volume');
  }

  if (!isAdShareAudioMixMode(raw.mixMode)) {
    issues.push('invalid_mix_mode');
  }

  if (!isFiniteNumber(raw.originalVolume) || raw.originalVolume < 0 || raw.originalVolume > AD_SHARE_AUDIO_VOLUME_MAX) {
    issues.push('invalid_original_volume');
  }

  if (typeof raw.fitToVideo !== 'boolean') {
    issues.push('invalid_fit_to_video');
  }

  if (
    raw.playbackRate !== undefined &&
    (!isFiniteNumber(raw.playbackRate) ||
      raw.playbackRate < AD_SHARE_AUDIO_PLAYBACK_RATE_MIN ||
      raw.playbackRate > AD_SHARE_AUDIO_PLAYBACK_RATE_MAX)
  ) {
    issues.push('invalid_playback_rate');
  }

  return issues;
}

const SAFE_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;

export interface ValidateAdShareAudioSuggestionInput {
  briefId: unknown;
  baseVideoId: unknown;
  authorName?: unknown;
  note?: unknown;
  mimeType: unknown;
  durationSeconds: unknown;
  byteLength: unknown;
  edits: unknown;
}

/** Validates an incoming audio suggestion payload before persistence. */
export function validateAdShareAudioSuggestionInput(input: ValidateAdShareAudioSuggestionInput): string[] {
  const issues: string[] = [];

  if (typeof input.briefId !== 'string' || !SAFE_ID_PATTERN.test(input.briefId)) {
    issues.push('invalid_brief_id');
  }
  if (typeof input.baseVideoId !== 'string' || !SAFE_ID_PATTERN.test(input.baseVideoId)) {
    issues.push('invalid_base_video_id');
  }

  if (input.authorName !== undefined && input.authorName !== null) {
    if (typeof input.authorName !== 'string') {
      issues.push('invalid_author_name');
    } else if (input.authorName.trim().length > AD_SHARE_AUDIO_AUTHOR_MAX) {
      issues.push('author_too_long');
    }
  }

  if (input.note !== undefined && input.note !== null) {
    if (typeof input.note !== 'string') {
      issues.push('invalid_note');
    } else if (input.note.trim().length > AD_SHARE_AUDIO_NOTE_MAX) {
      issues.push('note_too_long');
    }
  }

  if (!isAllowedAdShareAudioMimeType(input.mimeType)) {
    issues.push('invalid_mime_type');
  }

  if (
    !isFiniteNumber(input.durationSeconds) ||
    input.durationSeconds <= 0 ||
    input.durationSeconds > AD_SHARE_AUDIO_MAX_DURATION_SEC
  ) {
    issues.push('invalid_duration');
  }

  if (
    !isFiniteNumber(input.byteLength) ||
    !Number.isInteger(input.byteLength) ||
    input.byteLength <= 0 ||
    input.byteLength > AD_SHARE_AUDIO_MAX_BYTES
  ) {
    issues.push('invalid_byte_length');
  }

  issues.push(...validateAdShareAudioEdits(input.edits));
  return issues;
}
