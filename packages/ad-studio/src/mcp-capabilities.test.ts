// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { sceneFingerprint, voiceDescription } from '@growthos/shared';
import { createMemoryMediaStorage } from './media-storage';
import { configureAdStudioRuntime, resetAdStudioRuntime } from './runtime';

const orm = vi.hoisted(() => {
  const briefs = new Map<string, Record<string, unknown>>();
  const clips = new Map<string, Record<string, unknown>>();

  class NotFound extends Error {}

  return {
    briefs,
    clips,
    AdStudioBriefNotFoundError: NotFound,
    getAdStudioBrief: vi.fn(async (_o: string, _p: string, id: string) => {
      const row = briefs.get(id);
      if (!row) throw new NotFound();
      return row;
    }),
    saveAdStudioBriefSitePages: vi.fn(async ({ briefId, sitePages }: { briefId: string; sitePages: unknown[] }) => {
      const row = briefs.get(briefId);
      if (!row) throw new NotFound();
      row.site_pages = JSON.parse(JSON.stringify(sitePages));
      return row;
    }),
    listAdStudioClips: vi.fn(async (_o: string, _p: string, briefId: string) =>
      [...clips.values()].filter((c) => c.brief_id === briefId),
    ),
    updateAdStudioClipFingerprint: vi.fn(async (clip: { id: string }, fp: string) => {
      const row = clips.get(clip.id);
      if (!row) throw new NotFound();
      row.scene_fingerprint = fp;
      return row;
    }),
    createAdStudioGalleryAsset: vi.fn(async () => ({ id: 'gal-1', save: vi.fn(async () => undefined) })),
    getAdStudioGalleryAsset: vi.fn(async () => {
      throw new NotFound();
    }),
    getAdStudioBrandKit: vi.fn(async () => ({ brandName: 'Galileo Kid', slogan: '', toneOfVoice: '', avoidWords: [], colors: ['#0e6ad0'], logo: null })),
    listAdStudioBriefs: vi.fn(async () => [...briefs.values()]),
    assertAdStudioQuota: vi.fn(async () => undefined),
    recordAdStudioUsage: vi.fn(async () => undefined),
  };
});

vi.mock('@growthos/firebase-orm-models', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@growthos/firebase-orm-models')>();
  return {
    ...actual,
    ...orm,
    connectToFirestore: vi.fn(async () => undefined),
    getORMStatus: vi.fn(() => ({ connected: true })),
  };
});

import {
  readBriefSitePageScreenshot,
  removeBriefSitePage,
  updateBriefSitePageNarration,
  upsertBriefSitePageClip,
} from './site-scroll';
import { syncVoiceoverClipFingerprints } from './video-pipeline';

const MP4_HEADER = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0, 0, 0, 0]);
const PLAIN_HEBREW = '\u05e9\u05dc\u05d5\u05dd';
const NIKUD_HEBREW = '\u05e9\u05c1\u05b8\u05dc\u05d5\u05b9\u05dd';

