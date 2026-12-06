// @vitest-environment node
import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultAdShareAudioEdits } from '@growthos/shared';
import * as orm from '@growthos/firebase-orm-models';
import {
  adStudioAudioSuggestionObjectPath,
  adStudioVideoObjectPath,
  audioExtensionForMime,
  createMemoryMediaStorage,
} from './media-storage';
import { applyAudioSuggestionToVideo } from './audio-suggestions';
import type { FfmpegRunner, SpawnLike } from './ffmpeg';
import { AdStudioVideoRequestError } from './video-pipeline';

vi.mock('@growthos/firebase-orm-models', async () => {
  const actual = await vi.importActual<typeof import('@growthos/firebase-orm-models')>('@growthos/firebase-orm-models');
  return {
    ...actual,
    getAdStudioBrief: vi.fn(),
    getAdShareAudioSuggestion: vi.fn(),
    getAdStudioVideo: vi.fn(),
    createAdStudioVideo: vi.fn(),
    markAdStudioVideoReady: vi.fn(),
    markAdStudioVideoFailed: vi.fn(),
  };
});

function fakeRunner(): { runner: FfmpegRunner; calls: string[][] } {
  const calls: string[][] = [];
  const spawnImpl = ((_command: string, args: string[]) => {
    calls.push(args);
    const child = new EventEmitter() as EventEmitter & { stderr: EventEmitter; kill: () => void };
    child.stderr = new EventEmitter();
    child.kill = vi.fn();
    setImmediate(async () => {
      if (!args.includes('-filter_complex')) {
        const input = args[args.indexOf('-i') + 1]!;
        if (input.endsWith('.mp4')) {
          child.stderr.emit('data', Buffer.from('Duration: 00:00:10.00,\n Stream #0:0: Video: h264\n Stream #0:1: Audio: aac'));
        } else {
          child.stderr.emit('data', Buffer.from('Duration: 00:00:05.00,\n Stream #0:0: Audio: opus'));
        }
        child.emit('close', 1);
        return;
      }
      const { writeFile } = await import('node:fs/promises');
      const output = args[args.length - 1]!;
      await writeFile(output, Buffer.from('fake-mixed-mp4-bytes'));
      child.stderr.emit('data', Buffer.from('time=00:00:10.00 bitrate'));
      child.emit('close', 0);
    });
    return child;
  }) as unknown as SpawnLike;
  return { runner: { ffmpegPath: 'ffmpeg', spawnImpl, timeoutMs: 5_000 }, calls };
}

describe('audio suggestion storage paths', () => {
  it('maps audio MIME types to file extensions and builds GCS object paths', () => {
    expect(audioExtensionForMime('audio/mp4')).toBe('m4a');
    expect(audioExtensionForMime('audio/mp4;codecs=mp4a.40.2')).toBe('m4a');
    expect(audioExtensionForMime('audio/mpeg')).toBe('mp3');
    expect(audioExtensionForMime('audio/mp3')).toBe('mp3');
    expect(audioExtensionForMime('audio/wav')).toBe('wav');
    expect(audioExtensionForMime('audio/x-wav')).toBe('wav');
    expect(audioExtensionForMime('audio/wave')).toBe('wav');
    expect(audioExtensionForMime('audio/ogg')).toBe('ogg');
    expect(audioExtensionForMime('audio/aac')).toBe('aac');
    expect(audioExtensionForMime('audio/flac')).toBe('flac');
    expect(audioExtensionForMime('audio/webm;codecs=opus')).toBe('webm');
    expect(
      adStudioAudioSuggestionObjectPath({
        organizationId: 'org-1',
        projectId: 'proj-1',
        briefId: 'brief-1',
        suggestionId: 'sug-1',
        ext: 'webm',
      }),
    ).toBe('orgs/org-1/projects/proj-1/briefs/brief-1/audio-suggestions/sug-1.webm');
  });
});

