import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sanitizeAdShareAudioEdits } from '@growthos/shared';
import {
  AdShareAudioSuggestionNotFoundError,
  createAdStudioVideo,
  getAdShareAudioSuggestion,
  getAdStudioBrief,
  getAdStudioVideo,
  markAdStudioVideoFailed,
  markAdStudioVideoReady,
  type AdStudioVideoModel,
} from '@growthos/firebase-orm-models';
import { adStudioRuntime, ensureOrm } from './runtime';
import { defaultFfmpegRunner, mixCustomAudioTrack, type FfmpegRunner } from './ffmpeg';
import {
  adStudioVideoObjectPath,
  audioExtensionForMime,
  resolveAdStudioMediaStorage,
  type AdStudioMediaStorage,
} from './media-storage';
import { AdStudioVideoRequestError } from './video-pipeline';

export interface ApplyAudioSuggestionInput {
  organizationId: string;
  projectId: string;
  briefId: string;
  suggestionId: string;
  actorId: string;
  makeActive: boolean;
  label?: string | null;
}

export interface ApplyAudioSuggestionDeps {
  storage?: AdStudioMediaStorage;
  runner?: FfmpegRunner;
  now?: Date;
}

/**
 * Applies an external client's audio suggestion (and its non-destructive edit controls) onto the
 * suggestion's base video, storing a new MP4 version in GCS and recording a ready `AdStudioVideoModel`.
 */
export async function applyAudioSuggestionToVideo(
  input: ApplyAudioSuggestionInput,
  deps: ApplyAudioSuggestionDeps = {},
): Promise<AdStudioVideoModel> {
  await ensureOrm();
  const storage = deps.storage ?? resolveAdStudioMediaStorage();
  const runner = deps.runner ?? defaultFfmpegRunner();
  const now = deps.now ?? new Date();

  const [, suggestion] = await Promise.all([
    getAdStudioBrief(input.organizationId, input.projectId, input.briefId),
    getAdShareAudioSuggestion(input.organizationId, input.projectId, input.suggestionId),
  ]);
  if (suggestion.brief_id !== input.briefId) {
    throw new AdShareAudioSuggestionNotFoundError();
  }

  const baseVideo = await getAdStudioVideo(
    input.organizationId,
    input.projectId,
    input.briefId,
    suggestion.base_video_id,
  );
  if (baseVideo.status !== 'ready' || !baseVideo.gcs_path) {
    throw new AdStudioVideoRequestError('not_ready');
  }

  const workDir = await mkdtemp(path.join(tmpdir(), 'ad-studio-audio-suggestion-'));
  try {
    const baseVideoFile = path.join(workDir, 'base.mp4');
    const audioExt = audioExtensionForMime(suggestion.mime_type);
    const suggestionAudioFile = path.join(workDir, `suggestion.${audioExt}`);
    const outputFile = path.join(workDir, 'mixed.mp4');

    await Promise.all([
      storage.downloadToFile(baseVideo.gcs_path, baseVideoFile),
      storage.downloadToFile(suggestion.gcs_path, suggestionAudioFile),
    ]);

    const edits = sanitizeAdShareAudioEdits(suggestion.edits, baseVideo.duration_seconds);
    const mixer = adStudioRuntime().mixCustomAudioTrack ?? mixCustomAudioTrack;
    const mixed = await mixer({
      video: baseVideoFile,
      audio: suggestionAudioFile,
      output: outputFile,
      edits,
      runner,
    });

    const video = await createAdStudioVideo({
      organizationId: input.organizationId,
      projectId: input.projectId,
      briefId: input.briefId,
      clipIds: [...baseVideo.clip_ids],
      sceneIds: [...baseVideo.scene_ids],
      aspectRatio: baseVideo.aspect_ratio,
      durationSeconds: mixed.durationSeconds,
      requestedBy: input.actorId,
      ...(baseVideo.demo_segments?.length ? { demoSegments: baseVideo.demo_segments } : {}),
      source: 'audio_suggestion',
      label: input.label ?? suggestion.author_name,
      parentVideoId: baseVideo.id,
      audioSuggestionId: suggestion.id,
      setActive: input.makeActive,
      now,
    });

    const objectPath = adStudioVideoObjectPath({
      organizationId: input.organizationId,
      projectId: input.projectId,
      briefId: input.briefId,
      videoId: video.id,
    });
    try {
      await storage.upload(objectPath, await readFile(outputFile), 'video/mp4');
    } catch (error) {
      await markAdStudioVideoFailed(video, 'storage_error', now).catch(() => undefined);
      throw error;
    }

    return await markAdStudioVideoReady(video, {
      gcsPath: objectPath,
      durationSeconds: mixed.durationSeconds,
      now,
    });
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
