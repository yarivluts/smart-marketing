import { z } from 'zod/v4';
import {
  AdStudioQuotaExceededError,
  assertAdStudioQuota,
  claimAdStudioClipQa,
  recordAdStudioClipQa,
  recordAdStudioUsage,
  type AdStudioClipModel,
  type AdStudioClipQaIssue,
} from '@growthos/firebase-orm-models';
import type { AdStudioReferenceUse, AdStudioScene } from '@growthos/shared';
import { AdStudioProviderError, type AdStudioMediaInput, type AdStudioReviewer } from './llm';
import { readAdStudioObject, type AdStudioMediaStorage } from './media-storage';

/**
 * The AI quality check of a rendered clip. Video models make mistakes that are embarrassing in an
 * ad - a stuttered or wrong word, a grammar slip, gibberish letters on a screen, a melted hand - so
 * before a clip is used, Gemini watches it: it writes down what is actually said, compares that with
 * the scene's narration, and looks for visual defects. A major problem marks the clip `issues`; the
 * autopilot then re-renders the scene (up to the project's retry count) and the Review step shows the
 * findings next to the scene.
 */

/** Clips are short (3-10 s); anything bigger than this is not a clip and is not sent. */
const MAX_CLIP_BYTES = 40 * 1024 * 1024;
const MAX_ISSUES = 12;
/**
 * Frames per second the reviewer watches a clip at. Gemini samples video at 1 fps by default, which
 * can miss a mouth moving for a word or two; at 5 fps a 10-second clip is 50 frames - still cheap -
 * and a live check of the talking prod clip at this rate caught the mother talking under the narration.
 */
export const AD_STUDIO_QA_VIDEO_FPS = 5;

const QaIssueSchema = z.object({
  kind: z.enum(['audio', 'visual']),
  severity: z.enum(['major', 'minor']),
  detail: z.string(),
  atSeconds: z.number().nullable(),
});

export const AdStudioClipQaSchema = z.object({
  transcript: z.string(),
  issues: z.array(QaIssueSchema),
});

const LANGUAGE_NAMES: Record<string, string> = { he: 'Hebrew', en: 'English', ar: 'Arabic', ru: 'Russian', fr: 'French', es: 'Spanish', de: 'German' };

/** A reference image the clip is checked against (KAN-243). */
export interface AdStudioQaReference {
  use: AdStudioReferenceUse;
  label: string;
  description: string;
}

function referenceRule(reference: AdStudioQaReference, index: number): string {
  const name = `Reference image ${index + 1} (${reference.label}${reference.description ? `: ${reference.description}` : ''})`;
  switch (reference.use) {
    case 'screen':
      return `${name} is the real product screen. Any device screen in the clip must show it: a different, invented or redrawn interface, or its words garbled, is a major visual problem; small text too small to read is fine.`;
    case 'first_frame':
      return `${name} is the opening frame. The clip should start on it; starting on something clearly different is a major visual problem.`;
    case 'subject':
    default:
      return `${name} shows how this subject must look. Showing it clearly different is a major visual problem.`;
  }
}

export function buildClipQaPrompt(
  scene: Pick<AdStudioScene, 'visualPrompt' | 'voiceover' | 'pronunciation' | 'delivery' | 'speaker'>,
  language: string,
  references: readonly AdStudioQaReference[] = [],
): { system: string; user: string } {
  const languageName = LANGUAGE_NAMES[language.toLowerCase()] ?? language;
  const narration = scene.voiceover.trim();
  const pronunciation = narration ? (scene.pronunciation ?? '').trim() : '';
  // Lip sync only matters when someone speaks on camera; with a narrator, a closed mouth is correct.
  const onCamera = Boolean(narration) && scene.delivery === 'on_screen';
  // A voice-over: the people in the shot must not look like they are talking (see buildScenePrompt).
  const voiceOver = Boolean(narration) && !onCamera;
  return {
    system: [
      'You check short AI-generated video clips for a video ad before a person sees them. Be strict about anything that would embarrass the brand in an ad, and never invent a problem you did not see or hear.',
      `Write every issue detail in ${languageName}, for the people making this ad - never in another language.`,
    ].join('\n'),
    user: [
      `Language of the ad: ${languageName}.`,
      narration
        ? onCamera
          ? `Intended narration, word for word: "${narration}"`
          : `This visual clip is silent during generation (the voice-over narrator is added separately when assembling the final video). Intended future voice-over for visual timing context only: "${narration}"`
        : 'Intended narration: none (no one should speak).',
      narration
        ? scene.delivery === 'on_screen'
          ? `Who speaks: ${scene.speaker?.trim() || 'the person in the shot'}, on camera. Their lips must move in sync with the words; lips out of sync, a different person speaking, or the words coming from an unseen narrator are major problems.`
          : 'Who speaks: nobody should speak or voice words in this visual clip yet (the off-screen voice-over is mixed at assembly). Everyone in the shot must stay silent: closed or still mouths are correct. Watch every mouth frame by frame - anyone in the shot visibly talking, mouthing words or moving their lips as if speaking, at any moment, is a major visual problem (the narrator is not them, so it looks dubbed). Smiling, laughing silently or a mouth briefly opening without forming words is fine.'
        : null,
      onCamera && pronunciation ? `Pronunciation guide (the same words with vowel marks, numbers written out): "${pronunciation}". Judge the pronunciation against this guide.` : null,
      `Intended picture: ${scene.visualPrompt}`,
      ...(references.length ? [`After the video come ${references.length} reference image(s) the clip was made from:`, ...references.map(referenceRule)] : []),
      '',
      '1) transcript: write exactly what is spoken in the clip, in the language spoken (empty if nothing is said).',
      `2) issues: every problem, each with kind (audio or visual), severity, a short detail a person can act on, and atSeconds when you can tell. Write each detail in ${languageName}, the language of the people making this ad.`,
      onCamera
        ? 'Major audio problems: a missing, extra or different word compared with the intended narration; a word mispronounced so that a native speaker would notice; a stutter or a cut-off word; a grammar error (for example the wrong gender of a number); speech in another language.'
        : voiceOver
          ? 'Major audio problems: any audible speech, voice-over, talking, or spoken words in the clip (this visual shot must contain no speech). Do NOT flag silence or missing narration as a problem.'
          : 'Major audio problems: any unexpected speech or voices when no narration is intended.',
      'Minor audio problems: odd pacing or intonation, music too loud.',
      `Major visual problems: letters, words or numbers drawn in the picture that are gibberish or misspelled; a deformed face, hand or body (extra or missing fingers, melting features); objects that morph or appear from nowhere${onCamera ? '; a speaking mouth clearly out of sync with the narration' : voiceOver ? '; anyone in the shot talking or mouthing words' : ''}.`,
      onCamera ? null : voiceOver ? 'Do not report lip sync or a closed mouth: no one in the shot should be speaking at all.' : 'Do not report lip sync or a closed mouth: the narration is not spoken by anyone in the shot.',
      'Minor visual problems: slight blur, small background artifacts, a small continuity slip.',
      'If you find nothing, return an empty issues list.',
    ]
      .filter((line): line is string => line !== null)
      .join('\n'),
  };
}