describe('applyAudioSuggestionToVideo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('downloads media, mixes custom audio, creates a versioned video, uploads MP4, and marks ready', async () => {
    const storage = createMemoryMediaStorage();
    const baseGcsPath = adStudioVideoObjectPath({
      organizationId: 'org-1',
      projectId: 'proj-1',
      briefId: 'brief-1',
      videoId: 'vid-base',
    });
    const audioGcsPath = adStudioAudioSuggestionObjectPath({
      organizationId: 'org-1',
      projectId: 'proj-1',
      briefId: 'brief-1',
      suggestionId: 'sug-1',
      ext: 'webm',
    });
    await storage.upload(baseGcsPath, Buffer.from('base-mp4'), 'video/mp4');
    await storage.upload(audioGcsPath, Buffer.from('client-webm'), 'audio/webm');

    vi.mocked(orm.getAdStudioBrief).mockResolvedValue({ id: 'brief-1' } as never);
    vi.mocked(orm.getAdShareAudioSuggestion).mockResolvedValue({
      id: 'sug-1',
      organization_id: 'org-1',
      project_id: 'proj-1',
      brief_id: 'brief-1',
      base_video_id: 'vid-base',
      author_name: 'Dana',
      gcs_path: audioGcsPath,
      mime_type: 'audio/webm',
      edits: { ...defaultAdShareAudioEdits(), offsetSec: 1.5, mixMode: 'mix', originalVolume: 0.2 },
    } as never);
    vi.mocked(orm.getAdStudioVideo).mockResolvedValue({
      id: 'vid-base',
      status: 'ready',
      gcs_path: baseGcsPath,
      clip_ids: ['c1', 'c2'],
      scene_ids: ['s1', 's2'],
      aspect_ratio: '9:16',
      duration_seconds: 10,
      demo_segments: null,
    } as never);

    const createdModel = {
      id: 'vid-new',
      organization_id: 'org-1',
      project_id: 'proj-1',
      brief_id: 'brief-1',
    };
    const readyModel = {
      ...createdModel,
      status: 'ready',
      version: 2,
      chosen: true,
      source: 'audio_suggestion',
      parent_video_id: 'vid-base',
      audio_suggestion_id: 'sug-1',
      label: 'Client Take',
      duration_seconds: 10,
      gcs_path: 'orgs/org-1/projects/proj-1/briefs/brief-1/videos/vid-new.mp4',
    };
    vi.mocked(orm.createAdStudioVideo).mockResolvedValue(createdModel as never);
    vi.mocked(orm.markAdStudioVideoReady).mockResolvedValue(readyModel as never);

    const { runner, calls } = fakeRunner();
    const now = new Date('2026-12-06T12:00:00.000Z');
    const result = await applyAudioSuggestionToVideo(
      {
        organizationId: 'org-1',
        projectId: 'proj-1',
        briefId: 'brief-1',
        suggestionId: 'sug-1',
        actorId: 'user-1',
        makeActive: true,
        label: 'Client Take',
      },
      { storage, runner, now },
    );

    expect(result).toBe(readyModel);
    expect(calls).toHaveLength(3);
    expect(orm.createAdStudioVideo).toHaveBeenCalledWith({
      organizationId: 'org-1',
      projectId: 'proj-1',
      briefId: 'brief-1',
      clipIds: ['c1', 'c2'],
      sceneIds: ['s1', 's2'],
      aspectRatio: '9:16',
      durationSeconds: 10,
      requestedBy: 'user-1',
      source: 'audio_suggestion',
      label: 'Client Take',
      parentVideoId: 'vid-base',
      audioSuggestionId: 'sug-1',
      setActive: true,
      now,
    });
    const uploadedPath = adStudioVideoObjectPath({
      organizationId: 'org-1',
      projectId: 'proj-1',
      briefId: 'brief-1',
      videoId: 'vid-new',
    });
    expect(storage.objects.get(uploadedPath)?.data.toString()).toBe('fake-mixed-mp4-bytes');
    expect(orm.markAdStudioVideoReady).toHaveBeenCalledWith(createdModel, {
      gcsPath: uploadedPath,
      durationSeconds: 10,
      now,
    });
  });

  it('rejects when base video is not ready or suggestion belongs to another brief', async () => {
    const storage = createMemoryMediaStorage();
    const { runner } = fakeRunner();

    vi.mocked(orm.getAdStudioBrief).mockResolvedValue({ id: 'brief-1' } as never);
    vi.mocked(orm.getAdShareAudioSuggestion).mockResolvedValue({
      id: 'sug-1',
      brief_id: 'other-brief',
      base_video_id: 'vid-base',
    } as never);

    await expect(
      applyAudioSuggestionToVideo(
        {
          organizationId: 'org-1',
          projectId: 'proj-1',
          briefId: 'brief-1',
          suggestionId: 'sug-1',
          actorId: 'user-1',
          makeActive: false,
        },
        { storage, runner },
      ),
    ).rejects.toBeInstanceOf(orm.AdShareAudioSuggestionNotFoundError);

    vi.mocked(orm.getAdShareAudioSuggestion).mockResolvedValue({
      id: 'sug-1',
      brief_id: 'brief-1',
      base_video_id: 'vid-base',
    } as never);
    vi.mocked(orm.getAdStudioVideo).mockResolvedValue({
      id: 'vid-base',
      status: 'assembling',
      gcs_path: null,
    } as never);

    await expect(
      applyAudioSuggestionToVideo(
        {
          organizationId: 'org-1',
          projectId: 'proj-1',
          briefId: 'brief-1',
          suggestionId: 'sug-1',
          actorId: 'user-1',
          makeActive: false,
        },
        { storage, runner },
      ),
    ).rejects.toBeInstanceOf(AdStudioVideoRequestError);
  });
});
