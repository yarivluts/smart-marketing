// @vitest-environment node
import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { sceneFingerprint } from '@growthos/shared';
import { createMemoryMediaStorage } from './media-storage';
import { configureAdStudioRuntime, resetAdStudioRuntime } from './runtime';

const orm = vi.hoisted(() => {
  const briefs = new Map<string, Record<string, unknown>>();
  const clips = new Map<string, Record<string, unknown>>();
  const videos = new Map<string, Record<string, unknown>>();
  const gallery = new Map<string, Record<string, unknown>>();
  const demos = new Map<string, Record<string, unknown>>();
  const demoAccess = { current: null as Record<string, unknown> | null };

  class NotFound extends Error {}

  return {
    briefs,
    clips,
    videos,
    gallery,
    demos,
    demoAccess,
    AdStudioBriefNotFoundError: NotFound,
    getAdStudioBrief: vi.fn(async (_o: string, _p: string, id: string) => {
      const row = briefs.get(id);
      if (!row) throw new NotFound();
      return row;
    }),
    getAdStudioDemoAccess: vi.fn(async () => demoAccess.current),
    revealAdStudioDemoAccess: vi.fn(async () =>
      demoAccess.current
        ? {
            loginUrl: String(demoAccess.current.loginUrl),
            username: String(demoAccess.current.username ?? ''),
            password: String(demoAccess.current.password ?? ''),
            notes: String(demoAccess.current.notes ?? ''),
            ...(demoAccess.current.publicSite ? { publicSite: true } : {}),
          }
        : null,
    ),
    saveAdStudioBriefSitePages: vi.fn(async ({ briefId, sitePages, landingPageUrl }: { briefId: string; sitePages: unknown[]; landingPageUrl?: string | null }) => {
      const row = briefs.get(briefId);
      if (!row) throw new NotFound();
      row.site_pages = sitePages;
      if (landingPageUrl !== undefined) row.landing_page_url = landingPageUrl;
      return row;
    }),
    updateAdStudioBriefSitePageSelection: vi.fn(async ({ briefId, selectedPageIds }: { briefId: string; selectedPageIds: readonly string[] }) => {
      const row = briefs.get(briefId);
      if (!row) throw new NotFound();
      const picked = new Set(selectedPageIds);
      row.site_pages = ((row.site_pages as Record<string, unknown>[] | null) ?? []).map((entry) => ({
        ...entry,
        selected: picked.has(String(entry.id)),
      }));
      return row;
    }),
    createAdStudioGalleryAsset: vi.fn(async (params: Record<string, unknown>) => {
      const id = `gal-${gallery.size + 1}`;
      const row = {
        id,
        organization_id: params.organizationId,
        project_id: params.projectId,
        kind: params.kind,
        source: params.source,
        label: params.label,
        description: params.description,
        gcs_path: params.gcsPath,
        mime_type: params.mimeType,
        byte_size: params.byteSize,
        duration_seconds: params.durationSeconds ?? null,
        created_by: params.actorId,
        created_on: new Date().toISOString(),
        async save() {
          gallery.set(id, this);
        },
      };
      gallery.set(id, row);
      return row;
    }),
    listAdStudioGalleryAssets: vi.fn(async () => [...gallery.values()]),
    getAdStudioGalleryAsset: vi.fn(async (_o: string, _p: string, id: string) => {
      const row = gallery.get(id);
      if (!row) throw new NotFound();
      return row;
    }),
    listAdStudioClips: vi.fn(async (_o: string, _p: string, briefId: string) =>
      [...clips.values()].filter((c) => c.brief_id === briefId),
    ),
    createAdStudioClip: vi.fn(async (params: Record<string, unknown>) => {
      const id = `clip-${clips.size + 1}`;
      const row = {
        id,
        organization_id: params.organizationId,
        project_id: params.projectId,
        brief_id: params.briefId,
        scene_id: params.sceneId,
        version: clips.size + 1,
        kind: params.kind,
        status: 'generating',
        scene_fingerprint: params.sceneFingerprint,
        duration_seconds: params.durationSeconds,
        prompt: params.prompt,
        model: params.model,
        chosen: false,
        gcs_path: null,
        requested_by: params.requestedBy,
        requested_on: new Date().toISOString(),
        completed_on: null,
        narration_text: (params.narration as { text?: string } | null)?.text ?? null,
        narration_voice: (params.narration as { voice?: string } | null)?.voice ?? null,
        narration_style: (params.narration as { style?: string } | null)?.style ?? null,
      };
      clips.set(id, row);
      return row;
    }),
    markAdStudioClipReady: vi.fn(async (clip: { id: string }, { gcsPath }: { gcsPath: string }) => {
      const row = clips.get(clip.id) ?? clip;
      Object.assign(row, { status: 'ready', gcs_path: gcsPath, completed_on: new Date().toISOString() });
      return row;
    }),
    markAdStudioClipFailed: vi.fn(async (clip: { id: string }, reason: string) => {
      const row = clips.get(clip.id) ?? clip;
      Object.assign(row, { status: 'failed', failure_reason: reason });
      return row;
    }),
    chooseAdStudioClip: vi.fn(async (_o: string, _p: string, _b: string, id: string) => {
      const row = clips.get(id);
      if (!row) throw new NotFound();
      for (const other of clips.values()) {
        if (other.scene_id === row.scene_id) other.chosen = other.id === id;
      }
      return row;
    }),
    recordAdStudioClipQa: vi.fn(async (clip: { id: string }, result: Record<string, unknown>) => {
      const row = clips.get(clip.id) ?? clip;
      Object.assign(row, {
        qa_status: result.status,
        qa_issues: result.issues,
        qa_transcript: result.transcript,
        qa_model: result.model,
        qa_checked_on: new Date().toISOString(),
      });
      return row;
    }),
    listAdStudioVideos: vi.fn(async (_o: string, _p: string, briefId: string) =>
      [...videos.values()].filter((v) => v.brief_id === briefId),
    ),
    createAdStudioVideo: vi.fn(async (params: Record<string, unknown>) => {
      const id = `vid-${videos.size + 1}`;
      const row = {
        id,
        organization_id: params.organizationId,
        project_id: params.projectId,
        brief_id: params.briefId,
        clip_ids: params.clipIds,
        scene_ids: params.sceneIds,
        aspect_ratio: params.aspectRatio,
        status: 'assembling',
        failure_reason: null,
        duration_seconds: params.durationSeconds,
        gcs_path: null,
        requested_by: params.requestedBy,
        requested_on: new Date().toISOString(),
        assembled_on: null,
        demo_segments: params.demoSegments ?? null,
      };
      videos.set(id, row);
      return row;
    }),
    markAdStudioVideoReady: vi.fn(async (video: { id: string }, params: { gcsPath: string; durationSeconds: number }) => {
      const row = videos.get(video.id) ?? video;
      Object.assign(row, {
        status: 'ready',
        gcs_path: params.gcsPath,
        duration_seconds: params.durationSeconds,
        assembled_on: new Date().toISOString(),
      });
      return row;
    }),
    markAdStudioVideoFailed: vi.fn(async (video: { id: string }, reason: string) => {
      const row = videos.get(video.id) ?? video;
      Object.assign(row, { status: 'failed', failure_reason: reason });
      return row;
    }),
    listAdStudioDemoRecordings: vi.fn(async () => [...demos.values()]),
    getLatestReadyAdStudioDemoRecording: vi.fn(async () => {
      const list = [...demos.values()].filter((d) => d.status === 'ready');
      return list[0] ?? null;
    }),
    getAdStudioBrandKit: vi.fn(async () => ({
      brandName: 'Galileo Prep',
      slogan: '',
      toneOfVoice: '',
      avoidWords: [],
      colors: ['#0e6ad0'],
      logo: null,
    })),
    getAdStudioSettings: vi.fn(async () => ({
      dailyTextGenerations: 250,
      dailyVideoSeconds: 300,
      dailyImages: 40,
      videoQa: { enabled: false, retries: 0 },
      imageSize: '1K',
      videoBrandBanner: false,
      customized: false,
      lastChangedOn: null,
    })),
    assertAdStudioQuota: vi.fn(),
    recordAdStudioUsage: vi.fn(),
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
  AdStudioSiteScrollError,
  scanBriefSitePages,
  setBriefSitePageSelection,
  updateBriefSitePageNarration,
  useScrollClipForScene,
  type SitePageCapturer,
} from './site-scroll';
import { assembleBriefVideo } from './video-pipeline';
import { defaultFfmpegRunner } from './ffmpeg';

const ctx = {
  organizationId: 'org-1',
  projectId: 'proj-1',
  briefId: 'brief-1',
  actorId: 'user-1',
};

const SCENES = [
  { id: 'scene-1', visualPrompt: 'Opening hook', voiceover: 'Meet our prep platform.', onScreenText: '', durationSeconds: 5 },
  { id: 'scene-2', visualPrompt: 'Closing offer', voiceover: 'Start practicing free today.', onScreenText: '', durationSeconds: 5 },
];

function fakeMp4(tag: string): Buffer {
  return Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from(`ftypisom-${tag}`)]);
}

