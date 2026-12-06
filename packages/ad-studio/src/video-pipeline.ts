import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  AD_STUDIO_ASPECT_RATIO,
  AD_STUDIO_CLIP_TIMEOUT_MS,
  AD_STUDIO_MAX_SCENE_REFERENCES,
  AD_STUDIO_MAX_TOTAL_SECONDS,
  AD_STUDIO_REFERENCE_DESCRIPTION_MAX,
  AD_STUDIO_REFERENCE_LABEL_MAX,
  AD_STUDIO_VIDEO_BRAND_BANNER,
  AD_STUDIO_VIDEO_BRAND_BANNER_OPACITY,
  assemblyPlan,
  galleryLabelFromFileName,
  planDemoInserts,
  planSiteScrollInserts,
  buildSceneEditInstruction,
  buildScenePrompt,
  isDefaultVideoSettings,
  needsPronunciation,
  renderAllCost,
  sceneFingerprint,
  sceneVideoStates,
  voiceDescription,
  normalizeVideoSettings,
  languageName,
  narrationIsSeparate,
  spokenNarration,
  ttsNarrationStyle,
  ttsVoiceName,
  AD_STUDIO_DEFAULT_TTS_VOICE,
  type AdStudioGallerySourceRef,
  type AdStudioReferenceUse,
  type AdStudioScene,
  type AdStudioClipSummary,
  type AdStudioVideoContext,
  type AdStudioVideoSettings,
} from '@growthos/shared';
import {
  acquireAdStudioClipLease,
  AdStudioQuotaExceededError,
  assertAdStudioQuota,
  createAdStudioClip,
  createAdStudioVideo,
  getAdStudioBrief,
  getAdStudioDemoAccess,
  getLatestReadyAdStudioDemoRecording,
  getAdStudioSettings,
  chooseAdStudioClip,
  listAdStudioClips,
  listAdStudioVideos,
  markAdStudioClipFailed,
  markAdStudioClipReady,
  markAdStudioVideoFailed,
  markAdStudioVideoReady,
  recordAdStudioClipProgress,
  recordAdStudioUsage,
  releaseAdStudioClipLease,
  saveAdStudioScript,
  updateAdStudioClipFingerprint,
  type AdStudioBriefModel,
  type AdStudioClipModel,
  type AdStudioDemoRecordingModel,
  type AdStudioUsageKind,
  type AdStudioVideoModel,
  type KmsProvider,
} from '@growthos/firebase-orm-models';
import { adStudioRuntime, ensureOrm } from './runtime';
import { AdStudioProviderError, resolveAdStudioLlm, resolveAdStudioReviewer, type AdStudioLlm, type AdStudioProviderErrorCode, type AdStudioReviewer } from './llm';
import { saveAdStudioScriptWithPronunciation } from './vocalize';
import { checkAdStudioClip } from './qa';
import { addUploadedReference, loadSceneReferences, toAdStudioReferenceView } from './references';
import { englishForModel } from './translate';
import { resolveAdStudioOmni, type AdStudioOmni, type OmniInteraction } from './omni';
import { adStudioClipObjectPath, adStudioVideoObjectPath, resolveAdStudioMediaStorage, type AdStudioMediaStorage } from './media-storage';
import type { AdStudioClipView, AdStudioReferenceView, AdStudioVideoView } from './view';
import {
  AdStudioGalleryRequestError,
  addUploadedGalleryAsset,
  normalizeUploadedImage,
  normalizeVideoClipForScene,
  resolveGallerySource,
} from './gallery';
import {
  assemblyFrame,
  concatClips,
  defaultFfmpegRunner,
  FfmpegUnavailableError,
  mixUnifiedNarration,
  plannedConcatSeconds,
  plannedSegmentTimeline,
  probeMedia,
  type FfmpegRunner,
} from './ffmpeg';
import {
  generateScrollPageNarrations,
  scanBriefSitePages,
  vocalizeLinesBestEffort,
} from './site-scroll';
import {
  buildUnifiedNarrationScript,
  buildUnifiedPlacements,
  detectUnifiedNarrationSegments,
  estimateScrollClipSeconds,
} from './unified-narration';
import { isGeminiLiveSpeechModel, resolveAdStudioTts, type AdStudioTts } from './tts';
import { brandStripLayer } from './ad-typography';
import { resolveAdBrandMark } from './brand';

/**
 * The Ad Studio's video pipeline (KAN-231): starting renders and edits, advancing them, and joining
 * the finished clips. There is no job queue in this app, so progress is poll-driven - the page calls
 * the status route every few seconds while anything is generating, and each call moves every
 * generating clip at most one step (interaction finished? file ready? copy it into the bucket).
 * Each step is safe to repeat and guarded by a short per-clip lease (see the clip service).
 */

/** A clip still generating after this is given up on (see AD_STUDIO_CLIP_TIMEOUT_MS). */
export const CLIP_TIMEOUT_MS = AD_STUDIO_CLIP_TIMEOUT_MS;
/** A start call that never recorded its interaction id within this has died with its request. */
const START_GRACE_MS = 5 * 60_000;
const LEASE_MS = 120_000;
/**
 * An assembly still marked running after this died with its request. Assembly runs inside the
 * request, and Cloud Run ends any request at 10 minutes (web-prod's timeout), so a video still
 * `assembling` past that will never finish; it was 15 minutes, with no poll to notice it at all.
 */
export const ASSEMBLY_TIMEOUT_MS = 10 * 60_000 + 30_000;

/** Why a video request cannot go ahead, as a code the UI translates. */
export type AdStudioVideoRequestCode = 'scene_not_found' | 'already_generating' | 'clip_not_editable' | 'invalid_instruction' | 'not_ready' | 'already_assembling';

export class AdStudioVideoRequestError extends Error {
  constructor(public readonly code: AdStudioVideoRequestCode) {
    super(`Ad Studio video request refused: ${code}`);
    this.name = 'AdStudioVideoRequestError';
  }
}

export type AdStudioAssemblyFailure = 'ffmpeg_unavailable' | 'ffmpeg_failed' | 'storage_error';

export class AdStudioAssemblyError extends Error {
  constructor(public readonly code: AdStudioAssemblyFailure, message: string) {
    super(message);
    this.name = 'AdStudioAssemblyError';
  }
}

export interface AdStudioVideoDeps {
  omni: AdStudioOmni;
  storage: AdStudioMediaStorage;
  runner: FfmpegRunner;
  /** Watches each ready clip for the AI quality check; absent or null skips the check. */
  reviewer?: AdStudioReviewer | null;
  /** The text model that vocalizes Hebrew narration before a render; absent or null renders it as written. */
  llm?: AdStudioLlm | null;
  /** The speech model that narrates voice-over scenes; absent or null fails a clip that needs narration. */
  tts?: AdStudioTts | null;
  now?: () => Date;
}

/** Media storage and ffmpeg always; the video and speech models only when GEMINI_API_KEY is configured. */
export function resolveAdStudioVideoDeps(env: NodeJS.ProcessEnv = process.env): {
  omni: AdStudioOmni | null;
  storage: AdStudioMediaStorage;
  runner: FfmpegRunner;
  reviewer: AdStudioReviewer | null;
  llm: AdStudioLlm | null;
  tts: AdStudioTts | null;
} {
  return {
    omni: resolveAdStudioOmni(env),
    storage: resolveAdStudioMediaStorage(env),
    runner: defaultFfmpegRunner(env),
    reviewer: resolveAdStudioReviewer(env),
    llm: resolveAdStudioLlm(env),
    tts: resolveAdStudioTts(env),
  };
}