export interface CheckAdStudioClipParams {
  clip: AdStudioClipModel;
  /** The scene the clip renders, as it reads now; null when the scene was deleted (the check is then skipped). */
  scene: Pick<AdStudioScene, 'visualPrompt' | 'voiceover' | 'pronunciation' | 'delivery' | 'speaker'> | null;
  /** The images the scene was rendered with, in order; the reviewer compares the clip with them. */
  references?: readonly (AdStudioQaReference & { image: AdStudioMediaInput })[];
  language: string;
  reviewer: AdStudioReviewer | null;
  storage: AdStudioMediaStorage;
  /** The project's setting: off records the clip as skipped. */
  enabled: boolean;
  now?: Date;
}

/**
 * Checks one ready clip and records the verdict on it. Returns the clip as stored afterwards, or the
 * clip unchanged when another caller holds the check. Never throws for a provider or storage failure:
 * the verdict is then `error`, so nothing waits on a check that cannot run.
 */
export async function checkAdStudioClip(params: CheckAdStudioClipParams): Promise<AdStudioClipModel> {
  const { clip } = params;
  const now = params.now ?? new Date();
  const token = await claimAdStudioClipQa(clip, now);
  if (!token) return clip;
  const skip = () => recordAdStudioClipQa(clip, { status: 'skipped', issues: [], transcript: null, model: null }, now);
  if (!params.enabled || !params.reviewer || !params.scene || !clip.gcs_path) return skip();
  try {
    await assertAdStudioQuota({ organizationId: clip.organization_id, projectId: clip.project_id, kind: 'video_qa', units: 1, now });
  } catch (error) {
    if (error instanceof AdStudioQuotaExceededError) return skip();
    throw error;
  }
  const reviewer = params.reviewer;
  const usage = (outcome: 'succeeded' | 'failed', failureReason?: string) =>
    recordAdStudioUsage({
      organizationId: clip.organization_id,
      projectId: clip.project_id,
      kind: 'video_qa',
      provider: reviewer.provider,
      model: reviewer.model,
      units: 1,
      briefId: clip.brief_id,
      actorId: clip.requested_by,
      outcome,
      ...(failureReason ? { failureReason } : {}),
      now,
    });
  try {
    const bytes = await readAdStudioObject(params.storage, clip.gcs_path, MAX_CLIP_BYTES);
    const references = params.references ?? [];
    const review = await reviewer.reviewJson({
      ...buildClipQaPrompt(params.scene, params.language, references),
      schema: AdStudioClipQaSchema,
      media: [{ mimeType: 'video/mp4', data: bytes, fps: AD_STUDIO_QA_VIDEO_FPS }, ...references.map((reference) => reference.image)],
    });
    await usage('succeeded');
    const issues: AdStudioClipQaIssue[] = review.issues.slice(0, MAX_ISSUES).map((issue) => ({
      kind: issue.kind,
      severity: issue.severity,
      detail: issue.detail.trim().slice(0, 300),
      at_seconds: typeof issue.atSeconds === 'number' && Number.isFinite(issue.atSeconds) ? Math.max(0, Math.round(issue.atSeconds * 10) / 10) : null,
    }));
    return recordAdStudioClipQa(
      clip,
      { status: issues.some((issue) => issue.severity === 'major') ? 'issues' : 'passed', issues, transcript: review.transcript.trim().slice(0, 1000) || null, model: reviewer.model },
      now,
    );
  } catch (error) {
    const reason = error instanceof AdStudioProviderError ? error.code : 'error';
    await usage('failed', reason).catch(() => undefined);
    console.error('[ad-studio] clip quality check failed', { clipId: clip.id, reason, error: error instanceof Error ? error.message : String(error) });
    return recordAdStudioClipQa(clip, { status: 'error', issues: [], transcript: null, model: reviewer.model }, now);
  }
}
