import { AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS, AD_STUDIO_SITE_SCROLL_MAX_SECONDS } from '@growthos/shared';
import type { PlannedSegmentTiming, UnifiedNarrationPlacement } from './ffmpeg';

/**
 * Gemini 3.8 TTS documented inline pause tag placed between scene/screen lines in a single
 * whole-ad TTS call so one consistent voice speaks the entire ad cleanly with alignable boundaries.
 */
export const UNIFIED_NARRATION_PAUSE_TAG = '<long pause>';

const HEBREW_NIKUD_RE = /[\u0591-\u05C7]/g;
const MIN_SCROLL_ESTIMATE_SECONDS = AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS;
const WORDS_PER_SECOND = 2.7;
const SCROLL_PADDING_SECONDS = 0.5;

/** Builds one verbatim TTS script joining non-empty narration lines with `<long pause>`. */
export function buildUnifiedNarrationScript(segments: readonly { text: string }[]): string {
  const clean = segments.map((seg) => seg.text.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0]!;
  return clean.join(` ${UNIFIED_NARRATION_PAUSE_TAG} `);
}

/** Estimates an inside-product scrolling clip duration from its spoken line length without calling TTS. */
export function estimateScrollClipSeconds(voiceover: string | null | undefined): number {
  const plain = (voiceover ?? '').replace(HEBREW_NIKUD_RE, '').replace(/\s+/g, ' ').trim();
  if (!plain) return MIN_SCROLL_ESTIMATE_SECONDS;
  const words = plain.split(/\s+/).filter(Boolean).length;
  const estimated = Math.ceil(words / WORDS_PER_SECOND + SCROLL_PADDING_SECONDS);
  return Math.min(AD_STUDIO_SITE_SCROLL_MAX_SECONDS, Math.max(MIN_SCROLL_ESTIMATE_SECONDS, estimated));
}

export interface ParsedWavPcm16 {
  sampleRate: number;
  channels: number;
  samples: Int16Array;
  durationSeconds: number;
}

/** Parses an uncompressed 16-bit PCM RIFF WAV buffer into mono samples, or null for other formats. */
export function parseWavPcm16(wav: Buffer): ParsedWavPcm16 | null {
  if (wav.length < 44) return null;
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') return null;

  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let audioFormat = 0;
  let dataStart = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const chunkSize = wav.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    const available = Math.max(0, Math.min(chunkSize, wav.length - bodyStart));

    if (id === 'fmt ' && available >= 16) {
      audioFormat = wav.readUInt16LE(bodyStart);
      channels = wav.readUInt16LE(bodyStart + 2);
      sampleRate = wav.readUInt32LE(bodyStart + 4);
      bitsPerSample = wav.readUInt16LE(bodyStart + 14);
    } else if (id === 'data' && dataStart < 0) {
      dataStart = bodyStart;
      dataSize = available;
    }

    const padded = chunkSize + (chunkSize % 2);
    offset = bodyStart + padded;
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || sampleRate <= 0 || channels <= 0 || dataStart < 0) {
    return null;
  }

  const frameBytes = channels * 2;
  const frameCount = Math.floor(dataSize / frameBytes);
  if (frameCount <= 0) return null;

  const mono = new Int16Array(frameCount);
  if (channels === 1) {
    for (let i = 0; i < frameCount; i += 1) {
      mono[i] = wav.readInt16LE(dataStart + i * 2);
    }
  } else {
    for (let i = 0; i < frameCount; i += 1) {
      let sum = 0;
      const frameBase = dataStart + i * frameBytes;
      for (let c = 0; c < channels; c += 1) {
        sum += wav.readInt16LE(frameBase + c * 2);
      }
      mono[i] = Math.round(sum / channels);
    }
  }

  return {
    sampleRate,
    channels,
    samples: mono,
    durationSeconds: round3(frameCount / sampleRate),
  };
}

export interface UnifiedAudioSlice {
  startSeconds: number;
  endSeconds: number;
}