/** What a clip's narrator says and how, for a voice-over scene; null when the clip speaks for itself or is silent. */
export function clipNarration(scene: Pick<AdStudioScene, 'voiceover' | 'pronunciation' | 'delivery'>, brief: Pick<AdStudioBriefModel, 'narrator_voice' | 'language'>): { text: string; voice: string; style: string } | null {
  if (!narrationIsSeparate(scene)) return null;
  // The vocalized line when there is one: the speech model reads nikud as written.
  return { text: spokenNarration(scene), voice: ttsVoiceName(brief.narrator_voice), style: ttsNarrationStyle(brief.narrator_voice, languageName(brief.language)) };
}

interface BriefContext {
  organizationId: string;
  projectId: string;
  briefId: string;
  actorId: string;
}

export type { AdStudioClipView, AdStudioVideoView };

const EDIT_SUFFIX = /\. Keep everything else the same\..*$/;

export function toAdStudioClipView(clip: AdStudioClipModel): AdStudioClipView {
  return {
    id: clip.id,
    sceneId: clip.scene_id,
    version: clip.version,
    kind: clip.kind,
    status: clip.status,
    failureReason: clip.failure_reason ?? null,
    sceneFingerprint: clip.scene_fingerprint,
    durationSeconds: clip.duration_seconds,
    parentClipId: clip.parent_clip_id ?? null,
    instruction: clip.kind === 'edit' ? clip.prompt.replace(EDIT_SUFFIX, '') : null,
    requestedOn: clip.requested_on,
    completedOn: clip.completed_on ?? null,
    chosen: clip.chosen === true,
    qa: clip.qa_status
      ? {
          status: clip.qa_status,
          issues: (clip.qa_issues ?? []).map((issue) => ({ kind: issue.kind, severity: issue.severity, detail: issue.detail, atSeconds: issue.at_seconds ?? null })),
          transcript: clip.qa_transcript ?? null,
          checkedOn: clip.qa_checked_on ?? null,
        }
      : null,
  };
}

export function toAdStudioVideoView(video: AdStudioVideoModel): AdStudioVideoView {
  return {
    id: video.id,
    status: video.status,
    failureReason: video.failure_reason ?? null,
    clipIds: [...video.clip_ids],
    durationSeconds: video.duration_seconds,
    requestedOn: video.requested_on,
    assembledOn: video.assembled_on ?? null,
    version: video.version ?? null,
    label: video.label ?? null,
    chosen: video.chosen ?? null,
    source: video.source ?? null,
    parentVideoId: video.parent_video_id ?? null,
    audioSuggestionId: video.audio_suggestion_id ?? null,
  };
}

function summary(clip: AdStudioClipModel): AdStudioClipSummary & { model: AdStudioClipModel } {
  return { id: clip.id, sceneId: clip.scene_id, version: clip.version, status: clip.status, sceneFingerprint: clip.scene_fingerprint, durationSeconds: clip.duration_seconds, chosen: clip.chosen === true, model: clip };
}

function videoContext(
  brief: Pick<AdStudioBriefModel, 'video_format' | 'language' | 'narrator_voice' | 'video_settings'> & {
    product_description?: string;
  },
): AdStudioVideoContext {
  return {
    format: brief.video_format,
    language: brief.language,
    productDescription: brief.product_description ?? '',
    voice: voiceDescription(brief.narrator_voice),
    settings: brief.video_settings ?? null,
  };
}

function clock(deps: Pick<AdStudioVideoDeps, 'now'>): Date {
  return deps.now ? deps.now() : new Date();
}

/** Provider failures that will not go away by polling again. */
const FINAL_PROVIDER_CODES: ReadonlySet<AdStudioProviderErrorCode> = new Set(['provider_billing', 'not_configured', 'refused', 'invalid_output']);
const FAILED_INTERACTION = new Set(['failed', 'cancelled', 'incomplete']);

/**
 * Stores a clip the video model finished and marks it ready. Voice-over clips stay silent until
 * `assembleBriefVideo` synthesizes one unified whole-ad narration recording and mixes it across the
 * assembled timeline so every screen shares a single voice. Storage errors are thrown for retry.
 */
async function finishClip(ctx: Omit<BriefContext, 'actorId'>, clip: AdStudioClipModel, video: Buffer, deps: Pick<AdStudioVideoDeps, 'storage' | 'now'>): Promise<void> {
  const objectPath = adStudioClipObjectPath({ ...ctx, clipId: clip.id });
  await deps.storage.upload(objectPath, video, 'video/mp4');
  await markAdStudioClipReady(clip, { gcsPath: objectPath, now: clock(deps) });
}

/** Applies what a start (or interaction poll) returned: failed, file known, inline video, or still running. */
async function applyInteraction(ctx: Omit<BriefContext, 'actorId'>, clip: AdStudioClipModel, interaction: OmniInteraction, deps: AdStudioVideoDeps): Promise<void> {
  if (interaction.error || FAILED_INTERACTION.has(interaction.status)) {
    await markAdStudioClipFailed(clip, interaction.error?.code ?? 'provider_error', clock(deps));
    return;
  }
  await recordAdStudioClipProgress(clip, { interactionId: interaction.id, fileName: interaction.video?.fileName ?? null });
  if (interaction.video?.inlineData) await finishClip(ctx, clip, interaction.video.inlineData, deps);
  else if (interaction.status === 'completed' && !interaction.video) await markAdStudioClipFailed(clip, 'invalid_output', clock(deps));
}

/** Starts one metered generation: quota first, a `generating` clip, the provider call, the usage row. */
async function startClip(
  ctx: BriefContext,
  deps: AdStudioVideoDeps,
  params: {
    kind: AdStudioUsageKind;
    sceneId: string;
    fingerprint: string;
    clipKind: 'render' | 'edit';
    parentClipId: string | null;
    prompt: string;
    aspectRatio: '9:16' | '16:9';
    resolution: string;
    durationSeconds: number;
    /** A voice-over to speak and lay on once the clip is made (see `clipNarration`). */
    narration: { text: string; voice: string; style: string } | null;
    call: () => Promise<OmniInteraction>;
  },
): Promise<AdStudioClipModel> {
  const now = clock(deps);
  await assertAdStudioQuota({ organizationId: ctx.organizationId, projectId: ctx.projectId, kind: params.kind, units: params.durationSeconds, now });
  const clip = await createAdStudioClip({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    sceneId: params.sceneId,
    sceneFingerprint: params.fingerprint,
    kind: params.clipKind,
    parentClipId: params.parentClipId,
    prompt: params.prompt,
    model: deps.omni.model,
    aspectRatio: params.aspectRatio,
    resolution: params.resolution,
    durationSeconds: params.durationSeconds,
    requestedBy: ctx.actorId,
    narration: params.narration,
    now,
  });
  const usage = {
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    kind: params.kind,
    provider: 'gemini',
    model: deps.omni.model,
    units: params.durationSeconds,
    briefId: ctx.briefId,
    actorId: ctx.actorId,
    now,
  };
  let interaction: OmniInteraction;
  try {
    interaction = await params.call();
  } catch (error) {
    const code = error instanceof AdStudioProviderError ? error.code : 'provider_error';
    await recordAdStudioUsage({ ...usage, outcome: 'failed', failureReason: code });
    await markAdStudioClipFailed(clip, code, clock(deps));
    throw error;
  }
  await recordAdStudioUsage({ ...usage, outcome: interaction.error ? 'failed' : 'succeeded', failureReason: interaction.error?.code ?? null });
  try {
    await applyInteraction(ctx, clip, interaction, deps);
  } catch (error) {
    // The generation is running and paid for; a storage hiccup here is retried by the next status poll.
    console.error('[ad-studio] recording a started clip failed; the status poll will retry', { clipId: clip.id, error: error instanceof Error ? error.message : String(error) });
  }
  return clip;
}

