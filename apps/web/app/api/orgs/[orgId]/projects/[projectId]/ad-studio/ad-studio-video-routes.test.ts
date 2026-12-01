// @vitest-environment node
import { readFile, writeFile } from 'node:fs/promises';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  acceptInvite,
  createAdStudioClip,
  createAdStudioDemoRecording,
  createAdStudioVideo,
  createOrganizationWithOwner,
  markAdStudioDemoRecordingReady,
  createProject,
  ensureUserForFirebaseSession,
  getAdStudioBrief,
  getAdStudioClip,
  inviteMemberToOrganization,
  listAdStudioClips,
  listAdStudioUsage,
  listAdStudioVideos,
} from '@growthos/firebase-orm-models';
import { ensureFirestoreOrm } from '@/lib/firebase/firestore';
import { advanceBriefVideo, ASSEMBLY_TIMEOUT_MS, CLIP_TIMEOUT_MS, configureAdStudioRuntime, createMemoryMediaStorage, createOmniClient } from '@/lib/ad-studio/engine';
import { POST as createBrief } from './briefs/route';
import { DELETE as deleteBrief } from './briefs/[briefId]/route';
import { PUT as saveScript } from './briefs/[briefId]/script/route';
import { POST as renderScene } from './briefs/[briefId]/scenes/[sceneId]/render/route';
import { POST as editScene } from './briefs/[briefId]/scenes/[sceneId]/edit/route';
import { POST as editAll } from './briefs/[briefId]/edit-all/route';
import { POST as renderAll } from './briefs/[briefId]/render-all/route';
import { GET as renderStatus } from './briefs/[briefId]/render-status/route';
import { POST as assemble } from './briefs/[briefId]/assemble/route';
import { GET as clipMedia } from './briefs/[briefId]/clips/[clipId]/media/route';
import { DELETE as removeLogo, GET as brandLogo, POST as uploadLogo } from './brand-kit/logo/route';
import { POST as chooseClip } from './briefs/[briefId]/clips/[clipId]/choose/route';
import { GET as videoMedia } from './briefs/[briefId]/videos/[videoId]/media/route';
import { PUT as putSettings } from './settings/route';
import { PUT as putVideoSettings } from './briefs/[briefId]/video-settings/route';
import { PUT as saveVoice } from './briefs/[briefId]/voice/route';
import { PUT as saveNarrationMode } from './briefs/[briefId]/narration/route';

const { getServerSessionMock, memoryStorage, concatClipsMock, mixNarrationMock } = vi.hoisted(() => ({
  getServerSessionMock: vi.fn(),
  memoryStorage: { current: null as unknown },
  concatClipsMock: vi.fn(),
  mixNarrationMock: vi.fn(),
}));
vi.mock('@/lib/auth/get-server-session', () => ({ getServerSession: getServerSessionMock }));
vi.mock('server-only', () => ({}));

type MemoryStorage = ReturnType<typeof createMemoryMediaStorage>;
const storage = () => memoryStorage.current as MemoryStorage;

beforeAll(async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8090';
  process.env.FIREBASE_PROJECT_ID = 'demo-growthos-test';
  await ensureFirestoreOrm();
});

beforeEach(() => {
  getServerSessionMock.mockReset();
  concatClipsMock.mockReset();
  mixNarrationMock.mockReset();
  // The fake clips are not real video: "mixing" appends a marker, so a test can see the narration was laid on.
  mixNarrationMock.mockImplementation(async ({ video, narration, output }: { video: string; narration: string; output: string }) => {
    expect((await readFile(narration)).toString('ascii', 0, 4)).toBe('RIFF');
    await writeFile(output, Buffer.concat([await readFile(video), Buffer.from(NARRATED)]));
    return { tempo: 1, seconds: 1, trimmed: false, clipSeconds: 5 };
  });
  memoryStorage.current = createMemoryMediaStorage();
  // The engine's test seams stand in for GCS and ffmpeg (the engine lives in @growthos/ad-studio).
  configureAdStudioRuntime({ mediaStorage: () => memoryStorage.current as MemoryStorage, concatClips: concatClipsMock, mixNarration: mixNarrationMock });
  process.env.GEMINI_API_KEY = 'test-gemini-key';
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROWTHOS_PLATFORM_OPERATORS;
});

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
/** What the fake mixer appends to a clip it laid narration onto. */
const NARRATED = '+narration';
const TTS_MODEL = 'gemini-3.8-flash-tts';

