import { describe, expect, it } from 'vitest';
import {
  AD_SHARE_AUDIO_AUTHOR_MAX,
  AD_SHARE_AUDIO_DECISION_ACTIONS,
  AD_SHARE_AUDIO_MAX_BYTES,
  AD_SHARE_AUDIO_MIX_MODES,
  AD_SHARE_AUDIO_NOTE_MAX,
  AD_SHARE_AUDIO_SUGGESTION_STATUSES,
  AD_SHARE_AUDIO_VOLUME_MAX,
  AD_SHARE_AUDIO_VOLUME_MIN,
  AD_STUDIO_VIDEO_SOURCES,
  defaultAdShareAudioEdits,
  isAdShareAudioDecisionAction,
  isAdShareAudioMixMode,
  isAdShareAudioSuggestionStatus,
  isAdStudioVideoSource,
  isAllowedAdShareAudioMimeType,
  normalizeAudioMimeType,
  sanitizeAdShareAudioEdits,
  validateAdShareAudioEdits,
  validateAdShareAudioSuggestionInput,
} from './audio-suggestions';

describe('ad-studio audio suggestions domain helpers', () => {
  it('exposes type guards for mix modes, statuses, decision actions, and video sources', () => {
    for (const mode of AD_SHARE_AUDIO_MIX_MODES) expect(isAdShareAudioMixMode(mode)).toBe(true);
    expect(isAdShareAudioMixMode('duck')).toBe(false);

    for (const status of AD_SHARE_AUDIO_SUGGESTION_STATUSES) expect(isAdShareAudioSuggestionStatus(status)).toBe(true);
    expect(isAdShareAudioSuggestionStatus('archived')).toBe(false);

    for (const action of AD_SHARE_AUDIO_DECISION_ACTIONS) expect(isAdShareAudioDecisionAction(action)).toBe(true);
    expect(isAdShareAudioDecisionAction('delete')).toBe(false);

    for (const source of AD_STUDIO_VIDEO_SOURCES) expect(isAdStudioVideoSource(source)).toBe(true);
    expect(isAdStudioVideoSource('manual')).toBe(false);
  });

  it('provides valid defaults and sanitizes out-of-range edit values', () => {
    const defaults = defaultAdShareAudioEdits();
    expect(validateAdShareAudioEdits(defaults)).toEqual([]);
    expect(defaults).toEqual({
      trimStartSec: 0,
      trimEndSec: null,
      offsetSec: 0,
      volume: 1,
      mixMode: 'replace',
      originalVolume: 0.25,
      fitToVideo: false,
      playbackRate: 1,
    });

    const sanitized = sanitizeAdShareAudioEdits(
      {
        trimStartSec: -4,
        trimEndSec: 0,
        offsetSec: 99,
        volume: 10,
        mixMode: 'invalid',
        originalVolume: -1,
        fitToVideo: 'yes',
        playbackRate: 5,
      },
      15,
    );
    expect(sanitized).toEqual({
      trimStartSec: 0,
      trimEndSec: null,
      offsetSec: 15,
      volume: AD_SHARE_AUDIO_VOLUME_MAX,
      mixMode: 'replace',
      originalVolume: 0,
      fitToVideo: false,
      playbackRate: 2,
    });
    expect(validateAdShareAudioEdits(sanitized)).toEqual([]);

    const belowMin = sanitizeAdShareAudioEdits({ trimStartSec: 1.25, trimEndSec: 5.5, volume: 0.01, mixMode: 'mix', originalVolume: 0.5, fitToVideo: true, playbackRate: 0.1 });
    expect(belowMin.volume).toBe(AD_SHARE_AUDIO_VOLUME_MIN);
    expect(belowMin.playbackRate).toBe(0.5);
    expect(belowMin.trimEndSec).toBe(5.5);
    expect(belowMin.fitToVideo).toBe(true);
  });

  it('rejects invalid edit fields', () => {
    expect(validateAdShareAudioEdits(null)).toEqual(['invalid_edits']);
    expect(
      validateAdShareAudioEdits({
        trimStartSec: 5,
        trimEndSec: 3,
        offsetSec: -1,
        volume: 0.1,
        mixMode: 'bad',
        originalVolume: 3,
        fitToVideo: 'nope',
        playbackRate: 3,
      }),
    ).toEqual([
      'invalid_trim_end',
      'invalid_offset',
      'invalid_volume',
      'invalid_mix_mode',
      'invalid_original_volume',
      'invalid_fit_to_video',
      'invalid_playback_rate',
    ]);
  });

  it('validates audio mime types including codec suffixes and suggestion payloads', () => {
    expect(normalizeAudioMimeType('Audio/WebM; codecs=opus')).toBe('audio/webm');
    expect(isAllowedAdShareAudioMimeType('audio/webm;codecs=opus')).toBe(true);
    expect(isAllowedAdShareAudioMimeType('audio/mp4')).toBe(true);
    expect(isAllowedAdShareAudioMimeType('video/mp4')).toBe(false);

    expect(
      validateAdShareAudioSuggestionInput({
        briefId: 'brief_1',
        baseVideoId: 'vid_1',
        authorName: 'Dana',
        note: 'Warmer read',
        mimeType: 'audio/webm;codecs=opus',
        durationSeconds: 12.4,
        byteLength: 500_000,
        edits: defaultAdShareAudioEdits(),
      }),
    ).toEqual([]);

    expect(
      validateAdShareAudioSuggestionInput({
        briefId: 'bad/id',
        baseVideoId: '',
        authorName: 'a'.repeat(AD_SHARE_AUDIO_AUTHOR_MAX + 1),
        note: 'n'.repeat(AD_SHARE_AUDIO_NOTE_MAX + 1),
        mimeType: 'application/octet-stream',
        durationSeconds: 0,
        byteLength: AD_SHARE_AUDIO_MAX_BYTES + 1,
        edits: defaultAdShareAudioEdits(),
      }),
    ).toEqual([
      'invalid_brief_id',
      'invalid_base_video_id',
      'author_too_long',
      'note_too_long',
      'invalid_mime_type',
      'invalid_duration',
      'invalid_byte_length',
    ]);
  });
});