/**
 * Vocalizes the Hebrew narration of the given scenes that has no pronunciation yet, right before they
 * render, and returns the brief as saved. Scripts saved before pronunciations existed, or whose
 * vocalizing failed on save, still get nikud this way. Best effort: without a text model, or if the
 * call fails, the scenes render from the narration as written.
 */
async function vocalizeBeforeRender(brief: AdStudioBriefModel, sceneIds: ReadonlySet<string>, ctx: BriefContext, deps: Pick<AdStudioVideoDeps, 'llm' | 'now'>): Promise<AdStudioBriefModel> {
  if (!deps.llm || !brief.scenes.some((scene) => sceneIds.has(scene.id) && needsPronunciation(scene, brief.language))) return brief;
  try {
    return await saveAdStudioScriptWithPronunciation({
      organizationId: ctx.organizationId,
      projectId: ctx.projectId,
      briefId: ctx.briefId,
      scenes: brief.scenes,
      actorId: ctx.actorId,
      llm: deps.llm,
      generatedBy: brief.script_generated_by ?? null,
      onlySceneIds: sceneIds,
      now: deps.now?.(),
    });
  } catch (error) {
    console.warn('[ad-studio] vocalizing before a render failed; rendering the narration as written', { briefId: brief.id, error: error instanceof Error ? error.message : String(error) });
    return brief;
  }
}

function generatingFor(clips: readonly AdStudioClipModel[], sceneId: string): boolean {
  return clips.some((clip) => clip.scene_id === sceneId && clip.status === 'generating');
}

/** The ready clip an edit chains from: a version the person chose, else the newest ready one. */
function editableParentClip(clips: readonly AdStudioClipModel[], sceneId: string): AdStudioClipModel | null {
  const ready = clips
    .filter((clip) => clip.scene_id === sceneId && clip.status === 'ready' && Boolean(clip.interaction_id))
    .sort((a, b) => b.version - a.version);
  return ready.find((clip) => clip.chosen) ?? ready[0] ?? null;
}

/** Voice-over clips stay speechless through an edit and get their narration mixed back on afterwards. */
function clipEditNarration(parent: Pick<AdStudioClipModel, 'narration_text' | 'narration_voice' | 'narration_style'>): { text: string; voice: string; style: string } | null {
  return parent.narration_text?.trim()
    ? {
        text: parent.narration_text,
        voice: parent.narration_voice ?? AD_STUDIO_DEFAULT_TTS_VOICE,
        style: parent.narration_style ?? '',
      }
    : null;
}

function editClipFromParent(
  ctx: BriefContext & { sceneId: string; instruction: string; modelInstruction: string; generalInstructions?: string },
  brief: Pick<AdStudioBriefModel, 'video_format'>,
  parent: AdStudioClipModel,
  narration: { text: string; voice: string; style: string } | null,
  deps: AdStudioVideoDeps,
): Promise<AdStudioClipModel> {
  const speechless = narration !== null;
  const prompt = buildSceneEditInstruction(ctx.instruction, { speechless });
  const modelText = buildSceneEditInstruction(ctx.modelInstruction, {
    speechless,
    generalInstructions: ctx.generalInstructions,
  });
  const aspectRatio = AD_STUDIO_ASPECT_RATIO[brief.video_format];
  const previousInteractionId = parent.interaction_id as string;
  // An edit continues its clip, so it keeps that clip's resolution (720p for clips made before the setting).
  const resolution = parent.resolution ?? '720p';
  return startClip(ctx, deps, {
    kind: 'video_edit',
    sceneId: ctx.sceneId,
    fingerprint: parent.scene_fingerprint,
    clipKind: 'edit',
    parentClipId: parent.id,
    prompt,
    aspectRatio,
    resolution,
    durationSeconds: parent.duration_seconds,
    narration,
    call: () => deps.omni.startSceneEdit({ previousInteractionId, instruction: modelText, aspectRatio, resolution }),
  });
}

/** Translates any Hebrew text inside the ad's advanced video settings into English once before rendering. */
async function englishVideoSettingsForModel(
  settings: AdStudioVideoSettings | null | undefined,
  ctx: BriefContext & { llm?: AdStudioLlm | null; now?: Date },
): Promise<AdStudioVideoSettings | null> {
  const normalized = normalizeVideoSettings(settings);
  if (isDefaultVideoSettings(normalized)) return null;
  const [instructions, avoid, musicDescription] = await Promise.all([
    normalized.instructions ? englishForModel(normalized.instructions, ctx) : Promise.resolve(undefined),
    normalized.avoid ? englishForModel(normalized.avoid, ctx) : Promise.resolve(undefined),
    normalized.music === 'custom' && normalized.musicDescription
      ? englishForModel(normalized.musicDescription, ctx)
      : Promise.resolve(normalized.musicDescription),
  ]);
  return {
    ...normalized,
    ...(instructions ? { instructions } : {}),
    ...(avoid ? { avoid } : {}),
    ...(musicDescription ? { musicDescription } : {}),
  };
}

/** Renders one scene from its current script (units = the scene's seconds, kind `video_scene`). */
export async function startSceneRender(
  ctx: BriefContext & { sceneId: string },
  deps: AdStudioVideoDeps,
  pretranslatedSettings?: AdStudioVideoSettings | null,
): Promise<AdStudioClipModel> {
  await ensureOrm();
  let brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  if (!brief.scenes.some((candidate) => candidate.id === ctx.sceneId)) throw new AdStudioVideoRequestError('scene_not_found');
  const clips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  if (generatingFor(clips, ctx.sceneId)) throw new AdStudioVideoRequestError('already_generating');
  // Hebrew narration gets its nikud before the model speaks it (KAN-239).
  brief = await vocalizeBeforeRender(brief, new Set([ctx.sceneId]), ctx, deps);
  const scene = brief.scenes.find((candidate) => candidate.id === ctx.sceneId);
  if (!scene) throw new AdStudioVideoRequestError('scene_not_found');
  const context = videoContext(brief);
  // The scene's reference images (app screens, illustrations) go to the model with the prompt (KAN-243).
  const references = await loadSceneReferences(ctx, scene, deps.storage);
  // A shot or video setting described in Hebrew reaches the video model in English; the fingerprint keeps the words as written.
  const translateCtx = { ...ctx, llm: deps.llm, now: deps.now?.() };
  const [visualPrompt, promptSettings] = await Promise.all([
    englishForModel(scene.visualPrompt, translateCtx),
    pretranslatedSettings !== undefined
      ? Promise.resolve(pretranslatedSettings)
      : englishVideoSettingsForModel(brief.video_settings, translateCtx),
  ]);
  const prompt = buildScenePrompt({ ...scene, visualPrompt }, { ...context, settings: promptSettings }, references.map((reference) => reference.prompt));
  const images = references.map((reference) => reference.image);
  const aspectRatio = AD_STUDIO_ASPECT_RATIO[brief.video_format];
  const { resolution } = normalizeVideoSettings(brief.video_settings);
  return startClip(ctx, deps, {
    kind: 'video_scene',
    sceneId: scene.id,
    fingerprint: sceneFingerprint(scene, context),
    clipKind: 'render',
    parentClipId: null,
    prompt,
    aspectRatio,
    resolution,
    durationSeconds: scene.durationSeconds,
    // A voice-over is not in the prompt: the clip comes back speechless and the narrator is laid on.
    narration: clipNarration(scene, brief),
    call: () => deps.omni.startSceneGeneration({ prompt, aspectRatio, resolution, ...(images.length ? { images } : {}) }),
  });
}

/**
 * Edits the scene's chosen (or newest) ready clip by an instruction, chaining from its Gemini
 * interaction (kind `video_edit`, units = that clip's seconds). The edit belongs to the same
 * version of the scene as the clip it started from, so it inherits that clip's fingerprint.
 */
