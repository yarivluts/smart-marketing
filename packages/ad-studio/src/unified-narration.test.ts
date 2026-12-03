// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AD_STUDIO_SITE_SCROLL_MAX_SECONDS } from '@growthos/shared';
import { pcmToWav } from './tts';
import { plannedSegmentTimeline } from './ffmpeg';
import {
  buildUnifiedNarrationScript,
  buildUnifiedPlacements,
  detectUnifiedNarrationSegments,
  estimateScrollClipSeconds,
  parseWavPcm16,
  UNIFIED_NARRATION_PAUSE_TAG,
} from './unified-narration';

function synthesizePcmWav(segments: readonly { kind: 'tone' | 'silence'; seconds: number; amplitude?: number }[], sampleRate = 24_000, channels = 1): Buffer {
  const chunks: Buffer[] = [];
  for (const seg of segments) {
    const frames = Math.round(seg.seconds * sampleRate);
    const buf = Buffer.alloc(frames * channels * 2);
    if (seg.kind === 'tone') {
      const amp = Math.round(32_000 * (seg.amplitude ?? 0.4));
      for (let i = 0; i < frames; i += 1) {
        const val = Math.round(amp * Math.sin((2 * Math.PI * 300 * i) / sampleRate));
        for (let c = 0; c < channels; c += 1) {
          buf.writeInt16LE(val, (i * channels + c) * 2);
        }
      }
    }
    chunks.push(buf);
  }
  return pcmToWav(Buffer.concat(chunks), sampleRate, channels);
}