async function tallPng(): Promise<Buffer> {
  return sharp({
    create: { width: 430, height: 1800, channels: 3, background: { r: 245, g: 247, b: 252 } },
  })
    .png()
    .toBuffer();
}

describe('ad-studio site scroll capture & video integration', () => {
  beforeEach(() => {
    orm.briefs.clear();
    orm.clips.clear();
    orm.videos.clear();
    orm.gallery.clear();
    orm.demos.clear();
    orm.demoAccess.current = null;
    process.env.GROWTHOS_VAULT_KEYS = JSON.stringify({
      currentKeyId: 'v1',
      keys: { v1: randomBytes(32).toString('base64') },
    });
    vi.clearAllMocks();

    orm.briefs.set('brief-1', {
      id: 'brief-1',
      organization_id: 'org-1',
      project_id: 'proj-1',
      name: 'Galileo Gifted Prep Ad',
      objective: 'More students practicing gifted exam questions online',
      product_description: 'Interactive gifted exam practice questions and step-by-step solutions',
      landing_page_url: 'https://galileo.example.com/he',
      video_format: 'vertical',
      language: 'he',
      target_seconds: 20,
      narrator_voice: null,
      video_settings: { resolution: '720p' },
      scenes: SCENES,
      site_pages: null,
    });
  });

  afterEach(() => {
    delete process.env.GROWTHOS_VAULT_KEYS;
    resetAdStudioRuntime();
  });

  it('refuses bare scans with demo_access_required when neither Demo Access nor explicit siteUrl is set', async () => {
    const storage = createMemoryMediaStorage();
    await expect(scanBriefSitePages(ctx, { storage })).rejects.toMatchObject({
      code: 'demo_access_required',
    });
  });

  it('scans explicit inside-product URLs, skips sales/pricing pages, renders scroll videos, and updates selection', async () => {
    const storage = createMemoryMediaStorage();
    const png = await tallPng();
    const capturer: SitePageCapturer = vi.fn(async ({ urls }) =>
      urls.map((url) => ({
        url,
        title: url.includes('samples') ? 'Sample Questions' : 'Course Preview Questions',
        screenshot: png,
        links: url.includes('/courses/1/preview')
          ? [
              { url: 'https://galileo.example.com/he/pricing', text: 'Pricing Plans' },
              { url: 'https://galileo.example.com/he/about', text: 'About Us' },
              { url: 'https://galileo.example.com/he/samples', text: 'Interactive sample questions' },
            ]
          : [],
      })),
    );
    const renderScrollingVideo = vi.fn(async ({ output, durationSeconds }: { output: string; durationSeconds: number }) => {
      await writeFile(output, fakeMp4(`scroll-${durationSeconds}`));
      return { durationSeconds };
    });
    configureAdStudioRuntime({
      demoAddressCheck: async () => undefined,
      sitePageCapturer: capturer,
      renderScrollingVideo,
    });

    const pages = await scanBriefSitePages(
      { ...ctx, siteUrl: 'https://galileo.example.com/he/courses/1/preview' },
      { storage },
    );
    expect(pages).toHaveLength(2);
    expect(pages.every((p) => !p.url.includes('/pricing') && !p.url.includes('/about'))).toBe(true);
    expect(pages[0]?.kind).toBe('product');
    expect(pages[0]?.fromDemoAccess).toBe(false);
    expect(pages[0]?.hasNarrationAudio).toBe(false);
    expect(pages[0]?.screenshotUrl).toMatch(/\/site-pages\/.*\/media\?kind=image$/);
    expect(pages[0]?.videoUrl).toMatch(/\/site-pages\/.*\/media\?kind=video$/);

    const updated = await setBriefSitePageSelection({
      organizationId: ctx.organizationId,
      projectId: ctx.projectId,
      briefId: ctx.briefId,
      selectedPageIds: [pages[1]!.id],
    });
    expect(updated.map((p) => p.selected)).toEqual([false, true]);
  });

  it('signs in via Demo Access, captures inside-product screens, writes & vocalizes Hebrew narration, mixes TTS audio, and supports inline narration edits', async () => {
    const storage = createMemoryMediaStorage();
    const png = await tallPng();
    orm.demoAccess.current = {
      loginUrl: 'https://galileo.example.com/he/auth',
      username: 'demo@galileo.example.com',
      password: 'SecretDemoPassword!',
      notes: 'Open course preview questions and samples',
    };

    const capturer: SitePageCapturer = vi.fn(async ({ credentials, decideProductStep, onAuthenticatedSite }) => {
      expect(credentials).toMatchObject({
        loginUrl: 'https://galileo.example.com/he/auth',
        username: 'demo@galileo.example.com',
        password: 'SecretDemoPassword!',
      });
      onAuthenticatedSite?.('https://galileo.example.com/he/dashboard');
      if (decideProductStep) {
        const decision = await decideProductStep({
          step: 0,
          maxSteps: 7,
          capturedUrls: [],
          url: 'https://galileo.example.com/he/courses/c1/preview',
          title: 'Preview Test Questions',
          headings: ['Logic Question 1'],
          textExcerpt: 'Choose the shape that completes the matrix pattern.',
          clickables: [],
          links: [{ url: 'https://galileo.example.com/he/samples', text: 'Sample Questions' }],
        });
        expect(decision.action).toBe('capture');
      }
      return [
        {
          url: 'https://galileo.example.com/he/courses/c1/preview',
          title: 'Course Preview Questions',
          screenshot: png,
          links: [],
          textExcerpt: 'Interactive shape matrices with explanations.',
          kind: 'product',
          relevanceReason: 'Real course exam question screen',
        },
        {
          url: 'https://galileo.example.com/he/samples',
          title: 'Interactive Samples',
          screenshot: png,
          links: [],
          textExcerpt: 'Try live questions before starting the course.',
          kind: 'product',
          relevanceReason: 'Live sample test screen',
        },
      ];
    });

    const renderScrollingVideo = vi.fn(async ({ output, durationSeconds }: { output: string; durationSeconds: number }) => {
      await writeFile(output, fakeMp4(`scroll-${durationSeconds}`));
      return { durationSeconds };
    });
    const mixSpy = vi.fn(async ({ output }: { output: string }) => {
      await writeFile(output, fakeMp4('narrated-scroll'));
      return { tempo: 1, seconds: 4, trimmed: false, clipSeconds: 4 };
    });
    configureAdStudioRuntime({
      demoAddressCheck: async () => undefined,
      sitePageCapturer: capturer,
      renderScrollingVideo,
      mixNarration: mixSpy,
    });

    const heLine1 = '\u05E9\u05D0\u05DC\u05D5\u05EA \u05DC\u05D3\u05D5\u05D2\u05DE\u05D4 \u05D1\u05EA\u05D5\u05DA \u05D4\u05E7\u05D5\u05E8\u05E1.';
    const heLine2 = '\u05EA\u05E8\u05D2\u05D5\u05DC \u05DE\u05DC\u05D0 \u05E2\u05DD \u05D4\u05E1\u05D1\u05E8\u05D9\u05DD \u05D1\u05D1\u05D9\u05EA.';
    const heNikud1 = '\u05E9\u05C1\u05B0\u05D0\u05B5\u05DC\u05D5\u05B9\u05EA \u05DC\u05B0\u05D3\u05D5\u05BC\u05D2\u05B0\u05DE\u05B8\u05D4 \u05D1\u05BC\u05B0\u05EA\u05D5\u05B9\u05DA\u05B0 \u05D4\u05B7\u05E7\u05BC\u05D5\u05BC\u05E8\u05B0\u05E1.';
    const heNikud2 = '\u05EA\u05BC\u05B4\u05E8\u05B0\u05D2\u05BC\u05D5\u05BC\u05DC \u05DE\u05B8\u05DC\u05B5\u05D0 \u05E2\u05B4\u05DD \u05D4\u05B6\u05E1\u05B0\u05D1\u05BC\u05B5\u05E8\u05B4\u05D9\u05DD \u05D1\u05BC\u05B7\u05D1\u05BC\u05B7\u05D9\u05B4\u05EA.';

    const llm = {
      provider: 'gemini',
      model: 'gemini-3-flash',
      generateJson: vi.fn(async ({ system }: { system: string }) => {
        if (system.includes('INSIDE-THE-PRODUCT screens')) {
          return { action: 'capture', title: 'Preview Test Questions', reason: 'Shows real questions' };
        }
        if (system.includes('voice-over narration lines')) {
          return {
            lines: [
              { id: 'p-1', voiceover: heLine1 },
              { id: 'p-2', voiceover: heLine2 },
            ],
          };
        }
        if (system.includes('verdict') || system.includes('review') || system.includes('nikud') || system.includes('correct')) {
          return {
            lines: [
              { id: 'p-1', verdict: 'ok', pronunciation: heNikud1 },
              { id: 'p-2', verdict: 'ok', pronunciation: heNikud2 },
            ],
          };
        }
        return {
          lines: [
            { id: 'p-1', pronunciation: heNikud1 },
            { id: 'p-2', pronunciation: heNikud2 },
          ],
        };
      }),
    };
    const tts = {
      model: 'gemini-3.8-flash-tts',
      synthesize: vi.fn(async () => Buffer.from('RIFF-fake-wav')),
    };

    const pages = await scanBriefSitePages(ctx, { storage, llm: llm as never, tts });
    expect(pages).toHaveLength(2);
    expect(pages.every((p) => p.fromDemoAccess)).toBe(true);
    expect(pages.every((p) => p.hasNarrationAudio)).toBe(true);
    expect(pages[0]?.voiceover).toBe(heLine1);
    expect(tts.synthesize).not.toHaveBeenCalled();
    expect(mixSpy).not.toHaveBeenCalled();

    // Must never overwrite marketing landing_page_url with demoAccess loginUrl.
    const storedBrief = orm.briefs.get('brief-1')!;
    expect(storedBrief.landing_page_url).toBe('https://galileo.example.com/he');

    // Editing narration to empty preserves voiceover: '' explicitly so assembly does not re-generate audio.
    const silentPages = await updateBriefSitePageNarration(
      { ...ctx, pageId: pages[0]!.id, voiceover: '' },
      { storage, llm: llm as never, tts },
    );
    expect(silentPages[0]?.voiceover).toBe('');
    expect(silentPages[0]?.hasNarrationAudio).toBe(false);
    const updatedStoredPages = storedBrief.site_pages as { voiceover?: string }[];
    expect(updatedStoredPages[0]?.voiceover).toBe('');
  });

  it('redacts demo password from logs when capturer throws an unexpected error', async () => {
    const storage = createMemoryMediaStorage();
    const secret = 'SuperSecret123!';
    orm.demoAccess.current = {
      loginUrl: 'https://galileo.example.com/he/auth',
      username: 'user@example.com',
      password: secret,
      notes: '',
    };
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    configureAdStudioRuntime({
      demoAddressCheck: async () => undefined,
      sitePageCapturer: async () => {
        throw new Error(`Navigation blew up with ${secret}`);
      },
    });

    await expect(scanBriefSitePages(ctx, { storage })).rejects.toMatchObject({ code: 'site_unreachable' });
    const logged = JSON.stringify(errSpy.mock.calls);
    expect(logged).not.toContain(secret);
    expect(logged).toContain('[redacted]');
    errSpy.mockRestore();
  });

  it('rejects invalid URLs and private/blocked addresses', async () => {
    const storage = createMemoryMediaStorage();
    await expect(scanBriefSitePages({ ...ctx, siteUrl: 'not a url' }, { storage })).rejects.toMatchObject({
      code: 'invalid_url',
    });
    let caught: unknown;
    try {
      await scanBriefSitePages({ ...ctx, siteUrl: 'https://127.0.0.1/admin' }, { storage });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(AdStudioSiteScrollError);
    expect((caught as AdStudioSiteScrollError).code).toBe('address_blocked');
  });

  it('turns a scanned page, gallery image, or uploaded screenshot into a scene clip with 0 AI quota and optional TTS', async () => {
    const storage = createMemoryMediaStorage();
    const png = await tallPng();
    configureAdStudioRuntime({
      demoAddressCheck: async () => undefined,
      sitePageCapturer: async ({ urls }) =>
        urls.map((url) => ({
          url,
          title: 'Product Overview',
          screenshot: png,
          links: [],
        })),
      renderScrollingVideo: async ({ output, durationSeconds }) => {
        await writeFile(output, fakeMp4('rendered'));
        return { durationSeconds };
      },
      mixNarration: async ({ output }) => {
        await writeFile(output, fakeMp4('narrated'));
        return { tempo: 1, seconds: 4, trimmed: false, clipSeconds: 4 };
      },
    });

    const pages = await scanBriefSitePages(
      { ...ctx, siteUrl: 'https://galileo.example.com/courses/c1' },
      { storage },
    );

    const fromPage = await useScrollClipForScene({ ...ctx, sceneId: 'scene-1' }, { sitePageId: pages[0]!.id }, { storage });
    expect(fromPage.clip.kind).toBe('upload');
    expect(fromPage.clip.chosen).toBe(true);
    expect(orm.assertAdStudioQuota).not.toHaveBeenCalled();

    const brief = orm.briefs.get('brief-1')!;
    brief.scenes = [
      SCENES[0],
      { ...SCENES[1], voiceover: 'Sign documents in ten seconds flat.' },
    ];
    const tts = {
      model: 'gemini-3.8-flash-tts',
      synthesize: vi.fn(async () => Buffer.from('RIFF-fake-wav')),
    };
    const fromUpload = await useScrollClipForScene(
      { ...ctx, sceneId: 'scene-2' },
      { bytes: png, fileName: 'landing-full.png', alsoSaveToGallery: true },
      { storage, tts },
    );
    expect(fromUpload.clip.chosen).toBe(true);
    expect(tts.synthesize).not.toHaveBeenCalled();
    const clipRecord = orm.clips.get(fromUpload.clip.id)!;
    expect(clipRecord.narration_text).toBe('Sign documents in ten seconds flat.');
    expect(storage.objects.get(String(clipRecord.gcs_path))?.data.toString()).toContain('ftypisom-rendered');
    expect(orm.gallery.size).toBe(2);

    const galleryItem = [...orm.gallery.values()][0]!;
    const fromGallery = await useScrollClipForScene(
      { ...ctx, sceneId: 'scene-1' },
      { source: { type: 'gallery', assetId: String(galleryItem.id) } },
      { storage },
    );
    expect(fromGallery.clip.status).toBe('ready');
  });

  it('does NOT auto-scan landing_page_url when Demo Access is absent during assembly, and splices narrated scroll clips when Demo Access is set', async () => {
    const storage = createMemoryMediaStorage();
    const png = await tallPng();
    const concatSpy = vi.fn(async ({ output }: { clips: readonly { file: string; seconds: number }[]; output: string }) => {
      await writeFile(output, fakeMp4('final-assembled'));
      return { durationSeconds: 18 };
    });

    const capturerSpy = vi.fn(async ({ urls }: { urls: readonly string[] }) =>
      urls.map((url) => ({
        url,
        title: 'Inside Questions',
        screenshot: png,
        links: [{ url: 'https://galileo.example.com/he/samples', text: 'Sample Questions' }],
      })),
    );

    configureAdStudioRuntime({
      demoAddressCheck: async () => undefined,
      sitePageCapturer: capturerSpy,
      renderScrollingVideo: async ({ output, durationSeconds }) => {
        await writeFile(output, fakeMp4('scroll-page'));
        return { durationSeconds };
      },
      mixNarration: async ({ output }) => {
        await writeFile(output, fakeMp4('scroll-narrated'));
        return { tempo: 1, seconds: 4, trimmed: false, clipSeconds: 4 };
      },
      concatClips: concatSpy,
    });

    const brief = orm.briefs.get('brief-1')!;
    const vCtx = { format: 'vertical' as const, language: 'he', voice: null, settings: brief.video_settings as { resolution: '720p' } };
    for (let i = 0; i < SCENES.length; i += 1) {
      const scene = SCENES[i]!;
      const clipId = `ready-clip-${i + 1}`;
      const clipPath = `orgs/org-1/projects/proj-1/ad-studio/brief-1/clips/${clipId}.mp4`;
      await storage.upload(clipPath, fakeMp4(`scene-${i + 1}`), 'video/mp4');
      orm.clips.set(clipId, {
        id: clipId,
        organization_id: 'org-1',
        project_id: 'proj-1',
        brief_id: 'brief-1',
        scene_id: scene.id,
        version: 1,
        kind: 'render',
        status: 'ready',
        scene_fingerprint: sceneFingerprint(scene, vCtx),
        duration_seconds: scene.durationSeconds,
        prompt: scene.visualPrompt,
        chosen: true,
        gcs_path: clipPath,
        requested_on: '2026-11-18T00:00:00.000Z',
        completed_on: '2026-11-18T00:00:05.000Z',
      });
    }

    // Without Demo Access, assembly must NOT auto-scan the public marketing homepage.
    await assembleBriefVideo(ctx, { storage, runner: defaultFfmpegRunner() });
    expect(capturerSpy).not.toHaveBeenCalled();
    expect(concatSpy.mock.calls[0]?.[0]?.clips).toHaveLength(2);

    // With Demo Access set, assembly auto-scans inside the product and splices narrated scroll clip.
    concatSpy.mockClear();
    orm.demoAccess.current = {
      loginUrl: 'https://galileo.example.com/he/auth',
      username: 'demo@galileo.example.com',
      password: 'SecretDemoPassword!',
      notes: 'Show questions',
    };
    const tts = {
      model: 'gemini-3.8-flash-tts',
      synthesize: vi.fn(async () => Buffer.from('RIFF-fake-wav')),
    };
    const assembled = await assembleBriefVideo(ctx, { storage, runner: defaultFfmpegRunner(), tts });
    expect(assembled.status).toBe('ready');
    expect(capturerSpy).toHaveBeenCalledTimes(1);
    expect(tts.synthesize).toHaveBeenCalledTimes(1);
    const unifiedPrompt = String((tts.synthesize.mock.calls[0]?.[0] as { text?: string } | undefined)?.text ?? '');
    expect(unifiedPrompt).toContain('<long pause>');
    expect(unifiedPrompt).toContain(SCENES[0]!.voiceover);
    const passedClips = concatSpy.mock.calls[0]?.[0]?.clips ?? [];
    expect(passedClips).toHaveLength(3);
    expect(passedClips[1]?.file).toContain('site-scroll-');
  });

  it('respects explicitly cleared site-page voiceover during assembly and dubs walkthrough demo inserts starting at 0s', async () => {
    const storage = createMemoryMediaStorage();
    const png = await tallPng();
    const concatSpy = vi.fn(async ({ output }: { clips: readonly { file: string; seconds: number }[]; output: string }) => {
      await writeFile(output, fakeMp4('final-assembled'));
      return { durationSeconds: 15 };
    });
    const mixSpy = vi.fn(async ({ output }: { output: string }) => {
      await writeFile(output, fakeMp4('walkthrough-narrated'));
      return { tempo: 1, seconds: 5, trimmed: false, clipSeconds: 5 };
    });
    configureAdStudioRuntime({
      mixNarration: mixSpy,
      concatClips: concatSpy,
    });

    const brief = orm.briefs.get('brief-1')!;
    const vCtx = { format: 'vertical' as const, language: 'he', voice: null, settings: brief.video_settings as { resolution: '720p' } };
    for (let i = 0; i < SCENES.length; i += 1) {
      const scene = SCENES[i]!;
      const clipId = `ready-clip-${i + 1}`;
      const clipPath = `orgs/org-1/projects/proj-1/ad-studio/brief-1/clips/${clipId}.mp4`;
      await storage.upload(clipPath, fakeMp4(`scene-${i + 1}`), 'video/mp4');
      orm.clips.set(clipId, {
        id: clipId,
        organization_id: 'org-1',
        project_id: 'proj-1',
        brief_id: 'brief-1',
        scene_id: scene.id,
        version: 1,
        kind: 'render',
        status: 'ready',
        scene_fingerprint: sceneFingerprint(scene, vCtx),
        duration_seconds: scene.durationSeconds,
        prompt: scene.visualPrompt,
        chosen: true,
        gcs_path: clipPath,
        requested_on: '2026-11-18T00:00:00.000Z',
        completed_on: '2026-11-18T00:00:05.000Z',
      });
    }

    // 1. Explicitly cleared voiceover ('') must NOT trigger narration regeneration or TTS during assembly.
    await storage.upload('orgs/org-1/projects/proj-1/ad-studio/brief-1/site-pages/p-silent.png', png, 'image/png');
    await storage.upload('orgs/org-1/projects/proj-1/ad-studio/brief-1/site-pages/p-silent.mp4', fakeMp4('silent-scroll'), 'video/mp4');
    brief.site_pages = [
      {
        id: 'p-silent',
        url: 'https://galileo.example.com/he/samples',
        title: 'Sample Questions',
        kind: 'product',
        relevanceReason: 'Inside-the-product sample view',
        screenshotGcsPath: 'orgs/org-1/projects/proj-1/ad-studio/brief-1/site-pages/p-silent.png',
        scrollVideoGcsPath: 'orgs/org-1/projects/proj-1/ad-studio/brief-1/site-pages/p-silent.mp4',
        durationSeconds: 4,
        selected: true,
        capturedOn: '2026-11-28T00:00:00.000Z',
        voiceover: '',
        fromDemoAccess: true,
        narratedVoice: null,
      },
    ];
    const ttsSilent = {
      model: 'gemini-3.8-flash-tts',
      synthesize: vi.fn(async () => Buffer.from('RIFF-fake-wav')),
    };
    const llmSilent = {
      provider: 'gemini',
      model: 'gemini-3-flash',
      generateJson: vi.fn(),
    };
    await assembleBriefVideo(ctx, { storage, runner: defaultFfmpegRunner(), tts: ttsSilent, llm: llmSilent as never });
    expect(ttsSilent.synthesize).toHaveBeenCalledTimes(1);
    expect(ttsSilent.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Meet our prep platform. <long pause> Start practicing free today.',
      }),
    );
    expect(llmSilent.generateJson).toHaveBeenCalledTimes(1);
    expect(String((llmSilent.generateJson.mock.calls[0]?.[0] as { user?: string } | undefined)?.user ?? '')).not.toContain('p-silent');

    // 2. Ready walkthrough demo insert starting at startSeconds: 0 streams via concatClips and joins unified TTS.
    concatSpy.mockClear();
    mixSpy.mockClear();
    await storage.upload('orgs/org-1/projects/proj-1/ad-studio/demo/rec-1.mp4', fakeMp4('raw-walkthrough'), 'video/mp4');
    orm.demos.set('rec-1', {
      id: 'rec-1',
      status: 'ready',
      gcs_path: 'orgs/org-1/projects/proj-1/ad-studio/demo/rec-1.mp4',
      duration_seconds: 12,
      segments: [
        {
          id: 'seg-1',
          start_seconds: 0,
          end_seconds: 5,
          selected: true,
          title: 'Interactive question bank',
          description: 'Interactive question bank inside the course.',
        },
      ],
    });
    const trimSpy = vi.fn((_cmd: string, args: string[]) => {
      const child = new EventEmitter() as EventEmitter & {
        stderr: EventEmitter;
        kill: () => boolean;
      };
      child.stderr = new EventEmitter();
      child.kill = () => true;
      const outPath = args[args.length - 1]!;
      void writeFile(outPath, fakeMp4('slice-0-5')).then(() => {
        child.emit('close', 0);
      });
      return child;
    });
    const ttsDemo = {
      model: 'gemini-3.8-flash-tts',
      synthesize: vi.fn(async () => Buffer.from('RIFF-demo-wav')),
    };
    const heDemoLine = '\u05DE\u05D0\u05D2\u05E8 \u05E9\u05D0\u05DC\u05D5\u05EA \u05D0\u05D9\u05E0\u05D8\u05E8\u05D0\u05E7\u05D8\u05D9\u05D1\u05D9 \u05D1\u05EA\u05D5\u05DA \u05D4\u05E7\u05D5\u05E8\u05E1.';
    const heDemoNikud = '\u05DE\u05B7\u05D0\u05B2\u05D2\u05BC\u05B7\u05E8 \u05E9\u05C1\u05B0\u05D0\u05B5\u05DC\u05D5\u05B9\u05EA \u05D0\u05B4\u05D9\u05E0\u05B0\u05D8\u05B6\u05E8\u05B0\u05D0\u05B7\u05E7\u05B0\u05D8\u05B4\u05D9\u05D1\u05B4\u05D9 \u05D1\u05BC\u05B0\u05EA\u05D5\u05B9\u05DA\u05B0 \u05D4\u05B7\u05E7\u05BC\u05D5\u05BC\u05E8\u05B0\u05E1.';
    orm.demos.get('rec-1')!.segments = [
      {
        id: 'seg-1',
        start_seconds: 0,
        end_seconds: 5,
        selected: true,
        title: 'Question bank',
        description: heDemoLine,
      },
    ];
    const llmDemo = {
      provider: 'gemini',
      model: 'gemini-3-flash',
      generateJson: vi.fn(async () => ({
        lines: [{ id: 'demo:seg-1', verdict: 'ok', pronunciation: heDemoNikud }],
      })),
    };

    const assembledDemo = await assembleBriefVideo(ctx, {
      storage,
      runner: { ffmpegPath: 'ffmpeg', spawnImpl: trimSpy as never, timeoutMs: 30_000 },
      tts: ttsDemo,
      llm: llmDemo as never,
    });
    expect(assembledDemo.status).toBe('ready');
    expect(trimSpy.mock.calls.filter(([, args]) => args.includes('-ss'))).toHaveLength(0);
    expect(ttsDemo.synthesize).toHaveBeenCalledTimes(1);
    expect(ttsDemo.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({
        text: `Meet our prep platform. <long pause> ${heDemoNikud} <long pause> Start practicing free today.`,
      }),
    );
    expect(mixSpy).toHaveBeenCalledTimes(1);
    const demoPassedClips = (concatSpy.mock.calls[0]?.[0]?.clips ?? []) as {
      file: string;
      seconds: number;
      startSeconds?: number;
      fit?: string;
      mute?: boolean;
    }[];
    expect(demoPassedClips).toHaveLength(3);
    expect(demoPassedClips[1]?.file).toContain('walkthrough.mp4');
    expect(demoPassedClips[1]?.startSeconds).toBe(0);
    expect(demoPassedClips[1]?.fit).toBe('screen');
    expect(demoPassedClips.every((c) => c.mute === true)).toBe(true);
  });
});