export interface UnifiedNarrationSegmentation {
  mode: 'segmented' | 'continuous';
  totalAudioSeconds: number | null;
  slices: UnifiedAudioSlice[];
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function textWeights(texts: readonly string[]): number[] {
  return texts.map((text) => {
    const clean = text.replace(HEBREW_NIKUD_RE, '').replace(/\s+/g, '').trim();
    return Math.max(1, clean.length);
  });
}

interface SilenceGap {
  midpoint: number;
  duration: number;
}

function collectSilenceGaps(
  rms: readonly number[],
  threshold: number,
  firstActive: number,
  lastActive: number,
  hop: number,
  frameSize: number,
  sampleRate: number,
  minPauseSeconds: number,
): SilenceGap[] {
  const gaps: SilenceGap[] = [];
  let runStart = -1;
  for (let i = firstActive + 1; i < lastActive; i += 1) {
    if (rms[i]! < threshold) {
      if (runStart < 0) runStart = i;
    } else if (runStart >= 0) {
      const runEnd = i - 1;
      const startSec = (runStart * hop) / sampleRate;
      const endSec = (runEnd * hop + frameSize) / sampleRate;
      const duration = endSec - startSec;
      if (duration >= minPauseSeconds) {
        gaps.push({ midpoint: (startSec + endSec) / 2, duration });
      }
      runStart = -1;
    }
  }
  return gaps;
}

function selectBoundaryIndices(gaps: readonly SilenceGap[], targetTimes: readonly number[]): number[] | null {
  const m = gaps.length;
  const k = targetTimes.length;
  if (m < k || k === 0) return null;

  // dp[i][j] = min cost choosing i+1 boundaries ending with gap j
  const dp: number[][] = Array.from({ length: k }, () => Array(m).fill(Number.POSITIVE_INFINITY));
  const prev: number[][] = Array.from({ length: k }, () => Array(m).fill(-1));

  const edgeCost = (gap: SilenceGap, target: number): number => {
    const diff = gap.midpoint - target;
    // Slight preference for wider pause valleys when two gaps sit near the expected boundary.
    return diff * diff - Math.min(gap.duration, 1.5) * 0.004;
  };

  for (let j = 0; j < m; j += 1) {
    dp[0]![j] = edgeCost(gaps[j]!, targetTimes[0]!);
  }

  for (let i = 1; i < k; i += 1) {
    for (let j = i; j < m; j += 1) {
      let bestPrev = -1;
      let bestCost = Number.POSITIVE_INFINITY;
      for (let p = i - 1; p < j; p += 1) {
        if (dp[i - 1]![p]! < bestCost) {
          bestCost = dp[i - 1]![p]!;
          bestPrev = p;
        }
      }
      if (bestPrev >= 0) {
        dp[i]![j] = bestCost + edgeCost(gaps[j]!, targetTimes[i]!);
        prev[i]![j] = bestPrev;
      }
    }
  }

  let lastIdx = -1;
  let minFinal = Number.POSITIVE_INFINITY;
  for (let j = k - 1; j < m; j += 1) {
    if (dp[k - 1]![j]! < minFinal) {
      minFinal = dp[k - 1]![j]!;
      lastIdx = j;
    }
  }
  if (lastIdx < 0) return null;

  const chosen = new Array<number>(k);
  let cur = lastIdx;
  for (let i = k - 1; i >= 0; i -= 1) {
    chosen[i] = cur;
    cur = prev[i]![cur]!;
  }
  return chosen;
}

/**
 * Splits a single-call whole-ad PCM WAV into per-segment audio slices using `<long pause>` silence
 * valleys aligned via dynamic programming to text weights; falls back to `mode: 'continuous'`
 * whenever pauses cannot be separated cleanly so words are never clipped mid-syllable.
 */
export function detectUnifiedNarrationSegments(wav: Buffer, spokenTexts: readonly string[]): UnifiedNarrationSegmentation {
  const parsed = parseWavPcm16(wav);
  if (!parsed) {
    return { mode: 'continuous', totalAudioSeconds: null, slices: [] };
  }
  const { sampleRate, samples, durationSeconds } = parsed;
  if (spokenTexts.length === 0) {
    return { mode: 'continuous', totalAudioSeconds: durationSeconds, slices: [] };
  }

  const frameSize = Math.max(1, Math.round(sampleRate * 0.02));
  const hop = Math.max(1, Math.round(sampleRate * 0.01));
  if (samples.length < frameSize) {
    return { mode: 'continuous', totalAudioSeconds: durationSeconds, slices: [] };
  }

  const rms: number[] = [];
  let peak = 0;
  for (let start = 0; start + frameSize <= samples.length; start += hop) {
    let sumSq = 0;
    for (let i = 0; i < frameSize; i += 1) {
      const v = samples[start + i]! / 32768;
      sumSq += v * v;
    }
    const level = Math.sqrt(sumSq / frameSize);
    rms.push(level);
    if (level > peak) peak = level;
  }

  const threshold = Math.max(0.012, peak * 0.04);
  let firstActive = -1;
  let lastActive = -1;
  for (let i = 0; i < rms.length; i += 1) {
    if (rms[i]! >= threshold) {
      if (firstActive < 0) firstActive = i;
      lastActive = i;
    }
  }
  if (peak <= 0 || firstActive < 0 || lastActive < firstActive) {
    return { mode: 'continuous', totalAudioSeconds: durationSeconds, slices: [] };
  }

  const speechStart = Math.max(0, round3((firstActive * hop) / sampleRate - 0.04));
  const speechEnd = Math.min(durationSeconds, round3((lastActive * hop + frameSize) / sampleRate + 0.06));
  const speechSpan = speechEnd - speechStart;
  if (speechSpan <= 0.1) {
    return { mode: 'continuous', totalAudioSeconds: durationSeconds, slices: [] };
  }

  if (spokenTexts.length === 1) {
    return {
      mode: 'segmented',
      totalAudioSeconds: durationSeconds,
      slices: [{ startSeconds: speechStart, endSeconds: speechEnd }],
    };
  }

  const weights = textWeights(spokenTexts);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const targetTimes: number[] = [];
  let running = 0;
  for (let i = 0; i < weights.length - 1; i += 1) {
    running += weights[i]!;
    targetTimes.push(speechStart + (running / totalWeight) * speechSpan);
  }

  const primaryGaps = collectSilenceGaps(rms, threshold, firstActive, lastActive, hop, frameSize, sampleRate, 0.22);
  const gaps =
    primaryGaps.length >= targetTimes.length
      ? primaryGaps
      : collectSilenceGaps(rms, threshold, firstActive, lastActive, hop, frameSize, sampleRate, 0.14);

  const chosen = selectBoundaryIndices(gaps, targetTimes);
  if (!chosen) {
    return { mode: 'continuous', totalAudioSeconds: durationSeconds, slices: [] };
  }

  const boundaries = [speechStart, ...chosen.map((idx) => round3(gaps[idx]!.midpoint)), speechEnd];
  const slices: UnifiedAudioSlice[] = [];
  for (let i = 0; i < spokenTexts.length; i += 1) {
    const rawStart = boundaries[i]!;
    const rawEnd = boundaries[i + 1]!;
    const rawDur = rawEnd - rawStart;
    const expected = speechSpan * (weights[i]! / totalWeight);
    if (rawDur < Math.max(0.35, expected * 0.3) || rawDur > Math.max(2.5, expected * 2.8)) {
      return { mode: 'continuous', totalAudioSeconds: durationSeconds, slices: [] };
    }
    const startFrame = Math.max(0, Math.floor((rawStart * sampleRate) / hop));
    const endFrame = Math.min(rms.length - 1, Math.ceil((rawEnd * sampleRate) / hop));
    let activeFirst = -1;
    let activeLast = -1;
    for (let f = startFrame; f <= endFrame; f += 1) {
      if (rms[f]! >= threshold) {
        if (activeFirst < 0) activeFirst = f;
        activeLast = f;
      }
    }
    let startSeconds = rawStart;
    let endSeconds = rawEnd;
    if (activeFirst >= 0 && activeLast >= activeFirst) {
      const tightStart = Math.max(rawStart, round3((activeFirst * hop) / sampleRate - 0.03));
      const tightEnd = Math.min(rawEnd, round3((activeLast * hop + frameSize) / sampleRate + 0.05));
      if (tightEnd - tightStart >= 0.25) {
        startSeconds = tightStart;
        endSeconds = tightEnd;
      }
    }
    slices.push({ startSeconds, endSeconds });
  }

  return { mode: 'segmented', totalAudioSeconds: durationSeconds, slices };
}

/** Maps unified narration audio onto the assembled timeline without stepping on on-screen speakers. */
export function buildUnifiedPlacements(params: {
  timeline: readonly PlannedSegmentTiming[];
  voiceoverIndices: readonly number[];
  segmentation: UnifiedNarrationSegmentation;
  fallbackAudioSeconds: number;
  hasNonVoiceoverAudio: boolean;
  spokenTexts: readonly string[];
  /** When true (e.g. Gemini Live continuous stream without `<long pause>` markers), keep whole-ad continuous playback when all segments are muted voice-over. */
  continuousOnly?: boolean;
}): UnifiedNarrationPlacement[] {
  const { timeline, voiceoverIndices, segmentation, fallbackAudioSeconds, hasNonVoiceoverAudio, spokenTexts, continuousOnly } = params;
  if (voiceoverIndices.length === 0 || timeline.length === 0) return [];

  if (!(continuousOnly && !hasNonVoiceoverAudio) && segmentation.mode === 'segmented' && segmentation.slices.length === voiceoverIndices.length) {
    return voiceoverIndices.map((segIdx, k) => {
      const slot = timeline[segIdx]!;
      const slice = segmentation.slices[k]!;
      return {
        audioStart: slice.startSeconds,
        audioEnd: slice.endSeconds,
        timelineStart: slot.startSeconds,
        slotSeconds: slot.slotSeconds,
      };
    });
  }

  const totalAudio = Math.max(0.1, segmentation.totalAudioSeconds ?? fallbackAudioSeconds);
  const firstSlot = timeline[voiceoverIndices[0]!]!;
  if (!hasNonVoiceoverAudio) {
    const totalVideoEnd = timeline[timeline.length - 1]!.endSeconds;
    return [
      {
        audioStart: 0,
        audioEnd: totalAudio,
        timelineStart: firstSlot.startSeconds,
        slotSeconds: Math.max(0.5, totalVideoEnd - firstSlot.startSeconds),
      },
    ];
  }

  const weights = textWeights(spokenTexts);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let audioCursor = 0;
  return voiceoverIndices.map((segIdx, k) => {
    const slot = timeline[segIdx]!;
    const share = (weights[k]! / totalWeight) * totalAudio;
    const audioStart = round3(audioCursor);
    const audioEnd = k === voiceoverIndices.length - 1 ? round3(totalAudio) : round3(audioCursor + share);
    audioCursor += share;
    return {
      audioStart,
      audioEnd,
      timelineStart: slot.startSeconds,
      slotSeconds: slot.slotSeconds,
    };
  });
}