/** 0.1 s of 24 kHz 16-bit mono silence as WAV, the speech model's answer. */
function fakeWav(): Buffer {
  const pcm = Buffer.alloc(4800);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(24000, 24);
  header.writeUInt32LE(48000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/**
 * A stand-in for Gemini Omni's HTTP API with the documented shapes: a background start returns
 * `in_progress`, the next interaction read is `completed` with the video in the model_output step,
 * the file is PROCESSING once and then ACTIVE, and the download returns bytes. The speech model
 * (same endpoint, its own model) answers at once with a WAV, or with `ttsStatus` as an error.
 */
function fakeOmni(options: { startStatus?: number; startMessage?: string; qa?: (n: number) => unknown; ttsStatus?: () => number | null; ttsMessage?: string } = {}) {
  const starts: Record<string, unknown>[] = [];
  const speech: Record<string, unknown>[] = [];
  const reviews: { parts: Record<string, unknown>[] }[] = [];
  const fileReads = new Map<string, number>();
  const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    expect(url.startsWith(BASE)).toBe(true);
    expect(url).not.toContain('test-gemini-key');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('test-gemini-key');
    if (url === `${BASE}/interactions` && init?.method === 'POST' && JSON.parse(String(init.body)).model === TTS_MODEL) {
      speech.push(JSON.parse(String(init.body)));
      const status = options.ttsStatus?.() ?? null;
      if (status) return new Response(JSON.stringify({ error: { message: options.ttsMessage ?? 'failed' } }), { status });
      return Response.json({ id: `tts_${speech.length}`, status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/wav', data: fakeWav().toString('base64') }] }] });
    }
    if (url === `${BASE}/interactions` && init?.method === 'POST') {
      if (options.startStatus) return new Response(JSON.stringify({ error: { message: options.startMessage ?? 'failed' } }), { status: options.startStatus });
      starts.push(JSON.parse(String(init.body)));
      return Response.json({ id: `v1_${starts.length}`, status: 'in_progress' });
    }
    if (url.endsWith(':generateContent') && JSON.stringify(JSON.parse(String(init?.body)).generationConfig?.responseJsonSchema ?? {}).includes('"english"')) {
      // The translator: a Hebrew shot description comes back in English.
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ english: 'A lawyer signing at a desk by the window' }) }] } }] });
    }
    if (url.endsWith(':generateContent') && options.qa) {
      const body = JSON.parse(String(init?.body)) as { contents: { parts: Record<string, unknown>[] }[] };
      reviews.push({ parts: body.contents[0].parts });
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(options.qa(reviews.length)) }] } }] });
    }
    const interaction = /\/interactions\/(v1_\d+)$/.exec(url);
    if (interaction) {
      const n = interaction[1].slice(3);
      return Response.json({ id: interaction[1], status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', uri: `${BASE}/files/f${n}:download?alt=media` }] }] });
    }
    const download = /\/files\/(f\d+):download\?alt=media$/.exec(url);
    if (download) return new Response(Buffer.from(`mp4-bytes-of-${download[1]}`), { status: 200 });
    const file = /\/files\/(f\d+)$/.exec(url);
    if (file) {
      const reads = (fileReads.get(file[1]) ?? 0) + 1;
      fileReads.set(file[1], reads);
      return Response.json({ name: `files/${file[1]}`, state: reads > 1 ? 'ACTIVE' : 'PROCESSING' });
    }
    return new Response(JSON.stringify({ error: { message: `unexpected ${url}` } }), { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, starts, speech, reviews };
}

function unique(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

async function sessionFor(email: string): Promise<DecodedIdToken> {
  const uid = unique('uid');
  await ensureUserForFirebaseSession({ firebaseUid: uid, email });
  return { uid, email } as DecodedIdToken;
}

function request(method: string, body?: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('http://localhost/api/test', {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const SCENES = [
  { id: 's1', durationSeconds: 5, visualPrompt: 'A lawyer at a desk', voiceover: 'Too much paper?', onScreenText: 'Paper?' },
  { id: 's2', durationSeconds: 8, visualPrompt: 'A phone showing a signature', voiceover: '', onScreenText: '' },
];

async function setup() {
  const ownerSession = await sessionFor(`${unique('owner')}@example.com`);
  const owner = await ensureUserForFirebaseSession({ firebaseUid: ownerSession.uid, email: ownerSession.email as string });
  const { organization } = await createOrganizationWithOwner({ name: 'Video Org', ownerUserId: owner.id });
  const { project } = await createProject({ organizationId: organization.id, name: 'Website' });
  const orgId = organization.id;
  const projectId = project.id;
  getServerSessionMock.mockResolvedValue(ownerSession);
  // Daily limits are set by a platform operator (KAN-363); here the owner is one.
  process.env.GROWTHOS_PLATFORM_OPERATORS = ownerSession.email as string;
  const created = await createBrief(
    request('POST', { name: 'Sign fast', objective: 'Trial signups', productDescription: 'E-signatures for lawyers', landingPageUrl: '', format: 'vertical', language: 'en', targetSeconds: 13 }),
    { params: Promise.resolve({ orgId, projectId }) },
  );
  const briefId = ((await created.json()) as { brief: { id: string } }).brief.id;
  expect((await saveScript(request('PUT', { scenes: SCENES }), { params: Promise.resolve({ orgId, projectId, briefId }) })).status).toBe(200);
  const p = (extra: Record<string, string> = {}) => ({ params: Promise.resolve({ orgId, projectId, briefId, ...extra }) }) as never;
  return { ownerSession, owner, orgId, projectId, briefId, p };
}

async function putVoice(ctx: Awaited<ReturnType<typeof setup>>, voice: { preset: string; description?: string }) {
  expect((await saveVoice(request('PUT', { voice }), ctx.p())).status).toBe(200);
}

type ClipJson = {
  id: string;
  sceneId: string;
  chosen?: boolean;
  status: string;
  version: number;
  kind: string;
  failureReason: string | null;
  instruction: string | null;
  qa: { status: string; issues: { kind: string; severity: string; detail: string; atSeconds: number | null }[]; transcript: string | null } | null;
};
type Listing = { clips: ClipJson[]; videos: { id: string; status: string; durationSeconds: number; clipIds: string[] }[] };

async function poll(p: ReturnType<Awaited<ReturnType<typeof setup>>['p']>): Promise<Listing> {
  const response = await renderStatus(request('GET'), p);
  expect(response.status).toBe(200);
  return (await response.json()) as Listing;
}

describe('Ad Studio video routes (KAN-231)', () => {
  it('brand logo: a project admin uploads it, previews read it, a non-image or a viewer is refused, and it can be removed', async () => {
    const ctx = await setup();
    const pp = { params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }) } as never;
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const upload = (bytes: Buffer) => {
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(bytes)]), 'logo.png');
      return new NextRequest('http://localhost/api/test', { method: 'POST', body: form });
    };
    expect((await uploadLogo(upload(Buffer.from('not an image')), pp)).status).toBe(400);
    expect((await uploadLogo(upload(png), pp)).status).toBe(201);
    const served = await brandLogo(request('GET'), pp);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await served.arrayBuffer())).toEqual(png);

    const email = `${unique('viewer')}@example.com`;
    const invitation = await inviteMemberToOrganization({ organizationId: ctx.orgId, email, role: 'viewer', invitedByUserId: ctx.owner.id });
    const viewerSession = await sessionFor(email);
    const viewer = await ensureUserForFirebaseSession({ firebaseUid: viewerSession.uid, email });
    await acceptInvite({ organizationId: ctx.orgId, membershipId: invitation.id, userId: viewer.id, callerEmailVerified: true });
    getServerSessionMock.mockResolvedValue(viewerSession);
    expect([403, 404]).toContain((await uploadLogo(upload(png), pp)).status);
    getServerSessionMock.mockResolvedValue(ctx.ownerSession);

    expect((await removeLogo(request('DELETE'), pp)).status).toBe(200);
    expect((await brandLogo(request('GET'), pp)).status).toBe(404);
  });

  it('sends a shot described in Hebrew to the video model in English, keeping the Hebrew in the script', async () => {
    const ctx = await setup();
    const { starts } = fakeOmni();
    const hebrewShot = '\u05e2\u05d5\u05e8\u05da \u05d3\u05d9\u05df \u05d7\u05d5\u05ea\u05dd \u05dc\u05d9\u05d3 \u05d7\u05dc\u05d5\u05df';
    expect((await saveScript(request('PUT', { scenes: [{ ...SCENES[0], visualPrompt: hebrewShot }, SCENES[1]] }), ctx.p())).status).toBe(200);
    expect((await renderScene(request('POST'), ctx.p({ sceneId: 's1' }))).status).toBe(200);
    expect(String(starts[0].input)).toContain('A lawyer signing at a desk by the window');
    expect(String(starts[0].input)).not.toMatch(/[\u0590-\u05ff]{4}/);
    const brief = await getAdStudioBrief(ctx.orgId, ctx.projectId, ctx.briefId);
    expect(brief.scenes[0].visualPrompt).toBe(hebrewShot);
    expect((await listAdStudioUsage(ctx.orgId, ctx.projectId)).some((row) => row.kind === 'translate')).toBe(true);
  });

  it('uses an older version the person chose in the video, until the scene is rendered again', async () => {
    const ctx = await setup();
    fakeOmni();
    const readyClip = async () => {
      const started = (await (await renderScene(request('POST'), ctx.p({ sceneId: 's1' }))).json()) as Listing;
      const id = started.clips.filter((clip) => clip.sceneId === 's1').sort((a, b) => b.version - a.version)[0].id;
      for (let i = 0; i < 4; i += 1) if ((await poll(ctx.p())).clips.find((clip) => clip.id === id)?.status === 'ready') break;
      return id;
    };
    const first = await readyClip();
    await readyClip();
    // A clip still generating cannot be chosen.
    const third = ((await (await renderScene(request('POST'), ctx.p({ sceneId: 's1' }))).json()) as Listing).clips.find((clip) => clip.version === 3);
    expect((await chooseClip(request('POST'), ctx.p({ clipId: third!.id }))).status).toBe(409);
    for (let i = 0; i < 4; i += 1) if ((await poll(ctx.p())).clips.find((clip) => clip.id === third!.id)?.status === 'ready') break;

    const chosen = (await (await chooseClip(request('POST'), ctx.p({ clipId: first }))).json()) as Listing & { clips: { id: string; chosen?: boolean }[] };
    expect(chosen.clips.filter((clip) => clip.chosen).map((clip) => clip.id)).toEqual([first]);

    // Rendering the scene again is what the person wants next: the choice is cleared.
    await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    const after = (await poll(ctx.p())) as Listing & { clips: { chosen?: boolean }[] };
    expect(after.clips.some((clip) => clip.chosen)).toBe(false);
  });

  it('renders a scene: meters it, advances generating -> ready over polls, stores it privately and streams it with ranges', async () => {
    const ctx = await setup();
    const { starts } = fakeOmni();
    const started = await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    expect(started.status).toBe(200);
    const body = (await started.json()) as Listing;
    expect(body.clips).toHaveLength(1);
    expect(body.clips[0]).toMatchObject({ sceneId: 's1', status: 'generating', version: 1, kind: 'render' });
    expect(starts[0]).toMatchObject({ model: 'gemini-omni-1.1-flash', background: true, response_format: { type: 'video', aspect_ratio: '9:16', resolution: '720p', delivery: 'uri' } });
    expect(String(starts[0].input)).toContain('[0-5s] A lawyer at a desk');
    expect(String(starts[0].input)).not.toContain('Paper?');
    expect((await listAdStudioUsage(ctx.orgId, ctx.projectId))[0]).toMatchObject({ kind: 'video_scene', units: 5, provider: 'gemini', model: 'gemini-omni-1.1-flash', outcome: 'succeeded' });

    // Poll 1: interaction completed, file still processing. Poll 2: file active, copied, ready.
    expect((await poll(ctx.p())).clips[0].status).toBe('generating');
    const clipId = body.clips[0].id;
    expect((await getAdStudioClip(ctx.orgId, ctx.projectId, ctx.briefId, clipId)).file_name).toBe('files/f1');
    const done = await poll(ctx.p());
    expect(done.clips[0]).toMatchObject({ status: 'ready' });
    const objectPath = `orgs/${ctx.orgId}/projects/${ctx.projectId}/briefs/${ctx.briefId}/clips/${clipId}.mp4`;
    // A voice-over scene: the clip itself is stored silently; unified narration is overlaid at assembly.
    expect(storage().objects.get(objectPath)?.data.toString()).toBe('mp4-bytes-of-f1');
    expect((await getAdStudioClip(ctx.orgId, ctx.projectId, ctx.briefId, clipId)).gcs_path).toBe(objectPath);

    const whole = await clipMedia(request('GET'), ctx.p({ clipId }));
    expect(whole.status).toBe(200);
    expect(whole.headers.get('content-type')).toBe('video/mp4');
    expect(await whole.text()).toBe('mp4-bytes-of-f1');
    const partial = await clipMedia(request('GET', undefined, { range: 'bytes=0-2' }), ctx.p({ clipId }));
    expect(partial.status).toBe(206);
    expect(await partial.text()).toBe('mp4');
  });

  it('checks each ready clip with AI on a status poll: a clean clip passes, a stuttered one is marked with what was heard', async () => {
    const ctx = await setup();
    const verdicts = [
      { transcript: 'Too much paper?', issues: [] },
      {
        transcript: 'ma-ma Too much paper?',
        issues: [
          { kind: 'audio', severity: 'major', detail: 'Stutter on the first word', atSeconds: 0.2 },
          { kind: 'visual', severity: 'minor', detail: 'Slight blur', atSeconds: null },
        ],
      },
    ];
    const { reviews } = fakeOmni({ qa: (n) => verdicts[n - 1] });
    await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    let listing = await poll(ctx.p());
    for (let i = 0; i < 3 && !listing.clips[0].qa; i += 1) listing = await poll(ctx.p());
    expect(listing.clips[0]).toMatchObject({ status: 'ready', qa: { status: 'passed', issues: [], transcript: 'Too much paper?' } });
    // The reviewer got the stored silent clip as video bytes, watched at 5 fps so a few mouthed words are not
    // stepped over, with the scene's future voice-over context in the prompt.
    expect(reviews[0].parts[0]).toEqual({ inlineData: { mimeType: 'video/mp4', data: Buffer.from('mp4-bytes-of-f1').toString('base64') }, videoMetadata: { fps: 5 } });
    expect(String(reviews[0].parts[1].text)).toContain('anyone in the shot visibly talking, mouthing words or moving their lips as if speaking, at any moment, is a major visual problem');
    expect(String(reviews[0].parts[1].text)).toContain('Intended future voice-over for visual timing context only: "Too much paper?"');
    expect((await listAdStudioUsage(ctx.orgId, ctx.projectId)).find((row) => row.kind === 'video_qa')).toMatchObject({ units: 1, outcome: 'succeeded' });
    // Later polls do not check the same clip again.
    await poll(ctx.p());
    expect(reviews).toHaveLength(1);

    await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    for (let i = 0; i < 4; i += 1) listing = await poll(ctx.p());
    const newest = listing.clips.find((clip) => clip.version === 2) as ClipJson;
    expect(newest.qa).toMatchObject({
      status: 'issues',
      transcript: 'ma-ma Too much paper?',
      issues: [
        { kind: 'audio', severity: 'major', detail: 'Stutter on the first word', atSeconds: 0.2 },
        { kind: 'visual', severity: 'minor', detail: 'Slight blur', atSeconds: null },
      ],
    });
  });

  it('marks clips skipped when the project turns the check off, without calling the reviewer', async () => {
    const ctx = await setup();
    const { reviews } = fakeOmni({ qa: () => ({ transcript: '', issues: [] }) });
    const saved = await putSettings(request('PUT', { dailyTextGenerations: 50, dailyVideoSeconds: 300, videoQa: { enabled: false, retries: 1 } }), {
      params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }),
    });
    expect(saved.status).toBe(200);
    await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    let listing = await poll(ctx.p());
    for (let i = 0; i < 3 && !listing.clips[0].qa; i += 1) listing = await poll(ctx.p());
    expect(listing.clips[0].qa).toMatchObject({ status: 'skipped', issues: [] });
    expect(reviews).toHaveLength(0);
  });

  it('a depleted Gemini account is reported as provider_billing, the clip reads failed, and the usage is logged', async () => {
    const ctx = await setup();
    fakeOmni({ startStatus: 402, startMessage: 'Your prepayment credits are depleted.' });
    const response = await renderScene(request('POST'), ctx.p({ sceneId: 's2' }));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'provider_failed', code: 'provider_billing' });
    const [clip] = await listAdStudioClips(ctx.orgId, ctx.projectId, ctx.briefId);
    expect(clip).toMatchObject({ status: 'failed', failure_reason: 'provider_billing' });
    expect((await listAdStudioUsage(ctx.orgId, ctx.projectId))[0]).toMatchObject({ kind: 'video_scene', units: 8, outcome: 'failed', failure_reason: 'provider_billing' });
    expect((await poll(ctx.p())).clips[0]).toMatchObject({ status: 'failed', failureReason: 'provider_billing' });
  });

  it('the daily video-seconds limit refuses a render and a whole render-all batch before calling Gemini', async () => {
    const ctx = await setup();
    expect((await putSettings(request('PUT', { dailyTextGenerations: 10, dailyVideoSeconds: 10 }), { params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }) })).status).toBe(200);
    const { fetchMock } = fakeOmni();
    const all = await renderAll(request('POST'), ctx.p());
    expect(all.status).toBe(429);
    expect(await all.json()).toMatchObject({ error: 'quota_exceeded', limitKind: 'video', used: 0, limit: 10 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await renderScene(request('POST'), ctx.p({ sceneId: 's1' }))).status).toBe(200);
    const second = await renderScene(request('POST'), ctx.p({ sceneId: 's2' }));
    expect(second.status).toBe(429);
    expect(await second.json()).toMatchObject({ used: 5, limit: 10 });
  });

  it('render-all starts every scene, refuses a second render while one is generating, and edits chain from the finished clip', async () => {
    const ctx = await setup();
    const { starts } = fakeOmni();
    const all = await renderAll(request('POST'), ctx.p());
    expect(all.status).toBe(200);
    expect(((await all.json()) as { started: number }).started).toBe(2);
    const again = await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: 'video_request', code: 'already_generating' });
    expect((await editScene(request('POST', { instruction: 'make it night' }), ctx.p({ sceneId: 's1' }))).status).toBe(409);

    await poll(ctx.p());
    const ready = await poll(ctx.p());
    expect(ready.clips.map((clip) => clip.status)).toEqual(['ready', 'ready']);

    expect((await editScene(request('POST', { instruction: '   ' }), ctx.p({ sceneId: 's1' }))).status).toBe(400);
    const edited = await editScene(request('POST', { instruction: 'make it night' }), ctx.p({ sceneId: 's1' }));
    expect(edited.status).toBe(200);
    const editClip = ((await edited.json()) as Listing).clips.find((clip) => clip.kind === 'edit');
    expect(editClip).toMatchObject({ sceneId: 's1', version: 2, status: 'generating', instruction: 'make it night' });
    expect(starts[2]).toMatchObject({ previous_interaction_id: 'v1_1', input: expect.stringContaining('make it night. Keep everything else the same.') });
    expect((await listAdStudioUsage(ctx.orgId, ctx.projectId))[0]).toMatchObject({ kind: 'video_edit', units: 5 });
  });

  it('edit-all edits every ready scene with one prompt, translates Hebrew once, preserves voice-over TTS, and enforces batch quota and RBAC', async () => {
    const ctx = await setup();
    const { fetchMock, starts, speech } = fakeOmni();

    // No ready clips yet -> 409 clip_not_editable; empty instruction -> 400.
    expect((await editAll(request('POST', { instruction: '   ' }), ctx.p())).status).toBe(400);
    expect((await editAll(request('POST', { instruction: 'Warm light' }), ctx.p())).status).toBe(409);

    // Render only s1 first -> partial edit-all edits s1 and leaves unrendered s2 untouched.
    await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    await poll(ctx.p());
    await poll(ctx.p());
    const partialRes = await editAll(request('POST', { instruction: 'Slightly brighter' }), ctx.p());
    expect(partialRes.status).toBe(200);
    expect(((await partialRes.json()) as { started: number }).started).toBe(1);

    // While s1 is generating and s2 has no ready clip, another edit-all returns 409 already_generating.
    const conflict = await editAll(request('POST', { instruction: 'Another pass' }), ctx.p());
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ error: 'video_request', code: 'already_generating' });

    // Finish s1 edit and render + finish s2 so both scenes are ready.
    await poll(ctx.p());
    await poll(ctx.p());
    await renderScene(request('POST'), ctx.p({ sceneId: 's2' }));
    await poll(ctx.p());
    await poll(ctx.p());

    // Refuse the entire 13s batch up front when only 10s remain in the daily limit.
    expect((await putSettings(request('PUT', { dailyTextGenerations: 20, dailyVideoSeconds: 20 }), { params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }) })).status).toBe(200);
    // Usage so far today: s1 render (5s) + s1 edit (5s) + s2 render (8s) = 18s -> raise limit to 28s (10s left < 13s needed).
    expect((await putSettings(request('PUT', { dailyTextGenerations: 20, dailyVideoSeconds: 28 }), { params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }) })).status).toBe(200);
    const callsBeforeQuotaRefusal = fetchMock.mock.calls.length;
    const overQuota = await editAll(request('POST', { instruction: 'Evening glow' }), ctx.p());
    expect(overQuota.status).toBe(429);
    expect(await overQuota.json()).toMatchObject({ error: 'quota_exceeded', limitKind: 'video' });
    expect(fetchMock.mock.calls.length).toBe(callsBeforeQuotaRefusal);

    // Raise limit back up and run batch edit with a Hebrew instruction (escaped: no Hebrew literals in code).
    expect((await putSettings(request('PUT', { dailyTextGenerations: 20, dailyVideoSeconds: 300 }), { params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }) })).status).toBe(200);
    const hebrewEdit = '\u05ea\u05d0\u05d5\u05e8\u05ea \u05e2\u05e8\u05d1 \u05d7\u05de\u05d4';
    const generateContentCallsBefore = fetchMock.mock.calls.filter(([u]) => String(u).endsWith(':generateContent')).length;
    const startsBefore = starts.length;
    const batch = await editAll(request('POST', { instruction: hebrewEdit }), ctx.p());
    expect(batch.status).toBe(200);
    const batchJson = (await batch.json()) as Listing & { started: number };
    expect(batchJson.started).toBe(2);

    // Translated once for the whole batch (1 :generateContent call, not 2).
    const generateContentCallsAfter = fetchMock.mock.calls.filter(([u]) => String(u).endsWith(':generateContent')).length;
    expect(generateContentCallsAfter - generateContentCallsBefore).toBe(1);

    // Chained from v1_2 (s1 v2 edit) and v1_3 (s2 v1 render), s1 keeps speechless rule, s2 does not.
    const batchStarts = starts.slice(startsBefore);
    expect(batchStarts).toHaveLength(2);
    expect(batchStarts[0]).toMatchObject({ previous_interaction_id: 'v1_2', input: expect.stringContaining('No speech of any kind') });
    expect(String(batchStarts[1].input)).not.toContain('No speech of any kind');
    expect(batchStarts[1]).toMatchObject({ previous_interaction_id: 'v1_3' });

    // Both edited clips carry the original user instruction in clip.instruction.
    const s1Latest = batchJson.clips.find((c) => c.sceneId === 's1' && c.version === 3);
    const s2Latest = batchJson.clips.find((c) => c.sceneId === 's2' && c.version === 2);
    expect(s1Latest).toMatchObject({ status: 'generating', kind: 'edit', instruction: hebrewEdit });
    expect(s2Latest).toMatchObject({ status: 'generating', kind: 'edit', instruction: hebrewEdit });

    // Poll until ready: edits remain speechless without per-clip TTS calls.
    const speechBefore = speech.length;
    await poll(ctx.p());
    const finished = await poll(ctx.p());
    expect(finished.clips.find((c) => c.id === s1Latest?.id)).toMatchObject({ status: 'ready' });
    expect(finished.clips.find((c) => c.id === s2Latest?.id)).toMatchObject({ status: 'ready' });
    expect(speech.length - speechBefore).toBe(0);

    // RBAC: a viewer cannot invoke edit-all.
    const email = `${unique('viewer')}@example.com`;
    const invitation = await inviteMemberToOrganization({ organizationId: ctx.orgId, email, role: 'viewer', invitedByUserId: ctx.owner.id });
    const viewerSession = await sessionFor(email);
    const viewer = await ensureUserForFirebaseSession({ firebaseUid: viewerSession.uid, email });
    await acceptInvite({ organizationId: ctx.orgId, membershipId: invitation.id, userId: viewer.id, callerEmailVerified: true });
    getServerSessionMock.mockResolvedValue(viewerSession);
    expect([403, 404]).toContain((await editAll(request('POST', { instruction: 'Nope' }), ctx.p())).status);
  });

  it('voice-over clips stay speechless during render/edit and receive one unified TTS narration call during assembly', async () => {
    const ctx = await setup();
    const { starts, speech } = fakeOmni();
    await putVoice(ctx, { preset: 'man_deep' });
    await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    const prompt = String(starts[0].input);
    expect(prompt).not.toContain('Too much paper?');
    expect(prompt).toContain('No speech of any kind: no narration, no dialogue, no voices');
    expect(speech).toHaveLength(0);
    await poll(ctx.p());
    const done = await poll(ctx.p());
    expect(done.clips[0]).toMatchObject({ status: 'ready' });
    expect(speech).toHaveLength(0);
    expect(mixNarrationMock).not.toHaveBeenCalled();
    const clip = await getAdStudioClip(ctx.orgId, ctx.projectId, ctx.briefId, done.clips[0].id);
    expect(clip).toMatchObject({ narration_text: 'Too much paper?', narration_voice: 'Charon' });

    // A conversational edit keeps the clip speechless with still zero per-clip TTS calls.
    await editScene(request('POST', { instruction: 'make it night' }), ctx.p({ sceneId: 's1' }));
    expect(String(starts[1].input)).toContain('make it night. Keep everything else the same.');
    expect(String(starts[1].input)).toContain('No speech of any kind');
    await poll(ctx.p());
    const edited = await poll(ctx.p());
    expect(edited.clips.find((entry) => entry.kind === 'edit')).toMatchObject({ status: 'ready', instruction: 'make it night' });
    expect(speech).toHaveLength(0);
    expect(mixNarrationMock).not.toHaveBeenCalled();

    // Render scene 2 and assemble: one single unified TTS call synthesizes the brief's voiceover and mixes it once.
    await renderScene(request('POST'), ctx.p({ sceneId: 's2' }));
    await poll(ctx.p());
    await poll(ctx.p());
    concatClipsMock.mockImplementation(async ({ clips, output }: { clips: { mute?: boolean }[]; output: string }) => {
      expect(clips.map((c) => Boolean(c.mute))).toEqual([true, false]);
      await writeFile(output, Buffer.from('joined-mp4'));
      return { durationSeconds: 13 };
    });
    const assembled = await assemble(request('POST'), ctx.p());
    expect(assembled.status).toBe(200);
    expect(speech).toHaveLength(1);
    expect(speech[0]).toMatchObject({
      model: TTS_MODEL,
      input: [{ type: 'user_input', content: [{ type: 'text', text: 'Too much paper?', annotations: [{ type: 'speech_metadata', style: expect.stringContaining('in English') }] }] }],
      generation_config: { speech_config: [{ voice: 'Charon' }] },
    });
    expect(mixNarrationMock).toHaveBeenCalledTimes(1);
    expect((await listAdStudioUsage(ctx.orgId, ctx.projectId)).filter((row) => row.kind === 'narration_tts')).toEqual([
      expect.objectContaining({ units: 1, provider: 'gemini', model: TTS_MODEL, outcome: 'succeeded' }),
    ]);
  });

  it('a person speaking on camera keeps speaking in the clip, with no separate narration during render or assembly', async () => {
    const ctx = await setup();
    const { starts, speech } = fakeOmni();
    // A mixed ad keeps each scene's own delivery (voice-over mode would turn it back into a voice-over).
    expect((await saveNarrationMode(request('PUT', { mode: 'mixed' }), ctx.p())).status).toBe(200);
    expect((await saveScript(request('PUT', { scenes: [{ ...SCENES[0], delivery: 'on_screen' }, SCENES[1]] }), ctx.p())).status).toBe(200);
    await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    expect(String(starts[0].input)).toContain('says, in English: "Too much paper?"');
    await poll(ctx.p());
    const done = await poll(ctx.p());
    expect(done.clips[0]).toMatchObject({ status: 'ready' });
    expect(speech).toHaveLength(0);
    expect(mixNarrationMock).not.toHaveBeenCalled();
    const objectPath = `orgs/${ctx.orgId}/projects/${ctx.projectId}/briefs/${ctx.briefId}/clips/${done.clips[0].id}.mp4`;
    expect(storage().objects.get(objectPath)?.data.toString()).toBe('mp4-bytes-of-f1');

    await renderScene(request('POST'), ctx.p({ sceneId: 's2' }));
    await poll(ctx.p());
    await poll(ctx.p());
    concatClipsMock.mockImplementation(async ({ output }: { output: string }) => {
      await writeFile(output, Buffer.from('onscreen-mp4'));
      return { durationSeconds: 13 };
    });
    expect((await assemble(request('POST'), ctx.p())).status).toBe(200);
    expect(speech).toHaveLength(0);
    expect(mixNarrationMock).not.toHaveBeenCalled();
  });

  it('a unified narration the speech model refuses fails assembly with its reason, is logged, and trying again works', async () => {
    const ctx = await setup();
    let billing = true;
    const { speech } = fakeOmni({ ttsStatus: () => (billing ? 402 : null), ttsMessage: 'Your prepayment credits are depleted.' });
    await renderAll(request('POST'), ctx.p());
    await poll(ctx.p());
    await poll(ctx.p());
    concatClipsMock.mockImplementation(async ({ output }: { output: string }) => {
      await writeFile(output, Buffer.from('joined-mp4'));
      return { durationSeconds: 13 };
    });

    const failed = await assemble(request('POST'), ctx.p());
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: 'provider_failed', code: 'provider_billing' });
    expect((await listAdStudioVideos(ctx.orgId, ctx.projectId, ctx.briefId))[0]).toMatchObject({ status: 'failed', failure_reason: 'provider_billing' });
    expect((await listAdStudioUsage(ctx.orgId, ctx.projectId)).find((row) => row.kind === 'narration_tts')).toMatchObject({ outcome: 'failed', failure_reason: 'provider_billing' });
    expect(speech).toHaveLength(1);
    expect(concatClipsMock).not.toHaveBeenCalled();

    billing = false;
    const retried = await assemble(request('POST'), ctx.p());
    expect(retried.status).toBe(200);
    const videos = await listAdStudioVideos(ctx.orgId, ctx.projectId, ctx.briefId);
    expect(videos[0]).toMatchObject({ status: 'ready' });
  });

  it('a unified mix that fails marks the assembled video ffmpeg_failed', async () => {
    const ctx = await setup();
    fakeOmni();
    await renderAll(request('POST'), ctx.p());
    await poll(ctx.p());
    await poll(ctx.p());
    concatClipsMock.mockImplementation(async ({ output }: { output: string }) => {
      await writeFile(output, Buffer.from('joined-mp4'));
      return { durationSeconds: 13 };
    });
    mixNarrationMock.mockRejectedValue(new Error('ffmpeg exited with code 1.'));
    const failed = await assemble(request('POST'), ctx.p());
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: 'assembly_failed', code: 'ffmpeg_failed' });
    expect((await listAdStudioVideos(ctx.orgId, ctx.projectId, ctx.briefId))[0]).toMatchObject({ status: 'failed', failure_reason: 'ffmpeg_failed' });
  });

  it('a spent daily AI allowance refuses unified narration assembly before calling TTS, while a silent brief still assembles', async () => {
    const ctx = await setup();
    const { speech } = fakeOmni();
    await renderAll(request('POST'), ctx.p());
    await poll(ctx.p());
    await poll(ctx.p());
    expect((await putSettings(request('PUT', { dailyTextGenerations: 0, dailyVideoSeconds: 300 }), { params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }) })).status).toBe(200);
    const refused = await assemble(request('POST'), ctx.p());
    expect(refused.status).toBe(429);
    expect(speech).toHaveLength(0);

    // A separate brief with silent scenes renders (uses video quota, not text/TTS) and assembles cleanly at 0 TTS quota.
    const silentRes = await createBrief(
      request('POST', { name: 'Silent cut', objective: 'Awareness', productDescription: 'E-signatures for lawyers', landingPageUrl: '', format: 'vertical', language: 'en', targetSeconds: 13 }),
      { params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }) },
    );
    const silentBriefId = ((await silentRes.json()) as { brief: { id: string } }).brief.id;
    const sp = (extra: Record<string, string> = {}) => ({ params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId, briefId: silentBriefId, ...extra }) }) as never;
    expect((await saveScript(request('PUT', { scenes: [{ ...SCENES[0], voiceover: '' }, SCENES[1]] }), sp())).status).toBe(200);
    await renderAll(request('POST'), sp());
    await poll(sp());
    await poll(sp());
    concatClipsMock.mockImplementation(async ({ output }: { output: string }) => {
      await writeFile(output, Buffer.from('silent-assembled-mp4'));
      return { durationSeconds: 13 };
    });
    expect((await assemble(request('POST'), sp())).status).toBe(200);
    expect(speech).toHaveLength(0);
  });

  it('renders with the advanced settings: the resolution in the request, style and exclusions in the prompt, edits and assembly at the same resolution', async () => {
    const ctx = await setup();
    const { starts } = fakeOmni();
    const saved = await putVideoSettings(request('PUT', { settings: { resolution: '1080p', style: 'cinematic', avoid: 'cars' } }), ctx.p());
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { brief: { videoSettings: unknown } }).brief.videoSettings).toEqual({ resolution: '1080p', style: 'cinematic', music: 'auto', avoid: 'cars' });
    expect((await putVideoSettings(request('PUT', { settings: { resolution: '8k' } }), ctx.p())).status).toBe(400);

    await renderAll(request('POST'), ctx.p());
    expect(starts[0]).toMatchObject({ response_format: { resolution: '1080p' } });
    expect(JSON.stringify(starts[0].input)).toContain('cinematic film look');
    expect(JSON.stringify(starts[0].input)).toContain('Never show any of these anywhere in the video: cars.');
    await poll(ctx.p());
    await poll(ctx.p());
    await editScene(request('POST', { instruction: 'make it night' }), ctx.p({ sceneId: 's1' }));
    expect(starts[2]).toMatchObject({ previous_interaction_id: expect.any(String), response_format: { resolution: '1080p' } });
    await poll(ctx.p());
    await poll(ctx.p());

    concatClipsMock.mockImplementation(async ({ output, resolution }: { output: string; resolution?: string }) => {
      expect(resolution).toBe('1080p');
      await writeFile(output, Buffer.from('hd'));
      return { durationSeconds: 13 };
    });
    expect((await assemble(request('POST'), ctx.p())).status).toBe(200);
    // A changed setting makes every clip out of date.
    await putVideoSettings(request('PUT', { settings: { style: 'documentary' } }), ctx.p());
    expect((await assemble(request('POST'), ctx.p())).status).toBe(409);
  });

  it('saving Hebrew general video instructions marks old clips out of date, translates once on render-all, and applies to every scene prompt', async () => {
    const ctx = await setup();
    const { fetchMock, starts } = fakeOmni();
    concatClipsMock.mockImplementation(async ({ output }: { output: string }) => {
      await writeFile(output, Buffer.from('mp4'));
      return { durationSeconds: 13 };
    });

    await renderAll(request('POST'), ctx.p());
    await poll(ctx.p());
    await poll(ctx.p());
    expect((await assemble(request('POST'), ctx.p())).status).toBe(200);

    // Save Hebrew general video instructions (escaped: no Hebrew literals in code).
    const hebrewInstructions = '\u05e9\u05d4\u05d3\u05de\u05d5\u05d9\u05d5\u05ea \u05d9\u05e8\u05d0\u05d5 \u05d9\u05e9\u05e8\u05d0\u05dc\u05d9\u05d5\u05ea';
    const saved = await putVideoSettings(request('PUT', { settings: { instructions: hebrewInstructions } }), ctx.p());
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { brief: { videoSettings: { instructions?: string } } }).brief.videoSettings.instructions).toBe(hebrewInstructions);
    expect((await getAdStudioBrief(ctx.orgId, ctx.projectId, ctx.briefId)).video_settings?.instructions).toBe(hebrewInstructions);

    // Old clips no longer match the saved instructions, so assembly is refused until re-rendered.
    expect((await assemble(request('POST'), ctx.p())).status).toBe(409);

    const generateContentCallsBefore = fetchMock.mock.calls.filter(([u]) => String(u).endsWith(':generateContent')).length;
    const startsBefore = starts.length;
    const rerendered = await renderAll(request('POST'), ctx.p());
    expect(rerendered.status).toBe(200);
    expect(((await rerendered.json()) as { started: number }).started).toBe(2);

    // Translated once for the whole batch (1 :generateContent call, not 2).
    const generateContentCallsAfter = fetchMock.mock.calls.filter(([u]) => String(u).endsWith(':generateContent')).length;
    expect(generateContentCallsAfter - generateContentCallsBefore).toBe(1);

    const batchStarts = starts.slice(startsBefore);
    expect(batchStarts).toHaveLength(2);
    for (const call of batchStarts) {
      const prompt = String(call.input);
      expect(prompt).toContain('Mandatory direction for this video (overrides any conflicting detail): A lawyer signing at a desk by the window.');
      expect(prompt).toContain('Every scene must follow: A lawyer signing at a desk by the window.');
      expect(prompt).not.toMatch(/[\u0590-\u05ff]/);
    }

    await poll(ctx.p());
    await poll(ctx.p());
    expect((await assemble(request('POST'), ctx.p())).status).toBe(200);
  });

  it('assembles the current clips in script order, streams the result, and refuses once a scene changed', async () => {
    const ctx = await setup();
    fakeOmni();
    await renderAll(request('POST'), ctx.p());
    await poll(ctx.p());
    const listing = await poll(ctx.p());
    const bySceneClip = Object.fromEntries(listing.clips.map((clip) => [clip.sceneId, clip.id]));
    concatClipsMock.mockImplementation(async ({ clips, output }: { clips: { file: string; seconds: number }[]; output: string }) => {
      expect(clips.map((clip) => clip.seconds)).toEqual([5, 8]);
      await writeFile(output, Buffer.from('assembled-mp4'));
      return { durationSeconds: 12.97 };
    });
    const response = await assemble(request('POST'), ctx.p());
    expect(response.status).toBe(200);
    const { video } = (await response.json()) as { video: { id: string; status: string; durationSeconds: number; clipIds: string[] } };
    expect(video).toMatchObject({ status: 'ready', durationSeconds: 12.97, clipIds: [bySceneClip.s1, bySceneClip.s2] });
    const media = await videoMedia(request('GET'), ctx.p({ videoId: video.id }));
    expect(await media.text()).toBe(`assembled-mp4${NARRATED}`);

    // Editing a scene's visual makes its clip out of date: nothing to assemble until it is re-rendered.
    await saveScript(request('PUT', { scenes: [{ ...SCENES[0], visualPrompt: 'A lawyer at night' }, SCENES[1]] }), ctx.p());
    const refused = await assemble(request('POST'), ctx.p());
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: 'video_request', code: 'not_ready' });
    // Only on-screen text changed: still current.
    await saveScript(request('PUT', { scenes: [{ ...SCENES[0], onScreenText: 'New caption' }, SCENES[1]] }), ctx.p());
    concatClipsMock.mockImplementation(async ({ output }: { output: string }) => {
      await writeFile(output, Buffer.from('again'));
      return { durationSeconds: 13 };
    });
    expect((await assemble(request('POST'), ctx.p())).status).toBe(200);
    expect(await listAdStudioVideos(ctx.orgId, ctx.projectId, ctx.briefId)).toHaveLength(2);
  });

  it('shows the selected moments of the product walkthrough after the first scene, framed, and records them', async () => {
    const ctx = await setup();
    const { speech } = fakeOmni();
    await renderAll(request('POST'), ctx.p());
    await poll(ctx.p());
    await poll(ctx.p());
    const recording = await createAdStudioDemoRecording({ organizationId: ctx.orgId, projectId: ctx.projectId, site: 'app.example.com', requestedBy: ctx.owner.id });
    const walkthroughPath = `orgs/${ctx.orgId}/projects/${ctx.projectId}/demo-recordings/${recording.id}.mp4`;
    await storage().upload(walkthroughPath, Buffer.from('walkthrough-mp4'), 'video/mp4');
    await markAdStudioDemoRecordingReady(recording, {
      gcsPath: walkthroughPath,
      durationSeconds: 30,
      segments: [
        { id: 'menu', startSeconds: 0, endSeconds: 4, title: 'Menu', description: '', selected: false },
        { id: 'docs', startSeconds: 4, endSeconds: 12, title: 'Documents', description: '', selected: true },
        { id: 'sign', startSeconds: 12, endSeconds: 15, title: 'Signing', description: '', selected: true },
        { id: 'more', startSeconds: 15, endSeconds: 20, title: 'More', description: '', selected: true },
      ],
    });
    concatClipsMock.mockImplementation(async ({ clips, output }: { clips: { file: string; seconds: number; startSeconds?: number; fit?: string; mute?: boolean }[]; output: string }) => {
      expect(clips.map((clip) => [clip.seconds, clip.startSeconds ?? null, clip.fit ?? null, Boolean(clip.mute)])).toEqual([
        [5, null, null, true],
        [5, 4, 'screen', true],
        [3, 12, 'screen', true],
        [8, null, null, false],
      ]);
      await writeFile(output, Buffer.from('with-demo'));
      return { durationSeconds: 21 };
    });
    expect((await assemble(request('POST'), ctx.p())).status).toBe(200);
    expect(speech).toHaveLength(1);
    expect(JSON.stringify(speech[0])).toContain('Too much paper? <long pause> Documents <long pause> Signing');
    expect(mixNarrationMock).toHaveBeenCalledTimes(1);
    const [video] = await listAdStudioVideos(ctx.orgId, ctx.projectId, ctx.briefId);
    expect(video.demo_segments).toEqual([
      { recording_id: recording.id, segment_id: 'docs', start_seconds: 4, seconds: 5 },
      { recording_id: recording.id, segment_id: 'sign', start_seconds: 12, seconds: 3 },
    ]);
  });

  it('an ffmpeg failure marks the video failed with a code', async () => {
    const ctx = await setup();
    fakeOmni();
    await renderAll(request('POST'), ctx.p());
    await poll(ctx.p());
    await poll(ctx.p());
    const { FfmpegUnavailableError } = await import('@/lib/ad-studio/engine');
    concatClipsMock.mockRejectedValue(new FfmpegUnavailableError('ffmpeg was not found'));
    const response = await assemble(request('POST'), ctx.p());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'assembly_failed', code: 'ffmpeg_unavailable' });
    expect((await listAdStudioVideos(ctx.orgId, ctx.projectId, ctx.briefId))[0]).toMatchObject({ status: 'failed', failure_reason: 'ffmpeg_unavailable' });
  });

  it('a clip stuck generating past the timeout is given up on', async () => {
    const ctx = await setup();
    const clip = await createAdStudioClip({
      organizationId: ctx.orgId,
      projectId: ctx.projectId,
      briefId: ctx.briefId,
      sceneId: 's1',
      sceneFingerprint: 'fp',
      kind: 'render',
      prompt: 'x',
      model: 'gemini-omni-1.1-flash',
      aspectRatio: '9:16',
      durationSeconds: 5,
      requestedBy: ctx.owner.id,
      now: new Date('2026-09-27T10:00:00Z'),
    });
    const omni = createOmniClient('k', { fetchImpl: vi.fn() });
    const result = await advanceBriefVideo(
      { organizationId: ctx.orgId, projectId: ctx.projectId, briefId: ctx.briefId },
      { omni, storage: storage(), runner: { ffmpegPath: 'ffmpeg', spawnImpl: vi.fn(), timeoutMs: 1 }, now: () => new Date(Date.parse('2026-09-27T10:00:00Z') + CLIP_TIMEOUT_MS + 1) },
    );
    expect(result.clips.find((entry) => entry.id === clip.id)).toMatchObject({ status: 'failed', failureReason: 'timed_out' });
  });

  it('lays the brand banner along the bottom of the assembled video, unless the project switched it off', async () => {
    const ctx = await setup();
    fakeOmni();
    await renderAll(request('POST'), ctx.p());
    await poll(ctx.p());
    await poll(ctx.p());
    const { default: sharp } = await import('sharp');
    const overlays: (string | null)[] = [];
    concatClipsMock.mockImplementation(async ({ output, overlay }: { output: string; overlay?: string | null }) => {
      overlays.push(overlay ?? null);
      if (overlay) {
        // A transparent frame with the band only at the bottom: the footage shows full-frame above it.
        const { data, info } = await sharp(overlay).raw().toBuffer({ resolveWithObject: true });
        expect([info.width, info.height]).toEqual([720, 1280]);
        const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
        expect(alpha(360, 200)).toBe(0);
        expect(alpha(360, 1100)).toBe(0);
        expect(alpha(5, 1279)).toBeGreaterThan(200);
      }
      await writeFile(output, Buffer.from('mp4'));
      return { durationSeconds: 13 };
    });
    expect((await assemble(request('POST'), ctx.p())).status).toBe(200);
    const pp = { params: Promise.resolve({ orgId: ctx.orgId, projectId: ctx.projectId }) };
    const saved = await putSettings(request('PUT', { dailyTextGenerations: 50, dailyVideoSeconds: 300, videoBrandBanner: false }), pp);
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { settings: { videoBrandBanner: boolean } }).settings.videoBrandBanner).toBe(false);
    expect((await assemble(request('POST'), ctx.p())).status).toBe(200);
    expect(overlays[0]).toEqual(expect.any(String));
    expect(overlays[1]).toBeNull();
    expect((await putSettings(request('PUT', { dailyTextGenerations: 50, dailyVideoSeconds: 300, videoBrandBanner: 'yes' }), pp)).status).toBe(400);
  });

  it('gives up on an assembly whose request died, even with no video model configured, so it can be tried again', async () => {
    const ctx = await setup();
    delete process.env.GEMINI_API_KEY;
    const long = new Date(Date.now() - ASSEMBLY_TIMEOUT_MS - 60_000);
    const video = await createAdStudioVideo({ organizationId: ctx.orgId, projectId: ctx.projectId, briefId: ctx.briefId, clipIds: [], sceneIds: [], aspectRatio: '9:16', durationSeconds: 13, requestedBy: ctx.owner.id, now: long });
    const clip = await createAdStudioClip({ organizationId: ctx.orgId, projectId: ctx.projectId, briefId: ctx.briefId, sceneId: 's1', sceneFingerprint: 'fp', kind: 'render', prompt: 'x', model: 'gemini-omni-1.1-flash', aspectRatio: '9:16', durationSeconds: 5, requestedBy: ctx.owner.id, now: new Date(Date.now() - CLIP_TIMEOUT_MS - 60_000) });
    const listing = await poll(ctx.p());
    expect(listing.videos.find((entry) => entry.id === video.id)).toMatchObject({ status: 'failed' });
    expect(listing.clips.find((entry) => entry.id === clip.id)).toMatchObject({ status: 'failed', failureReason: 'timed_out' });
    expect((await listAdStudioVideos(ctx.orgId, ctx.projectId, ctx.briefId))[0]).toMatchObject({ status: 'failed', failure_reason: 'timed_out' });
  });

  it('gates media and generation on ai.use, and deleting the brief removes its stored files', async () => {
    const ctx = await setup();
    fakeOmni();
    const listing = (await (await renderScene(request('POST'), ctx.p({ sceneId: 's1' }))).json()) as Listing;
    await poll(ctx.p());
    await poll(ctx.p());
    const clipId = listing.clips[0].id;
    expect(storage().objects.size).toBe(1);

    const email = `${unique('viewer')}@example.com`;
    const invitation = await inviteMemberToOrganization({ organizationId: ctx.orgId, email, role: 'viewer', invitedByUserId: ctx.owner.id });
    const viewerSession = await sessionFor(email);
    const viewer = await ensureUserForFirebaseSession({ firebaseUid: viewerSession.uid, email });
    await acceptInvite({ organizationId: ctx.orgId, membershipId: invitation.id, userId: viewer.id, callerEmailVerified: true });
    getServerSessionMock.mockResolvedValue(viewerSession);
    expect([403, 404]).toContain((await clipMedia(request('GET'), ctx.p({ clipId }))).status);
    expect([403, 404]).toContain((await renderScene(request('POST'), ctx.p({ sceneId: 's2' }))).status);
    expect([403, 404]).toContain((await renderStatus(request('GET'), ctx.p())).status);

    getServerSessionMock.mockResolvedValue(ctx.ownerSession);
    expect((await clipMedia(request('GET'), ctx.p({ clipId: 'nope' }))).status).toBe(404);
    expect((await deleteBrief(request('DELETE'), ctx.p())).status).toBe(200);
    expect(storage().objects.size).toBe(0);
    expect(await listAdStudioClips(ctx.orgId, ctx.projectId, ctx.briefId)).toEqual([]);
  });

  it('with no Gemini key, generation says not_configured and the status poll still lists', async () => {
    const ctx = await setup();
    delete process.env.GEMINI_API_KEY;
    const response = await renderScene(request('POST'), ctx.p({ sceneId: 's1' }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'provider_failed', code: 'not_configured' });
    expect(await poll(ctx.p())).toEqual({ clips: [], videos: [] });
  });
});