export async function startSceneEdit(ctx: BriefContext & { sceneId: string; instruction: string }, deps: AdStudioVideoDeps): Promise<AdStudioClipModel> {
  const instruction = ctx.instruction.trim();
  if (instruction.length === 0) throw new AdStudioVideoRequestError('invalid_instruction');
  await ensureOrm();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  if (!brief.scenes.some((candidate) => candidate.id === ctx.sceneId)) throw new AdStudioVideoRequestError('scene_not_found');
  const clips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  if (generatingFor(clips, ctx.sceneId)) throw new AdStudioVideoRequestError('already_generating');
  const parent = editableParentClip(clips, ctx.sceneId);
  if (!parent?.interaction_id) throw new AdStudioVideoRequestError('clip_not_editable');
  // The person's words are kept on the clip; the video model gets them (and any general instructions) in English.
  const translateCtx = { ...ctx, llm: deps.llm, now: deps.now?.() };
  const rawGeneral = brief.video_settings?.instructions?.trim();
  const [modelInstruction, generalInstructions] = await Promise.all([
    englishForModel(instruction, translateCtx),
    rawGeneral ? englishForModel(rawGeneral, translateCtx) : Promise.resolve(undefined),
  ]);
  return editClipFromParent({ ...ctx, instruction, modelInstruction, generalInstructions }, brief, parent, clipEditNarration(parent), deps);
}

/**
 * Applies one edit instruction across every scene with a ready clip and nothing in flight. Checks
 * the whole batch against the daily video-seconds and TTS quotas first so it either starts or is
 * refused as one, translates a non-English instruction once, and stops at the first provider failure.
 */
export async function startEditAll(ctx: BriefContext & { instruction: string }, deps: AdStudioVideoDeps): Promise<AdStudioClipModel[]> {
  const instruction = ctx.instruction.trim();
  if (instruction.length === 0) throw new AdStudioVideoRequestError('invalid_instruction');
  await ensureOrm();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const clips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  const targets = brief.scenes.flatMap((scene) => {
    if (generatingFor(clips, scene.id)) return [];
    const parent = editableParentClip(clips, scene.id);
    if (!parent?.interaction_id) return [];
    return [{ sceneId: scene.id, parent, narration: clipEditNarration(parent) }];
  });
  if (targets.length === 0) {
    if (brief.scenes.some((scene) => generatingFor(clips, scene.id))) {
      throw new AdStudioVideoRequestError('already_generating');
    }
    throw new AdStudioVideoRequestError('clip_not_editable');
  }
  const now = clock(deps);
  const totalSeconds = targets.reduce((sum, entry) => sum + entry.parent.duration_seconds, 0);
  await assertAdStudioQuota({ organizationId: ctx.organizationId, projectId: ctx.projectId, kind: 'video_edit', units: totalSeconds, now });
  // One translation call for the whole batch instead of one per scene.
  const translateCtx = { ...ctx, llm: deps.llm, now: deps.now?.() };
  const rawGeneral = brief.video_settings?.instructions?.trim();
  const [modelInstruction, generalInstructions] = await Promise.all([
    englishForModel(instruction, translateCtx),
    rawGeneral ? englishForModel(rawGeneral, translateCtx) : Promise.resolve(undefined),
  ]);
  const started: AdStudioClipModel[] = [];
  for (const target of targets) {
    started.push(
      await editClipFromParent(
        { ...ctx, sceneId: target.sceneId, instruction, modelInstruction, generalInstructions },
        brief,
        target.parent,
        target.narration,
        deps,
      ),
    );
  }
  return started;
}

/**
 * Renders every scene that has no usable clip and nothing in flight. The whole batch is checked
 * against the daily video limit first, so it either starts or is refused as one; it stops at the
 * first provider failure (a billing refusal would refuse every scene).
 */
export async function startRenderAll(ctx: BriefContext, deps: AdStudioVideoDeps): Promise<AdStudioClipModel[]> {
  await ensureOrm();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const clips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  const states = sceneVideoStates(brief.scenes, clips.map(summary), videoContext(brief));
  const cost = renderAllCost(states, brief.scenes);
  if (cost.sceneIds.length === 0) return [];
  await assertAdStudioQuota({ organizationId: ctx.organizationId, projectId: ctx.projectId, kind: 'video_scene', units: cost.seconds, now: clock(deps) });
  // One vocalizing call and one video-settings translation for every scene about to render, instead of one per scene.
  await vocalizeBeforeRender(brief, new Set(cost.sceneIds), ctx, deps);
  const promptSettings = await englishVideoSettingsForModel(brief.video_settings, { ...ctx, llm: deps.llm, now: deps.now?.() });
  const started: AdStudioClipModel[] = [];
  for (const sceneId of cost.sceneIds) started.push(await startSceneRender({ ...ctx, sceneId }, deps, promptSettings));
  return started;
}

/** Moves one generating clip at most one step. Never throws for a provider hiccup - the next poll retries. */
async function advanceClip(ctx: Omit<BriefContext, 'actorId'>, clip: AdStudioClipModel, deps: AdStudioVideoDeps): Promise<void> {
  const now = clock(deps);
  const age = now.getTime() - new Date(clip.requested_on).getTime();
  if (age > CLIP_TIMEOUT_MS) {
    await markAdStudioClipFailed(clip, 'timed_out', now);
    return;
  }
  const token = await acquireAdStudioClipLease(clip, { ttlMs: LEASE_MS, now });
  if (!token) return;
  try {
    if (!clip.interaction_id) {
      if (age > START_GRACE_MS) await markAdStudioClipFailed(clip, 'provider_error', now);
      return;
    }
    let fileName = clip.file_name ?? null;
    if (!fileName) {
      const interaction = await deps.omni.getInteraction(clip.interaction_id);
      await applyInteraction(ctx, clip, interaction, deps);
      fileName = interaction.video?.fileName ?? null;
      if (!fileName) return;
    }
    const file = await deps.omni.getFileState(fileName);
    if (file.state === 'PROCESSING') return;
    if (file.state === 'FAILED') {
      await markAdStudioClipFailed(clip, 'provider_error', clock(deps));
      return;
    }
    const bytes = await deps.omni.downloadFile(fileName);
    await finishClip(ctx, clip, bytes, deps);
  } catch (error) {
    if (error instanceof AdStudioProviderError && FINAL_PROVIDER_CODES.has(error.code)) {
      await markAdStudioClipFailed(clip, error.code, clock(deps));
      return;
    }
    // Rate limits, network errors and storage hiccups: leave it generating for the next poll; the
    // clip times out after CLIP_TIMEOUT_MS if the problem never clears.
    console.error('[ad-studio] advancing clip failed; will retry on the next poll', { clipId: clip.id, error: error instanceof Error ? error.message : String(error) });
  } finally {
    await releaseAdStudioClipLease(clip, token).catch(() => undefined);
  }
}

/**
 * The status poll: advances every generating clip of the brief one step, gives up on assemblies
 * that died with their request, and returns the brief's clips and videos as they now stand.
 */
export async function advanceBriefVideo(
  ctx: Omit<BriefContext, 'actorId'>,
  deps: Omit<AdStudioVideoDeps, 'omni'> & { omni: AdStudioOmni | null },
): Promise<{ clips: AdStudioClipView[]; videos: AdStudioVideoView[] }> {
  await ensureOrm();
  await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const clips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  const generating = clips.filter((clip) => clip.status === 'generating');
  const omni = deps.omni;
  if (omni) {
    await Promise.all(generating.map((clip) => advanceClip(ctx, clip, { ...deps, omni })));
    await checkNextClip(ctx, deps);
  }
  await failStaleWork(ctx, omni ? [] : generating, deps);
  return listBriefVideo(ctx);
}