describe('unified narration helpers', () => {
  it('joins non-empty lines with <long pause> and estimates scroll durations from words without counting nikud', () => {
    expect(buildUnifiedNarrationScript([{ text: '  First   line ' }, { text: '   ' }, { text: 'Second line' }])).toBe(
      `First line ${UNIFIED_NARRATION_PAUSE_TAG} Second line`,
    );
    expect(buildUnifiedNarrationScript([{ text: 'Only one line' }])).toBe('Only one line');
    expect(buildUnifiedNarrationScript([{ text: '   ' }])).toBe('');

    expect(estimateScrollClipSeconds('')).toBe(4);
    expect(estimateScrollClipSeconds('\u05E9\u05C1\u05B8\u05DC\u05D5\u05B9\u05DD')).toBe(4);
    expect(estimateScrollClipSeconds('word '.repeat(20))).toBe(8);
    expect(estimateScrollClipSeconds('word '.repeat(30))).toBe(AD_STUDIO_SITE_SCROLL_MAX_SECONDS);
  });

  it('parses mono and stereo PCM16 WAV files and ignores invalid buffers safely', () => {
    expect(parseWavPcm16(Buffer.from('not-a-wav'))).toBeNull();
    const stereo = synthesizePcmWav([{ kind: 'tone', seconds: 0.5, amplitude: 0.5 }], 24_000, 2);
    const parsed = parseWavPcm16(stereo);
    expect(parsed).toMatchObject({ sampleRate: 24_000, channels: 2, durationSeconds: 0.5 });
    expect(parsed?.samples.length).toBe(12_000);
  });

  it('splits multi-segment TTS audio along genuine pause valleys aligned to text lengths', () => {
    const wav = synthesizePcmWav([
      { kind: 'silence', seconds: 0.15 },
      { kind: 'tone', seconds: 1.6 },
      { kind: 'silence', seconds: 0.5 },
      { kind: 'tone', seconds: 2.2 },
      { kind: 'silence', seconds: 0.55 },
      { kind: 'tone', seconds: 1.8 },
      { kind: 'silence', seconds: 0.2 },
    ]);

    const result = detectUnifiedNarrationSegments(wav, [
      'A'.repeat(16),
      'B'.repeat(22),
      'C'.repeat(18),
    ]);

    expect(result.mode).toBe('segmented');
    expect(result.slices).toHaveLength(3);
    expect(result.slices[0]!.startSeconds).toBeLessThan(0.2);
    expect(result.slices[0]!.endSeconds).toBeGreaterThan(1.75);
    expect(result.slices[0]!.endSeconds).toBeLessThan(1.9);
    // Tight valley trimming skips the dead ~0.5s pause between line 0 and line 1.
    expect(result.slices[1]!.startSeconds).toBeGreaterThan(2.15);
    expect(result.slices[1]!.endSeconds).toBeGreaterThan(4.45);
    expect(result.slices[1]!.endSeconds).toBeLessThan(4.65);
    expect(result.slices[2]!.startSeconds).toBeGreaterThan(4.9);
    expect(result.slices[2]!.endSeconds).toBeGreaterThan(6.7);
  });

  it('ignores tiny mid-sentence breath gaps when locating genuine pause boundaries', () => {
    const wav = synthesizePcmWav([
      { kind: 'tone', seconds: 1.0 },
      { kind: 'silence', seconds: 0.06 }, // tiny breath inside line 1 -> ignored
      { kind: 'tone', seconds: 1.0 },
      { kind: 'silence', seconds: 0.5 }, // real boundary between line 1 & 2
      { kind: 'tone', seconds: 1.8 },
    ]);

    const result = detectUnifiedNarrationSegments(wav, ['First sentence here', 'Second sentence here']);
    expect(result.mode).toBe('segmented');
    expect(result.slices).toHaveLength(2);
    expect(result.slices[0]!.endSeconds).toBeGreaterThan(2.05);
    expect(result.slices[0]!.endSeconds).toBeLessThan(2.6);
  });

  it('falls back to continuous mode when no usable internal pauses exist', () => {
    const wav = synthesizePcmWav([{ kind: 'tone', seconds: 4.5 }]);
    const result = detectUnifiedNarrationSegments(wav, ['Line one', 'Line two', 'Line three']);
    expect(result.mode).toBe('continuous');
    expect(result.totalAudioSeconds).toBe(4.5);
    expect(result.slices).toEqual([]);
  });

  it('builds segmented placements, continuous whole-ad placement, and non-overlapping mixed placements', () => {
    const timeline = plannedSegmentTimeline([{ seconds: 5 }, { seconds: 4 }, { seconds: 6 }]);
    expect(timeline).toEqual([
      { index: 0, startSeconds: 0, durationSeconds: 5, endSeconds: 5, slotSeconds: 4.75 },
      { index: 1, startSeconds: 4.75, durationSeconds: 4, endSeconds: 8.75, slotSeconds: 3.75 },
      { index: 2, startSeconds: 8.5, durationSeconds: 6, endSeconds: 14.5, slotSeconds: 6 },
    ]);

    const continuousVo = buildUnifiedPlacements({
      timeline,
      voiceoverIndices: [0, 1, 2],
      segmentation: { mode: 'continuous', totalAudioSeconds: 11.2, slices: [] },
      fallbackAudioSeconds: 11.2,
      hasNonVoiceoverAudio: false,
      spokenTexts: ['One', 'Two', 'Three'],
    });
    expect(continuousVo).toEqual([{ audioStart: 0, audioEnd: 11.2, timelineStart: 0, slotSeconds: 14.5 }]);

    const mixedFallback = buildUnifiedPlacements({
      timeline,
      voiceoverIndices: [0, 2], // segment 1 is on_screen speaker -> must stay untouched
      segmentation: { mode: 'continuous', totalAudioSeconds: 8, slices: [] },
      fallbackAudioSeconds: 8,
      hasNonVoiceoverAudio: true,
      spokenTexts: ['AAAA', 'BBBB'],
    });
    expect(mixedFallback).toHaveLength(2);
    expect(mixedFallback[0]).toEqual({ audioStart: 0, audioEnd: 4, timelineStart: 0, slotSeconds: 4.75 });
    expect(mixedFallback[1]).toEqual({ audioStart: 4, audioEnd: 8, timelineStart: 8.5, slotSeconds: 6 });

    const liveContinuous = buildUnifiedPlacements({
      timeline,
      voiceoverIndices: [0, 1, 2],
      segmentation: {
        mode: 'segmented',
        totalAudioSeconds: 13.8,
        slices: [
          { startSeconds: 0.1, endSeconds: 4.5 },
          { startSeconds: 4.6, endSeconds: 8.9 },
          { startSeconds: 9.0, endSeconds: 13.6 },
        ],
      },
      fallbackAudioSeconds: 13.8,
      hasNonVoiceoverAudio: false,
      spokenTexts: ['One', 'Two', 'Three'],
      continuousOnly: true,
    });
    expect(liveContinuous).toEqual([{ audioStart: 0, audioEnd: 13.8, timelineStart: 0, slotSeconds: 14.5 }]);
  });
});