describe('Ad Studio MCP v2.1 engine helpers', () => {
  beforeEach(() => {
    orm.briefs.clear();
    orm.clips.clear();
    const storage = createMemoryMediaStorage();
    configureAdStudioRuntime({
      mediaStorage: () => storage,
      normalizeVideo: async ({ bytes }) => bytes,
    });
  });

  afterEach(() => {
    resetAdStudioRuntime();
    vi.clearAllMocks();
  });

  it('uploads custom product video clips, inspects screenshots, preserves video on metadata edit, and removes pages', async () => {
    const thumbPng = await sharp({
      create: { width: 8, height: 8, channels: 4, background: { r: 30, g: 64, b: 175, alpha: 1 } },
    })
      .png()
      .toBuffer();

    orm.briefs.set('brief-1', {
      id: 'brief-1',
      organization_id: 'org-1',
      project_id: 'proj-1',
      name: 'Galileo Kid',
      product_description: 'Interactive gifted prep games',
      objective: 'Diagnostic signups',
      landing_page_url: 'https://galileokid.example',
      video_format: 'vertical',
      language: 'he',
      target_seconds: 35,
      scenes: [],
      site_pages: [],
      video_settings: null,
      narrator_voice: { preset: 'man_energetic' },
    });

    const llm = {
      model: 'gemini-test',
      generateJson: vi.fn(async ({ user }: { user: string }) => {
        const lines = JSON.parse(user.trim().split('\n').at(-1) as string) as { id: string; text: string; pronunciation: string }[];
        if (user.includes('Lines to check')) {
          return { lines: lines.map((l) => ({ id: l.id, verdict: 'ok', pronunciation: l.pronunciation })) };
        }
        return { lines: lines.map((l) => ({ id: l.id, pronunciation: l.text.replace(PLAIN_HEBREW, NIKUD_HEBREW) })) };
      }),
    };

    const uploaded = await upsertBriefSitePageClip(
      { organizationId: 'org-1', projectId: 'proj-1', briefId: 'brief-1', actorId: 'agent-1' },
      {
        upload: { bytes: MP4_HEADER, fileName: 'fortress.mp4' },
        screenshotBytes: thumbPng,
        title: 'Space Fortress',
        voiceover: PLAIN_HEBREW,
        durationSeconds: 7,
        selected: true,
      },
      { llm: llm as never },
    );

    expect(uploaded.page).toMatchObject({
      title: 'Space Fortress',
      mediaKind: 'video',
      durationSeconds: 7,
      selected: true,
      voiceover: PLAIN_HEBREW,
      pronunciation: NIKUD_HEBREW,
    });

    const shot = await readBriefSitePageScreenshot({
      organizationId: 'org-1',
      projectId: 'proj-1',
      briefId: 'brief-1',
      pageId: uploaded.page.id,
    });
    expect(shot.mimeType).toBe('image/png');
    expect(shot.bytes.subarray(0, 8)).toEqual(thumbPng.subarray(0, 8));

    const renderScroll = vi.fn();
    const updated = await updateBriefSitePageNarration(
      {
        organizationId: 'org-1',
        projectId: 'proj-1',
        briefId: 'brief-1',
        actorId: 'agent-1',
        pageId: uploaded.page.id,
        title: 'Space Fortress Gameplay',
        voiceover: PLAIN_HEBREW,
        pronunciation: `${NIKUD_HEBREW}!`,
        durationSeconds: 9,
      },
      { renderScrollingVideo: renderScroll },
    );
    expect(renderScroll).not.toHaveBeenCalled();
    expect(updated[0]).toMatchObject({
      title: 'Space Fortress Gameplay',
      mediaKind: 'video',
      durationSeconds: 9,
      pronunciation: `${NIKUD_HEBREW}!`,
    });

    const remaining = await removeBriefSitePage({
      organizationId: 'org-1',
      projectId: 'proj-1',
      briefId: 'brief-1',
      pageId: uploaded.page.id,
    });
    expect(remaining).toEqual([]);
  });

  it('syncs silent voiceover clip fingerprints without touching modified visuals or on_screen scenes', async () => {
    const oldBrief = {
      id: 'brief-2',
      organization_id: 'org-1',
      project_id: 'proj-1',
      video_format: 'vertical' as const,
      language: 'en',
      narrator_voice: { preset: 'woman_warm' as const },
      video_settings: null,
      scenes: [
        { id: 's1', durationSeconds: 5, visualPrompt: 'Classroom', voiceover: 'Old line', delivery: 'voiceover' as const, onScreenText: '' },
        { id: 's2', durationSeconds: 5, visualPrompt: 'Desk old', voiceover: 'Old s2', delivery: 'voiceover' as const, onScreenText: '' },
        { id: 's3', durationSeconds: 5, visualPrompt: 'Presenter', voiceover: 'Hi', delivery: 'on_screen' as const, onScreenText: '' },
      ],
    };
    const oldCtx = { format: 'vertical' as const, language: 'en', voice: voiceDescription(oldBrief.narrator_voice), settings: null };
    orm.clips.set('c1', {
      id: 'c1',
      brief_id: 'brief-2',
      scene_id: 's1',
      status: 'ready',
      chosen: true,
      gcs_path: 'orgs/org-1/clip1.mp4',
      scene_fingerprint: sceneFingerprint(oldBrief.scenes[0], oldCtx),
    });
    orm.clips.set('c2', {
      id: 'c2',
      brief_id: 'brief-2',
      scene_id: 's2',
      status: 'ready',
      chosen: true,
      gcs_path: 'orgs/org-1/clip2.mp4',
      scene_fingerprint: sceneFingerprint(oldBrief.scenes[1], oldCtx),
    });
    orm.clips.set('c3', {
      id: 'c3',
      brief_id: 'brief-2',
      scene_id: 's3',
      status: 'ready',
      chosen: true,
      gcs_path: 'orgs/org-1/clip3.mp4',
      scene_fingerprint: sceneFingerprint(oldBrief.scenes[2], oldCtx),
    });

    const newBrief = {
      ...oldBrief,
      scenes: [
        { ...oldBrief.scenes[0], voiceover: 'Updated crisp voiceover' },
        { ...oldBrief.scenes[1], visualPrompt: 'Desk completely changed' },
        { ...oldBrief.scenes[2], voiceover: 'Updated on camera line' },
      ],
    };
    orm.briefs.set('brief-2', newBrief);

    const res = await syncVoiceoverClipFingerprints({
      organizationId: 'org-1',
      projectId: 'proj-1',
      briefId: 'brief-2',
      previousBrief: oldBrief,
    });

    expect(res.syncedSceneIds).toEqual(['s1']);
    expect(orm.updateAdStudioClipFingerprint).toHaveBeenCalledTimes(1);
    expect(orm.clips.get('c1')?.scene_fingerprint).toBe(sceneFingerprint(newBrief.scenes[0], oldCtx));
  });
});