/**
 * Gives up on work that died: an assembly still running past ASSEMBLY_TIMEOUT_MS, and - when there is
 * no video model to ask - a clip generating past CLIP_TIMEOUT_MS (with one, `advanceClip` does it).
 * Each is marked failed with `timed_out`, which the page shows with a try-again button.
 */
export async function failStaleWork(
  ctx: Omit<BriefContext, 'actorId'>,
  clipsWithoutModel: readonly AdStudioClipModel[],
  deps: Pick<AdStudioVideoDeps, 'now'>,
): Promise<number> {
  const now = clock(deps);
  const age = (iso: string) => now.getTime() - new Date(iso).getTime();
  const videos = await listAdStudioVideos(ctx.organizationId, ctx.projectId, ctx.briefId);
  const staleVideos = videos.filter((video) => video.status === 'assembling' && age(video.requested_on) > ASSEMBLY_TIMEOUT_MS);
  const staleClips = clipsWithoutModel.filter((clip) => clip.status === 'generating' && age(clip.requested_on) > CLIP_TIMEOUT_MS);
  await Promise.all([...staleVideos.map((video) => markAdStudioVideoFailed(video, 'timed_out', now)), ...staleClips.map((clip) => markAdStudioClipFailed(clip, 'timed_out', now))]);
  if (staleVideos.length || staleClips.length) {
    console.warn('[ad-studio] gave up on stuck video work', { briefId: ctx.briefId, videos: staleVideos.map((video) => video.id), clips: staleClips.map((clip) => clip.id) });
  }
  return staleVideos.length + staleClips.length;
}

/**
 * Runs the AI quality check on at most one ready clip per poll - the current clip of a scene that has
 * not been checked yet - so a poll stays short and the next poll picks up the next clip.
 */
async function checkNextClip(ctx: Omit<BriefContext, 'actorId'>, deps: Pick<AdStudioVideoDeps, 'storage' | 'reviewer' | 'now'>): Promise<void> {
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const clips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  const states = sceneVideoStates(brief.scenes, clips.map(summary), videoContext(brief));
  const next = states.map((state) => state.usable?.model).find((clip) => clip && clip.status === 'ready' && !clip.qa_status);
  if (!next) return;
  const scene = brief.scenes.find((entry) => entry.id === next.scene_id) ?? null;
  const settings = await getAdStudioSettings(ctx.organizationId, ctx.projectId);
  // Checked against the images it was rendered with; an image that cannot be read is left out, not fatal.
  const references = scene && settings.videoQa.enabled ? await loadSceneReferences(ctx, scene, deps.storage).catch(() => []) : [];
  await checkAdStudioClip({
    clip: next,
    scene,
    language: brief.language,
    reviewer: deps.reviewer ?? null,
    storage: deps.storage,
    enabled: settings.videoQa.enabled,
    references: references.map((reference) => ({ use: reference.use, label: reference.label, description: reference.prompt.description, image: reference.image })),
    now: clock(deps),
  });
}

/** Uses one ready version of a scene in the assembled video, over newer ones; returns the brief's clips and videos. */
export async function chooseBriefClip(ctx: Omit<BriefContext, 'actorId'> & { clipId: string }): Promise<{ clips: AdStudioClipView[]; videos: AdStudioVideoView[] }> {
  await ensureOrm();
  await chooseAdStudioClip(ctx.organizationId, ctx.projectId, ctx.briefId, ctx.clipId);
  return listBriefVideo(ctx);
}

/**
 * Keeps existing ready silent voice-over scene clips valid when only separate voiceover text,
 * Hebrew pronunciation, or narrator voice changes — because unified single-call TTS synthesizes
 * fresh audio at video assembly time. Visual changes or `on_screen` scenes are never synced.
 */
export async function syncVoiceoverClipFingerprints(params: {
  organizationId: string;
  projectId: string;
  briefId: string;
  previousBrief?: Pick<AdStudioBriefModel, 'scenes' | 'video_format' | 'language' | 'narrator_voice' | 'video_settings'> | null;
  sceneIds?: ReadonlySet<string>;
}): Promise<{ syncedSceneIds: string[] }> {
  await ensureOrm();
  const [brief, clips] = await Promise.all([
    getAdStudioBrief(params.organizationId, params.projectId, params.briefId),
    listAdStudioClips(params.organizationId, params.projectId, params.briefId),
  ]);
  const prev = params.previousBrief;
  if (prev) {
    if (
      prev.video_format !== brief.video_format ||
      JSON.stringify(normalizeVideoSettings(prev.video_settings)) !== JSON.stringify(normalizeVideoSettings(brief.video_settings))
    ) {
      return { syncedSceneIds: [] };
    }
  }
  const prevSceneById = new Map((prev?.scenes ?? []).map((scene) => [scene.id, scene]));
  const prevCtx = prev ? videoContext(prev) : null;
  const ctx = videoContext(brief);
  const syncedSceneIds: string[] = [];

  for (const scene of brief.scenes) {
    if (params.sceneIds && !params.sceneIds.has(scene.id)) continue;
    if (!narrationIsSeparate(scene)) continue;
    const oldScene = prev ? prevSceneById.get(scene.id) : undefined;
    if (prev) {
      if (!oldScene) continue;
      if (
        oldScene.durationSeconds !== scene.durationSeconds ||
        oldScene.visualPrompt.trim() !== scene.visualPrompt.trim() ||
        !narrationIsSeparate(oldScene) ||
        JSON.stringify(oldScene.references ?? []) !== JSON.stringify(scene.references ?? [])
      ) {
        continue;
      }
    }
    const readyForScene = clips.filter((clip) => clip.scene_id === scene.id && clip.status === 'ready' && Boolean(clip.gcs_path));
    const activeClip = readyForScene.find((clip) => clip.chosen) ?? readyForScene.at(-1);
    if (!activeClip) continue;
    if (oldScene && prevCtx && activeClip.scene_fingerprint !== sceneFingerprint(oldScene, prevCtx)) {
      // Never resurrect a clip that was already out of date before this voice/script/nikud change.
      continue;
    }
    const nextFp = sceneFingerprint(scene, ctx);
    if (activeClip.scene_fingerprint === nextFp) continue;
    await updateAdStudioClipFingerprint(activeClip, nextFp);
    syncedSceneIds.push(scene.id);
  }

  return { syncedSceneIds };
}

export async function listBriefVideo(ctx: Omit<BriefContext, 'actorId'>): Promise<{ clips: AdStudioClipView[]; videos: AdStudioVideoView[] }> {
  await ensureOrm();
  const [clips, videos] = await Promise.all([listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId), listAdStudioVideos(ctx.organizationId, ctx.projectId, ctx.briefId)]);
  return { clips: clips.map(toAdStudioClipView), videos: videos.map(toAdStudioVideoView) };
}

/**
 * The walkthrough moments an ad of `sceneSeconds` shows: the selected moments of the project's newest
 * ready recording that fit (at most two, five seconds each, within the length limit). None without a
 * recording; a recording that cannot be read never stops an ad from being assembled.
 */
export async function demoInsertsFor(
  ctx: Pick<BriefContext, 'organizationId' | 'projectId'>,
  sceneSeconds: number,
): Promise<{ recording: AdStudioDemoRecordingModel | null; inserts: ReturnType<typeof planDemoInserts> }> {
  let recording: AdStudioDemoRecordingModel | null = null;
  try {
    recording = await getLatestReadyAdStudioDemoRecording(ctx.organizationId, ctx.projectId);
  } catch (error) {
    console.warn('[ad-studio] reading the product walkthrough failed; assembling without it', { error: error instanceof Error ? error.message : String(error) });
  }
  if (!recording?.gcs_path) return { recording: null, inserts: [] };
  const inserts = planDemoInserts({
    segments: (recording.segments ?? []).map((segment) => ({ id: segment.id, startSeconds: segment.start_seconds, endSeconds: segment.end_seconds, selected: segment.selected === true })),
    sceneSeconds,
    maxTotalSeconds: AD_STUDIO_MAX_TOTAL_SECONDS,
    recordingSeconds: recording.duration_seconds ?? null,
  });
  return inserts.length ? { recording, inserts } : { recording: null, inserts: [] };
}

/** The brand banner of a video ad: a transparent PNG the size of the frame with the band at its bottom. */
export async function videoBrandBannerLayer(brief: AdStudioBriefModel, frame: { width: number; height: number }, storage: AdStudioMediaStorage): Promise<Buffer> {
  const brand = await resolveAdBrandMark(brief, storage);
  return brandStripLayer({
    ...frame,
    format: brief.video_format === 'vertical' ? 'story' : 'landscape',
    brand,
    zone: AD_STUDIO_VIDEO_BRAND_BANNER[brief.video_format],
    fillOpacity: AD_STUDIO_VIDEO_BRAND_BANNER_OPACITY,
  });
}

/**
 * Joins the newest ready, current clip of every scene in script order into one MP4 of at most 60
 * seconds, stores it and records it. Runs inside the request: work files go to a fresh temp folder
 * (in memory on Cloud Run) that is always removed.
 */
export async function assembleBriefVideo(
  ctx: BriefContext,
  deps: Pick<AdStudioVideoDeps, 'storage' | 'runner' | 'now' | 'llm' | 'tts'> & { kms?: KmsProvider | null },
): Promise<AdStudioVideoModel> {
  await ensureOrm();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const clips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  const plan = assemblyPlan(brief.scenes, clips.map(summary), videoContext(brief));
  if (!plan) throw new AdStudioVideoRequestError('not_ready');
  const now = clock(deps);
  const existing = await listAdStudioVideos(ctx.organizationId, ctx.projectId, ctx.briefId);
  if (existing.some((video) => video.status === 'assembling' && now.getTime() - new Date(video.requested_on).getTime() <= ASSEMBLY_TIMEOUT_MS)) {
    throw new AdStudioVideoRequestError('already_assembling');
  }
  const sceneSeconds = plan.reduce((sum, entry) => sum + entry.seconds, 0);
  // The product in action: selected moments of the newest walkthrough go in after the hook;
  // when there is no walkthrough recording, weave smooth scrolling clips of scanned inside-product
  // pages (auto-scanning only when Demo Access is configured, never a bare marketing page).
  const demo = await demoInsertsFor(ctx, sceneSeconds);
  let sitePages = brief.site_pages ?? [];
  let hasDemoAccess = false;
  try {
    hasDemoAccess = Boolean(await getAdStudioDemoAccess(ctx.organizationId, ctx.projectId, null));
  } catch {
    hasDemoAccess = false;
  }
  if (
    !(demo.recording && demo.inserts.length) &&
    sitePages.length === 0 &&
    hasDemoAccess &&
    (adStudioRuntime().sitePageCapturer || process.env.CHROMIUM_PATH?.trim())
  ) {
    const scanned = await scanBriefSitePages(
      {
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        briefId: ctx.briefId,
        actorId: ctx.actorId,
        requireDemoAccess: true,
      },
      { storage: deps.storage, runner: deps.runner, llm: deps.llm, tts: deps.tts, kms: deps.kms, now },
    ).catch(() => null);
    if (scanned && scanned.length > 0) {
      sitePages = (await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId)).site_pages ?? [];
    }
  }
  const siteInserts =
    demo.recording && demo.inserts.length ? [] : planSiteScrollInserts({ pages: sitePages, sceneSeconds });

  interface TimelineDescriptor {
    key: string;
    kind: 'scene' | 'demo' | 'site_page';
    seconds: number;
    gcsPath: string;
    startSeconds?: number;
    fit?: 'screen';
    isVoiceover: boolean;
    rawText: string;
    pronunciation?: string;
  }

  const sceneById = new Map(brief.scenes.map((scene) => [scene.id, scene]));
  const orderedDescriptors: TimelineDescriptor[] = plan.map((entry) => {
    const scene = sceneById.get(entry.sceneId);
    const isVoiceover = scene ? narrationIsSeparate(scene) : false;
    return {
      key: `scene:${entry.sceneId}`,
      kind: 'scene',
      seconds: entry.seconds,
      gcsPath: entry.clip.model.gcs_path as string,
      isVoiceover,
      rawText: isVoiceover && scene ? scene.voiceover.trim() : '',
      pronunciation: isVoiceover && scene ? scene.pronunciation?.trim() || undefined : undefined,
    };
  });

  if (demo.recording && demo.inserts.length && demo.recording.gcs_path) {
    const segmentById = new Map((demo.recording.segments ?? []).map((seg) => [seg.id, seg]));
    const demoDescriptors: TimelineDescriptor[] = demo.inserts.map((insert) => {
      const seg = segmentById.get(insert.segmentId);
      const rawText = (seg?.description || seg?.title || '').trim();
      return {
        key: `demo:${insert.segmentId}`,
        kind: 'demo',
        seconds: insert.seconds,
        gcsPath: demo.recording!.gcs_path as string,
        startSeconds: insert.startSeconds,
        fit: 'screen',
        isVoiceover: rawText.length > 0,
        rawText,
      };
    });
    orderedDescriptors.splice(1, 0, ...demoDescriptors);
  } else if (siteInserts.length) {
    const selectedMissingVoiceover = siteInserts.flatMap((insert) => {
      const page = sitePages.find((entry) => entry.id === insert.pageId);
      if (!page || page.voiceover !== undefined || !deps.tts || !deps.llm) return [];
      return [
        {
          tempId: page.id,
          url: page.url,
          title: page.title,
          kind: page.kind,
          relevanceReason: page.relevanceReason,
          textExcerpt: page.relevanceReason,
        },
      ];
    });
    const generatedMissing = selectedMissingVoiceover.length
      ? await generateScrollPageNarrations({
          organizationId: ctx.organizationId,
          projectId: ctx.projectId,
          briefId: ctx.briefId,
          actorId: ctx.actorId,
          brief,
          pages: selectedMissingVoiceover,
          llm: deps.llm,
          now,
        })
      : new Map();
    const siteDescriptors: TimelineDescriptor[] = [];
    for (const insert of siteInserts) {
      const page = sitePages.find((entry) => entry.id === insert.pageId);
      if (!page?.scrollVideoGcsPath) continue;
      // Respect explicitly cleared voiceover ('') so silent product clips stay silent.
      const fallbackGen = page.voiceover === undefined ? generatedMissing.get(page.id) : undefined;
      const rawText = (page.voiceover === '' ? '' : page.voiceover || fallbackGen?.voiceover || '').trim();
      const pronunciation = (page.pronunciation || fallbackGen?.pronunciation || '').trim() || undefined;
      const duration =
        page.voiceover === undefined && fallbackGen?.voiceover
          ? Math.max(insert.seconds, estimateScrollClipSeconds(pronunciation || rawText))
          : insert.seconds;
      siteDescriptors.push({
        key: `site:${insert.pageId}`,
        kind: 'site_page',
        seconds: duration,
        gcsPath: page.scrollVideoGcsPath,
        isVoiceover: rawText.length > 0,
        rawText,
        ...(pronunciation ? { pronunciation } : {}),
      });
    }
    if (siteDescriptors.length > 0) {
      orderedDescriptors.splice(1, 0, ...siteDescriptors);
    }
  }

  // Batch-vocalize any unvocalized voice-over lines (scene, walkthrough, or page scroll) in one call.
  const linesToVocalize = orderedDescriptors
    .filter((seg) => seg.isVoiceover && seg.rawText.length > 0 && !seg.pronunciation)
    .map((seg) => ({ id: seg.key, text: seg.rawText }));
  const vocalizedMap = linesToVocalize.length
    ? await vocalizeLinesBestEffort({
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        briefId: ctx.briefId,
        actorId: ctx.actorId,
        brief,
        lines: linesToVocalize,
        llm: deps.llm,
        now,
      })
    : new Map<string, string>();

  const spokenTexts: string[] = [];
  const voiceoverIndices: number[] = [];
  orderedDescriptors.forEach((seg, index) => {
    if (!seg.isVoiceover) return;
    const spoken = (seg.pronunciation || vocalizedMap.get(seg.key) || seg.rawText).trim();
    if (!spoken) return;
    voiceoverIndices.push(index);
    spokenTexts.push(spoken);
  });

  const unifiedScript = buildUnifiedNarrationScript(spokenTexts.map((text) => ({ text })));
  const willSynthesizeUnified = Boolean(deps.tts && unifiedScript.length > 0 && voiceoverIndices.length > 0);
  if (willSynthesizeUnified) {
    await assertAdStudioQuota({ organizationId: ctx.organizationId, projectId: ctx.projectId, kind: 'narration_tts', units: 1, now });
  }

  const plannedDurationSeconds = Math.min(AD_STUDIO_MAX_TOTAL_SECONDS, plannedConcatSeconds(orderedDescriptors));
  const video = await createAdStudioVideo({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    clipIds: plan.map((entry) => entry.clip.id),
    sceneIds: plan.map((entry) => entry.sceneId),
    aspectRatio: AD_STUDIO_ASPECT_RATIO[brief.video_format],
    durationSeconds: plannedDurationSeconds,
    requestedBy: ctx.actorId,
    demoSegments: demo.recording ? demo.inserts.map((insert) => ({ recording_id: demo.recording!.id, segment_id: insert.segmentId, start_seconds: insert.startSeconds, seconds: insert.seconds })) : [],
    now,
  });
  const workDir = await mkdtemp(path.join(tmpdir(), 'ad-studio-'));
  let stage: AdStudioAssemblyFailure = 'storage_error';
  try {
    const local: { file: string; seconds: number; startSeconds?: number; fit?: 'screen'; mute?: boolean }[] = [];
    let walkthroughFile: string | null = null;
    for (const [index, seg] of orderedDescriptors.entries()) {
      let file: string;
      if (seg.kind === 'demo') {
        if (!walkthroughFile) {
          walkthroughFile = path.join(workDir, 'walkthrough.mp4');
          await deps.storage.downloadToFile(seg.gcsPath, walkthroughFile);
        }
        file = walkthroughFile;
      } else {
        const prefix =
          seg.kind === 'scene'
            ? `clip-${index}`
            : seg.kind === 'site_page'
              ? `site-scroll-${seg.key.slice('site:'.length).replace(/[^a-z0-9_-]/gi, '-')}`
              : seg.key.replace(/[^a-z0-9_-]/gi, '-');
        file = path.join(workDir, `${prefix}.mp4`);
        await deps.storage.downloadToFile(seg.gcsPath, file);
      }
      local.push({
        file,
        seconds: seg.seconds,
        ...(seg.startSeconds !== undefined ? { startSeconds: seg.startSeconds } : {}),
        ...(seg.fit ? { fit: seg.fit } : {}),
        ...(seg.isVoiceover && willSynthesizeUnified ? { mute: true } : {}),
      });
    }

    let unifiedWav: Buffer | null = null;
    let unifiedWavPath: string | null = null;
    if (willSynthesizeUnified && deps.tts) {
      const tts = deps.tts;
      const usage = {
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        kind: 'narration_tts' as const,
        provider: 'gemini' as const,
        model: tts.model,
        units: 1,
        briefId: ctx.briefId,
        actorId: ctx.actorId,
        now: clock(deps),
      };
      try {
        unifiedWav = await tts.synthesize({
          text: unifiedScript,
          voice: ttsVoiceName(brief.narrator_voice),
          style: ttsNarrationStyle(brief.narrator_voice, languageName(brief.language)),
        });
        await recordAdStudioUsage({ ...usage, outcome: 'succeeded', failureReason: null });
      } catch (error) {
        const providerError =
          error instanceof AdStudioProviderError
            ? error
            : new AdStudioProviderError('provider_error', error instanceof Error ? error.message : String(error));
        await recordAdStudioUsage({ ...usage, outcome: 'failed', failureReason: providerError.code }).catch(() => undefined);
        await markAdStudioVideoFailed(video, providerError.code, clock(deps));
        throw providerError;
      }
      unifiedWavPath = path.join(workDir, 'unified-narration.wav');
      await writeFile(unifiedWavPath, unifiedWav);
    }

    // The brand banner (logo, name, slogan) along the bottom edge, over full-frame footage: drawn once
    // as a PNG the size of the frame and laid over every frame. The project can switch it off.
    const resolution = normalizeVideoSettings(brief.video_settings).resolution;
    const settings = await getAdStudioSettings(ctx.organizationId, ctx.projectId);
    let overlay: string | null = null;
    if (settings.videoBrandBanner) {
      overlay = path.join(workDir, 'brand.png');
      await writeFile(overlay, await videoBrandBannerLayer(brief, assemblyFrame(brief.video_format, resolution), deps.storage));
    }
    stage = 'ffmpeg_failed';
    const joinedPath = unifiedWavPath ? path.join(workDir, 'joined.mp4') : path.join(workDir, 'video.mp4');
    const output = path.join(workDir, 'video.mp4');
    const concatRes = await (adStudioRuntime().concatClips ?? concatClips)({
      clips: local,
      output: joinedPath,
      format: brief.video_format,
      resolution,
      overlay,
      runner: deps.runner,
    });
    let durationSeconds = concatRes.durationSeconds;

    if (unifiedWavPath && unifiedWav) {
      const timeline = plannedSegmentTimeline(orderedDescriptors);
      const segmentation = detectUnifiedNarrationSegments(unifiedWav, spokenTexts);
      const fallbackAudioSeconds =
        segmentation.totalAudioSeconds ??
        (await probeMedia(unifiedWavPath, deps.runner).catch(() => null))?.durationSeconds ??
        (timeline[timeline.length - 1]?.endSeconds ?? durationSeconds);
      const hasNonVoiceoverAudio = local.some((seg) => !seg.mute);
      const placements = buildUnifiedPlacements({
        timeline,
        voiceoverIndices,
        segmentation,
        fallbackAudioSeconds,
        hasNonVoiceoverAudio,
        spokenTexts,
        continuousOnly: Boolean(deps.tts && isGeminiLiveSpeechModel(deps.tts.model)),
      });
      const runtime = adStudioRuntime();
      if (runtime.mixUnifiedNarration) {
        const mixed = await runtime.mixUnifiedNarration({
          video: joinedPath,
          narration: unifiedWavPath,
          output,
          placements,
          runner: deps.runner,
        });
        durationSeconds = mixed.durationSeconds;
      } else if (runtime.mixNarration) {
        await runtime.mixNarration({
          video: joinedPath,
          narration: unifiedWavPath,
          output,
          runner: deps.runner,
        });
      } else {
        const mixed = await mixUnifiedNarration({
          video: joinedPath,
          narration: unifiedWavPath,
          output,
          placements,
          runner: deps.runner,
        });
        durationSeconds = mixed.durationSeconds;
      }
    }

    stage = 'storage_error';
    const objectPath = adStudioVideoObjectPath({ ...ctx, videoId: video.id });
    await deps.storage.upload(objectPath, await readFile(output), 'video/mp4');
    return await markAdStudioVideoReady(video, { gcsPath: objectPath, durationSeconds, now: clock(deps) });
  } catch (error) {
    if (error instanceof AdStudioProviderError || error instanceof AdStudioQuotaExceededError) {
      throw error;
    }
    const code: AdStudioAssemblyFailure = error instanceof FfmpegUnavailableError ? 'ffmpeg_unavailable' : stage;
    console.error('[ad-studio] assembly failed', { videoId: video.id, code, error: error instanceof Error ? error.message : String(error) });
    await markAdStudioVideoFailed(video, code, clock(deps));
    throw new AdStudioAssemblyError(code, error instanceof Error ? error.message : String(error));
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Replaces or sets a scene's active video clip from a user upload, a project gallery video, an
 * existing clip, or a scanned walkthrough moment (zero AI credits charged).
 */
export async function useCustomClipForScene(
  ctx: BriefContext & {
    sceneId: string;
    upload?: { bytes: Buffer; fileName?: string | null; label?: string | null };
    source?: AdStudioGallerySourceRef;
    alsoSaveToGallery?: boolean;
    durationSeconds?: number;
  },
  deps: { storage?: AdStudioMediaStorage; runner?: FfmpegRunner; now?: Date } = {},
): Promise<AdStudioClipModel> {
  await ensureOrm();
  const storage = deps.storage ?? resolveAdStudioMediaStorage();
  const now = deps.now ?? new Date();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const scene = brief.scenes.find((candidate) => candidate.id === ctx.sceneId);
  if (!scene) throw new AdStudioVideoRequestError('scene_not_found');
  const clips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  if (generatingFor(clips, ctx.sceneId)) throw new AdStudioVideoRequestError('already_generating');

  let rawBytes: Buffer;
  let label: string;
  let startSeconds: number | undefined;
  let endSeconds: number | undefined;
  if (ctx.upload) {
    rawBytes = ctx.upload.bytes;
    label = (ctx.upload.label ?? '').trim() || galleryLabelFromFileName(ctx.upload.fileName ?? '') || 'Uploaded clip';
  } else if (ctx.source) {
    const resolved = await resolveGallerySource(
      { organizationId: ctx.organizationId, projectId: ctx.projectId },
      ctx.source,
      'video',
      { storage, runner: deps.runner },
    );
    rawBytes = resolved.bytes;
    label = resolved.label || 'Gallery clip';
    startSeconds = resolved.startSeconds;
    endSeconds = resolved.endSeconds;
  } else {
    throw new AdStudioGalleryRequestError('invalid_input');
  }

  const aspectRatio = AD_STUDIO_ASPECT_RATIO[brief.video_format];
  const rawResolution = normalizeVideoSettings(brief.video_settings).resolution;
  const resolution = rawResolution === '1080p' ? '1080p' : '720p';
  const normalized = await normalizeVideoClipForScene({
    bytes: rawBytes,
    aspectRatio,
    resolution,
    durationSeconds: ctx.durationSeconds ?? scene.durationSeconds,
    startSeconds,
    endSeconds,
    runner: deps.runner,
  });

  if (ctx.upload && ctx.alsoSaveToGallery) {
    await addUploadedGalleryAsset(
      { organizationId: ctx.organizationId, projectId: ctx.projectId, actorId: ctx.actorId },
      { bytes: ctx.upload.bytes, fileName: ctx.upload.fileName, label },
      { storage, runner: deps.runner, now },
    ).catch(() => null);
  }

  const clip = await createAdStudioClip({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    sceneId: scene.id,
    sceneFingerprint: sceneFingerprint(scene, videoContext(brief)),
    kind: 'upload',
    parentClipId: null,
    prompt: label,
    model: 'upload',
    aspectRatio,
    resolution,
    durationSeconds: normalized.durationSeconds,
    requestedBy: ctx.actorId,
    narration: null,
    now,
  });

  const objectPath = adStudioClipObjectPath({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    clipId: clip.id,
  });
  try {
    await storage.upload(objectPath, normalized.bytes, normalized.mimeType);
  } catch (error) {
    await markAdStudioClipFailed(clip, 'storage_error', now);
    throw error;
  }
  await markAdStudioClipReady(clip, { gcsPath: objectPath, now });
  return await chooseAdStudioClip(ctx.organizationId, ctx.projectId, ctx.briefId, clip.id);
}

/**
 * Attaches a computer upload, project gallery photo, or scanned product screen as a scene
 * reference image on the brief's script so rendering respects it.
 */
export async function attachImageToBriefScene(
  ctx: BriefContext & {
    sceneId: string;
    upload?: { bytes: Buffer; fileName?: string | null; label?: string | null; description?: string | null };
    source?: AdStudioGallerySourceRef;
    use?: AdStudioReferenceUse;
    alsoSaveToGallery?: boolean;
  },
  deps: { storage?: AdStudioMediaStorage; runner?: FfmpegRunner; now?: Date } = {},
): Promise<{ reference: AdStudioReferenceView; scenes: AdStudioScene[] }> {
  await ensureOrm();
  const storage = deps.storage ?? resolveAdStudioMediaStorage();
  const now = deps.now ?? new Date();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  if (!brief.scenes.some((candidate) => candidate.id === ctx.sceneId)) {
    throw new AdStudioVideoRequestError('scene_not_found');
  }

  let rawBytes: Buffer;
  let label: string;
  let description: string;
  if (ctx.upload) {
    rawBytes = ctx.upload.bytes;
    label = (ctx.upload.label ?? '').trim() || galleryLabelFromFileName(ctx.upload.fileName ?? '') || 'Scene image';
    description = (ctx.upload.description ?? '').trim();
  } else if (ctx.source) {
    const resolved = await resolveGallerySource(
      { organizationId: ctx.organizationId, projectId: ctx.projectId },
      ctx.source,
      'image',
      { storage, runner: deps.runner },
    );
    rawBytes = resolved.bytes;
    label = resolved.label || 'Scene image';
    description = resolved.description;
  } else {
    throw new AdStudioGalleryRequestError('invalid_input');
  }

  const normalized = await normalizeUploadedImage(rawBytes);
  if (ctx.upload && ctx.alsoSaveToGallery) {
    await addUploadedGalleryAsset(
      { organizationId: ctx.organizationId, projectId: ctx.projectId, actorId: ctx.actorId },
      { bytes: ctx.upload.bytes, fileName: ctx.upload.fileName, label, description },
      { storage, runner: deps.runner, now },
    ).catch(() => null);
  }

  const referenceModel = await addUploadedReference(
    {
      organizationId: ctx.organizationId,
      projectId: ctx.projectId,
      briefId: ctx.briefId,
      label: label.slice(0, AD_STUDIO_REFERENCE_LABEL_MAX) || 'Scene image',
      description: description.slice(0, AD_STUDIO_REFERENCE_DESCRIPTION_MAX),
      bytes: normalized.bytes,
      actorId: ctx.actorId,
      now,
    },
    storage,
  );

  const use: AdStudioReferenceUse = ctx.use ?? 'screen';
  const nextScenes = brief.scenes.map((scene) => {
    if (scene.id !== ctx.sceneId) return scene;
    const filtered = (scene.references ?? []).filter((entry) => {
      if (entry.imageId === referenceModel.id) return false;
      if (use === 'first_frame' && entry.use === 'first_frame') return false;
      return true;
    });
    const attached = [...filtered, { imageId: referenceModel.id, use }].slice(-AD_STUDIO_MAX_SCENE_REFERENCES);
    return { ...scene, references: attached };
  });

  const savedBrief = await saveAdStudioScript({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    scenes: nextScenes,
    generatedBy: brief.script_generated_by ?? null,
    now,
  });

  return { reference: toAdStudioReferenceView(referenceModel), scenes: savedBrief.scenes };
}
