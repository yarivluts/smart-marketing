import {
  connectFirestoreOrmAdmin,
  createAdStudioDemoRecording,
  createOrganizationWithOwner,
  markAdStudioDemoRecordingReady,
  createProject,
  ensureUserForFirebaseSession,
  listAuditLogEntriesForOrg,
} from '@growthos/firebase-orm-models';
import { configureAdStudioRuntime, createMemoryMediaStorage } from '@growthos/ad-studio';
import { registerMcpAdStudioTools } from './mcp-ad-studio-tools';
import type { McpAuthContext } from './mcp-auth.guard';
import type { ToolResult } from './mcp-tools';

/**
 * The Ad Studio over MCP, end to end against the Firestore emulator: an API-key agent creates an ad,
 * writes and renders image ideas, looks at an image, changes it, runs the autopilot to finished
 * creatives, and is refused what only a human may do (sending creatives to an ad platform). Google's
 * APIs are stood in for by a fetch stub with their documented shapes.
 */

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7]);
// Hebrew as escapes (no Hebrew in code files): "shalom", plain and with full nikud.
const PLAIN_WORD = '\u05e9\u05dc\u05d5\u05dd';
const VOCALIZED_WORD = '\u05e9\u05c1\u05b8\u05dc\u05d5\u05b9\u05dd';

beforeAll(async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8100';
  process.env.FIREBASE_PROJECT_ID = 'demo-growthos-test';
  await connectFirestoreOrmAdmin({ projectId: 'demo-growthos-test' });
});

let fetchSpy: jest.SpyInstance;

beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  delete process.env.ANTHROPIC_API_KEY;
  const storage = createMemoryMediaStorage();
  configureAdStudioRuntime({ mediaStorage: () => storage });
  fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    if (url.endsWith(':generateContent')) {
      const schema = JSON.stringify((body?.generationConfig as { responseJsonSchema?: unknown })?.responseJsonSchema ?? {});
      const prompt = (body?.contents as { parts: { text: string }[] }[] | undefined)?.[0]?.parts?.[0]?.text ?? '';
      if (schema.includes('"key"')) {
        // The copywriter: one entry per creative it was asked about.
        const targets = JSON.parse(prompt.split('\n').at(-1) as string) as { key: string }[];
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items: targets.map((target) => ({ key: target.key, headline: `Head ${target.key}`.slice(0, 30), primaryText: 'Sign from WhatsApp.', description: '' })) }) }] } }] });
      }
      if (schema.includes('"lines"')) {
        // The vocalizer: every line comes back with its nikud; the independent check then finds it right.
        const lines = JSON.parse(prompt.trim().split('\n').at(-1) as string) as { id: string; text: string; pronunciation: string }[];
        const checking = prompt.includes('Lines to check');
        const answer = lines.map((line) => (checking ? { id: line.id, verdict: 'ok', pronunciation: line.pronunciation } : { id: line.id, pronunciation: line.text.split(PLAIN_WORD).join(VOCALIZED_WORD) }));
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ lines: answer }) }] } }] });
      }
      if (schema.includes('"headlines"')) {
        // The search-ad writer: one headline too long, which the engine fits to 30 characters.
        const answer = { headlines: ['Electronic signature for every lawyer', 'Sign PDF online', 'Start free'], descriptions: ['Send on WhatsApp, signed in a minute.', 'Legally binding e-signatures.'], path1: 'sign now', path2: '' };
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
      }
      const answer = schema.includes('"concepts"')
        ? // "free": the model draws the headline, so the stand-in bytes (not a decodable picture) come back as made.
          { concepts: [{ visualPrompt: 'A lawyer signing on a phone', headline: 'Sign in 30 seconds', formats: ['square'], style: 'free' }] }
        : { title: 't', scenes: [{ durationSeconds: 5, visualPrompt: 'A desk', voiceover: '', onScreenText: '' }] };
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
    }
    if (url === `${BASE}/interactions` && body?.model === 'gemini-3.1-flash-image') {
      return Response.json({ id: 'img', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/png', data: PNG.toString('base64') }] }] });
    }
    return new Response(JSON.stringify({ error: { message: `unexpected ${url}` } }), { status: 404 });
  });
});

afterEach(() => {
  fetchSpy.mockRestore();
  delete process.env.GEMINI_API_KEY;
});

function unique(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

async function setup(scopes: string[]) {
  const owner = await ensureUserForFirebaseSession({ firebaseUid: unique('uid'), email: `${unique('owner')}@example.com` });
  const { organization } = await createOrganizationWithOwner({ name: 'MCP Ad Studio Org', ownerUserId: owner.id });
  const { project } = await createProject({ organizationId: organization.id, name: 'Website' });
  const auth = { organizationId: organization.id, projectId: project.id, principalKind: 'api_key', scopes, apiKeyId: 'key-1' } as unknown as McpAuthContext;
  // The same project over an OAuth connection approved by the owner (a person, not a key).
  const asOwner = () => connect({ organizationId: organization.id, projectId: project.id, principalKind: 'oauth', userId: owner.id, grantId: 'grant-1', clientId: 'client-1' } as McpAuthContext);
  return { auth, ...connect(auth), asOwner, owner, orgId: organization.id };
}

function connect(auth: McpAuthContext) {
  const handlers = new Map<string, (args: unknown) => Promise<ToolResult>>();
  registerMcpAdStudioTools({ registerTool: (name: string, _config: unknown, handler: (args: unknown) => Promise<ToolResult>) => handlers.set(name, handler) } as never, auth);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const handler = handlers.get(name);
    if (!handler) throw new Error(`no tool ${name}`);
    return handler(args);
  };
  const json = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
    const result = await call(name, args);
    if (result.isError) throw new Error(`${name} failed: ${(result.content[0] as { text: string }).text}`);
    return JSON.parse((result.content[0] as { text: string }).text) as T;
  };
  return { call, json };
}

const BRIEF = { name: 'Sign fast', objective: 'Trial signups', product_description: 'E-signatures for lawyers', format: 'vertical', language: 'en', target_seconds: 10 };

describe('Ad Studio MCP tools', () => {
  it('lets an agent write ideas, render an image, look at it, change it, and see it all in get_ad_brief', async () => {
    const { json, call } = await setup(['mcp.read', 'ai.use']);
    const { ad } = await json<{ ad: { id: string } }>('create_ad_brief', BRIEF);

    const ideas = await json<{ id: string; formats: string[] }[]>('generate_ad_image_ideas', { brief_id: ad.id, image_formats: ['square', 'story'] });
    expect(ideas[0].formats).toEqual(['square', 'story']);

    const rendered = await json<{ image_id: string; status: string; selected: boolean }>('render_ad_image', { brief_id: ad.id, idea_id: ideas[0].id, format: 'square' });
    expect(rendered).toMatchObject({ status: 'ready', selected: true });

    const image = await call('get_ad_image', { brief_id: ad.id, image_id: rendered.image_id });
    expect(image.isError).toBeUndefined();
    expect(image.content[1]).toEqual({ type: 'image', data: PNG.toString('base64'), mimeType: 'image/png' });

    const edited = await json<{ image_id: string; parent_image_id: string; version: number }>('edit_ad_image', { brief_id: ad.id, image_id: rendered.image_id, instruction: 'Warmer light' });
    expect(edited).toMatchObject({ parent_image_id: rendered.image_id, version: 2 });

    const state = await json<{ image_ideas: { placements: { format: string; state: string; selected_image_id: string | null; versions: unknown[] }[] }[] }>('get_ad_brief', { brief_id: ad.id });
    expect(state.image_ideas[0].placements).toEqual([
      expect.objectContaining({ format: 'square', state: 'ready', selected_image_id: edited.image_id }),
      expect.objectContaining({ format: 'story', state: 'none', selected_image_id: null, versions: [] }),
    ]);
    // Each version carries its AI check, so an agent sees a misspelled headline as a person does.
    const square = state.image_ideas[0].placements[0].versions as { qa: { status: string; renders: number } | null }[];
    expect(square.map((version) => version.qa?.renders)).toEqual([1, 1]);
    expect(square.every((version) => ['passed', 'issues', 'error'].includes(version.qa?.status ?? ''))).toBe(true);

    const usage = await json<{ today: { images: number; text_generations: number } }>('get_ad_studio_usage');
    // The ideas are one AI text call; each of the two images gets an AI check, which counts as one too.
    expect(usage.today).toMatchObject({ images: 2, text_generations: 3 });
  });

  it('runs the autopilot to the plan, waits for the person to confirm it, then to finished creatives', async () => {
    const { json, call } = await setup(['mcp.read', 'ai.use']);
    const { ad } = await json<{ ad: { id: string } }>('create_ad_brief', BRIEF);
    type Run = { run_id: string; status: string; next: string | null; options: { confirm_plan: boolean }; plan_approved_on: string | null };
    let run = await json<Run>('start_ad_autopilot', { brief_id: ad.id, plan: false, video: false, image_formats: ['portrait'] });
    expect(run.options.confirm_plan).toBe(true);
    const advance = async () => {
      for (let calls = 0; calls < 20 && run.status === 'running'; calls += 1) {
        run = await json('advance_ad_autopilot', { brief_id: ad.id, run_id: run.run_id });
      }
    };
    await advance();
    expect(run.status).toBe('awaiting_approval');
    expect(run.next).toContain('approve_ad_plan');
    const before = await json<{ image_ideas: { placements: { state: string }[] }[] }>('get_ad_brief', { brief_id: ad.id });
    expect(before.image_ideas[0].placements[0].state).toBe('none');

    run = await json<Run>('approve_ad_plan', { brief_id: ad.id, run_id: run.run_id });
    expect(run).toMatchObject({ status: 'running', plan_approved_on: expect.any(String) });
    const again = await call('approve_ad_plan', { brief_id: ad.id, run_id: run.run_id });
    expect((again.content[0] as { text: string }).text).toContain('not waiting for its plan');
    await advance();
    expect(run.status).toBe('done');
    expect(run.next).toBeNull();
    const state = await json<{ image_ideas: { placements: { format: string; state: string }[] }[] }>('get_ad_brief', { brief_id: ad.id });
    expect(state.image_ideas[0].placements).toEqual([expect.objectContaining({ format: 'portrait', state: 'ready' })]);
  });

  it('vocalizes Hebrew narration when an agent saves the script, and keeps a pronunciation it sends back', async () => {
    const { json } = await setup(['mcp.read', 'ai.use']);
    const { ad } = await json<{ ad: { id: string } }>('create_ad_brief', { ...BRIEF, language: 'he' });
    const plain = PLAIN_WORD;
    const scene = { id: 's1', duration_seconds: 5, visual_prompt: 'A desk', voiceover: plain, on_screen_text: '' };
    type Scene = { id: string; pronunciation: string | null };
    const saved = await json<Scene[]>('save_ad_script', { brief_id: ad.id, scenes: [scene, { ...scene, id: 's2', voiceover: '' }] });
    expect(saved.map((entry) => entry.pronunciation)).toEqual([VOCALIZED_WORD, null]);
    const kept = await json<Scene[]>('save_ad_script', { brief_id: ad.id, scenes: [{ ...scene, pronunciation: `${plain}!` }] });
    expect(kept[0].pronunciation).toBe(`${plain}!`);
    // The vocalizer and its check: two text calls.
    const usage = await json<{ today: { text_generations: number } }>('get_ad_studio_usage');
    expect(usage.today.text_generations).toBe(2);
  });

  it('lets an agent add app screenshots and illustrations, attach them to scenes, look at them, and delete them', async () => {
    const { json, call } = await setup(['mcp.read', 'ai.use']);
    const { ad } = await json<{ ad: { id: string } }>('create_ad_brief', BRIEF);
    const listed = await json<{ references: unknown[]; can_draw_illustrations: boolean }>('list_ad_references', { brief_id: ad.id });
    expect(listed).toEqual({ references: [], can_draw_illustrations: true });

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
    type Ref = { image_id: string; source: string; status: string };
    const screen = await json<Ref>('add_ad_reference', { brief_id: ad.id, source: 'upload', label: 'Dashboard', description: 'The app dashboard', image_base64: pngHeader.toString('base64') });
    expect(screen).toMatchObject({ source: 'upload', status: 'ready' });
    const drawn = await json<Ref>('add_ad_reference', { brief_id: ad.id, source: 'illustration', label: 'Signed', prompt: 'A signed contract on a phone' });
    expect(drawn).toMatchObject({ source: 'illustration', status: 'ready' });
    const gif = await call('add_ad_reference', { brief_id: ad.id, source: 'upload', label: 'x', image_base64: Buffer.from('GIF89a').toString('base64') });
    expect((gif.content[0] as { text: string }).text).toBe('Cannot do that: unsupported_image.');
    const capture = await call('add_ad_reference', { brief_id: ad.id, source: 'screenshot', label: 'x' });
    expect((capture.content[0] as { text: string }).text).toBe('Invalid: source must be "upload" or "illustration".');

    const image = await call('get_ad_reference', { brief_id: ad.id, image_id: screen.image_id });
    expect(image.content[1]).toEqual({ type: 'image', data: pngHeader.toString('base64'), mimeType: 'image/png' });

    const scene = { id: 's1', duration_seconds: 5, visual_prompt: 'A laptop on a desk', voiceover: '', on_screen_text: '' };
    type Scene = { references: { image_id: string; use: string }[] };
    const saved = await json<Scene[]>('save_ad_script', { brief_id: ad.id, scenes: [{ ...scene, references: [{ image_id: screen.image_id, use: 'screen' }, { image_id: drawn.image_id, use: 'subject' }] }] });
    expect(saved[0].references).toEqual([
      { image_id: screen.image_id, use: 'screen' },
      { image_id: drawn.image_id, use: 'subject' },
    ]);
    const unknown = await call('save_ad_script', { brief_id: ad.id, scenes: [{ ...scene, references: [{ image_id: 'nope', use: 'screen' }] }] });
    expect((unknown.content[0] as { text: string }).text).toContain('unknown_reference (scene 1)');

    await json('delete_ad_reference', { brief_id: ad.id, image_id: screen.image_id });
    const state = await json<{ scenes: Scene[] }>('get_ad_brief', { brief_id: ad.id });
    expect(state.scenes[0].references).toEqual([{ image_id: drawn.image_id, use: 'subject' }]);
    expect((await json<{ today: { images: number } }>('get_ad_studio_usage')).today.images).toBe(1);
  });

  it('lets an agent write the ad copy of every creative, read it in get_ad_brief, edit it and clear it', async () => {
    const { json, call } = await setup(['mcp.read', 'ai.use']);
    const { ad } = await json<{ ad: { id: string } }>('create_ad_brief', BRIEF);
    await json('save_ad_script', { brief_id: ad.id, scenes: [{ id: 's1', duration_seconds: 5, visual_prompt: 'A desk', voiceover: 'Sign fast', on_screen_text: '' }] });
    const ideas = await json<{ id: string }[]>('save_ad_image_ideas', { brief_id: ad.id, ideas: [{ id: 'c1', visual_prompt: 'A phone', headline: '', formats: ['square'] }] });
    type Copy = { headline: string; primary_text: string; description: string } | null;
    const written = await json<{ video: Copy; image_ideas: { id: string; copy: Copy }[] }>('write_ad_copy', { brief_id: ad.id });
    expect(written.video).toEqual({ headline: 'Head video', primary_text: 'Sign from WhatsApp.', description: '' });
    expect(written.image_ideas).toEqual([{ id: ideas[0].id, copy: { headline: `Head ${ideas[0].id}`.slice(0, 30), primary_text: 'Sign from WhatsApp.', description: '' } }]);

    const edited = await json<{ video: Copy }>('save_ad_copy', { brief_id: ad.id, video_copy: { headline: 'Signed. Done.', primary_text: 'x', description: 'y' } });
    expect(edited.video).toEqual({ headline: 'Signed. Done.', primary_text: 'x', description: 'y' });
    const state = await json<{ video: { copy: Copy }; image_ideas: { copy: Copy }[] }>('get_ad_brief', { brief_id: ad.id });
    expect(state.video.copy?.headline).toBe('Signed. Done.');
    expect(state.image_ideas[0].copy).not.toBeNull();
    const tooLong = await call('save_ad_copy', { brief_id: ad.id, image_copies: { [ideas[0].id]: { headline: 'x'.repeat(31), primary_text: '', description: '' } } });
    expect((tooLong.content[0] as { text: string }).text).toBe(`The ad copy breaks these rules: copy_headline_too_long (${ideas[0].id}).`);
    const cleared = await json<{ image_ideas: { copy: Copy }[] }>('save_ad_copy', { brief_id: ad.id, image_copies: { [ideas[0].id]: null } });
    expect(cleared.image_ideas[0].copy).toBeNull();
  });

  it('lets an agent choose who narrates the video, enforced on the script', async () => {
    const { json, call } = await setup(['mcp.read', 'ai.use']);
    const { ad } = await json<{ ad: { id: string; narration: unknown } }>('create_ad_brief', { ...BRIEF, narration_mode: 'on_camera' });
    expect(ad.narration).toEqual({ mode: 'on_camera', detected: null, effective: 'on_camera' });
    await json('save_ad_script', {
      brief_id: ad.id,
      scenes: [
        { id: 's1', duration_seconds: 5, visual_prompt: 'The founder at a desk', voiceover: 'Sign fast', delivery: 'on_screen', speaker: 'the founder', on_screen_text: '' },
        { id: 's2', duration_seconds: 5, visual_prompt: 'A phone', voiceover: 'Done', on_screen_text: '' },
      ],
    });
    type Scene = { delivery: string; speaker: string | null };
    const who = (scenes: Scene[]) => scenes.map(({ delivery, speaker }) => ({ delivery, speaker }));
    // On camera: the same presenter speaks every narrated scene.
    expect(who((await json<{ scenes: Scene[] }>('get_ad_brief', { brief_id: ad.id })).scenes)).toEqual([
      { delivery: 'on_screen', speaker: 'the founder' },
      { delivery: 'on_screen', speaker: 'the founder' },
    ]);
    const voiceover = await json<{ narration: unknown; scenes: Scene[] }>('set_ad_narration_mode', { brief_id: ad.id, mode: 'voiceover' });
    expect(voiceover.narration).toEqual({ mode: 'voiceover', detected: null, effective: 'voiceover' });
    expect(who(voiceover.scenes)).toEqual([
      { delivery: 'voiceover', speaker: null },
      { delivery: 'voiceover', speaker: null },
    ]);
    const presenter = await json<{ scenes: Scene[] }>('set_ad_narration_mode', { brief_id: ad.id, mode: 'on_camera', presenter: 'a chef' });
    expect(who(presenter.scenes).map((scene) => scene.speaker)).toEqual(['a chef', 'a chef']);
    expect((await json<{ narration: unknown }>('set_ad_narration_mode', { brief_id: ad.id, mode: 'auto' })).narration).toMatchObject({ mode: 'auto' });
    const bad = await call('set_ad_narration_mode', { brief_id: ad.id, mode: 'loud' });
    expect((bad.content[0] as { text: string }).text).toBe('mode must be voiceover, on_camera, mixed or auto.');
    // A brief update that leaves the mode out keeps it.
    await json('set_ad_narration_mode', { brief_id: ad.id, mode: 'mixed' });
    const updated = await json<{ ad: { narration: { mode: string } } }>('update_ad_brief', { brief_id: ad.id, ...BRIEF });
    expect(updated.ad.narration.mode).toBe('mixed');
  });

  it('lets an agent set who speaks each scene and the one narrator voice of the ad', async () => {
    const { json, call } = await setup(['mcp.read', 'ai.use']);
    // Per-scene speakers belong to a mixed ad.
    const { ad } = await json<{ ad: { id: string } }>('create_ad_brief', { ...BRIEF, narration_mode: 'mixed' });
    await json('save_ad_script', {
      brief_id: ad.id,
      scenes: [
        { id: 's1', duration_seconds: 5, visual_prompt: 'Two lawyers at a desk', voiceover: 'Sign fast', delivery: 'on_screen', speaker: '  the woman in blue  ', on_screen_text: '' },
        { id: 's2', duration_seconds: 5, visual_prompt: 'A phone', voiceover: 'Done', on_screen_text: '' },
      ],
    });
    type Scene = { delivery: string; speaker: string | null };
    const state = await json<{ scenes: Scene[]; video: { narrator_voice: unknown } }>('get_ad_brief', { brief_id: ad.id });
    expect(state.scenes.map(({ delivery, speaker }) => ({ delivery, speaker }))).toEqual([
      { delivery: 'on_screen', speaker: 'the woman in blue' },
      { delivery: 'voiceover', speaker: null },
    ]);
    expect(state.video.narrator_voice).toBeNull();

    expect(await json('set_ad_voice', { brief_id: ad.id, preset: 'man_deep' })).toEqual({ narrator_voice: { preset: 'man_deep', description: null } });
    expect(await json('set_ad_voice', { brief_id: ad.id, preset: 'custom', description: ' an older   man ' })).toEqual({ narrator_voice: { preset: 'custom', description: 'an older man' } });
    const bad = await call('set_ad_voice', { brief_id: ad.id, preset: 'custom', description: ' ' });
    expect((bad.content[0] as { text: string }).text).toBe('Invalid voice: voice_description_required.');
    expect(await json('set_ad_voice', { brief_id: ad.id, preset: 'none' })).toEqual({ narrator_voice: null });

    // The advanced video settings: defaults first, then field by field.
    const defaults = { resolution: '720p', style: 'commercial', music: 'auto', music_description: null, instructions: null, avoid: null };
    expect((await json<{ video: { settings: unknown } }>('get_ad_brief', { brief_id: ad.id })).video.settings).toEqual(defaults);
    expect(await json('set_ad_video_settings', { brief_id: ad.id, resolution: '1080p', music: 'custom', music_description: 'upbeat guitar' })).toEqual({
      settings: { ...defaults, resolution: '1080p', music: 'custom', music_description: 'upbeat guitar' },
    });
    expect(await json('set_ad_video_settings', { brief_id: ad.id, instructions: 'Israeli characters', avoid: 'cars' })).toEqual({
      settings: { ...defaults, resolution: '1080p', music: 'custom', music_description: 'upbeat guitar', instructions: 'Israeli characters', avoid: 'cars' },
    });
    const badSettings = await call('set_ad_video_settings', { brief_id: ad.id, style: 'noir' });
    expect((badSettings.content[0] as { text: string }).text).toBe('Invalid video settings: unknown_style.');
  });

  it('lets an agent research and save keywords, and write, read and edit the search ad', async () => {
    const { json, call } = await setup(['mcp.read', 'ai.use']);
    const { ad } = await json<{ ad: { id: string } }>('create_ad_brief', BRIEF);
    // No Google Ads account in the project: research says why instead of failing.
    expect(await json('research_ad_keywords', { brief_id: ad.id, seeds: ['e signature'] })).toEqual({ status: 'unavailable', reason: 'no_google_ads_credential' });

    const saved = await json<{ targeting: unknown; keywords: { text: string; match_type: string }[]; negative_keywords: string[] }>('save_ad_keywords', {
      brief_id: ad.id,
      targeting: { country: 'US', language: 'en' },
      keywords: [{ text: 'Sign PDF', match_type: 'EXACT', avg_monthly_searches: 880 }],
      negative_keywords: ['free'],
    });
    expect(saved).toMatchObject({ targeting: { country: 'US', language: 'en' }, keywords: [{ text: 'sign pdf', match_type: 'EXACT' }], negative_keywords: ['free'] });
    const bad = await call('save_ad_keywords', { brief_id: ad.id, keywords: [{ text: 'x', match_type: 'FUZZY' }] });
    expect((bad.content[0] as { text: string }).text).toBe('The search ad breaks these rules: invalid_match_type (#1).');

    const written = await json<{ headlines: string[]; path1: string }>('write_search_ad', { brief_id: ad.id });
    expect(written.headlines).toEqual(['Electronic signature for every', 'Sign PDF online', 'Start free']);
    expect(written.path1).toBe('sign-now');
    const state = await json<{ search: { ad: { headlines: string[] }; keywords: unknown[] } }>('get_ad_brief', { brief_id: ad.id });
    expect(state.search.ad.headlines).toHaveLength(3);
    expect(state.search.keywords).toHaveLength(1);

    const tooFew = await call('save_search_ad', { brief_id: ad.id, headlines: ['One'], descriptions: ['a', 'b'] });
    expect((tooFew.content[0] as { text: string }).text).toBe('The search ad breaks these rules: too_few_headlines.');
    expect(await json('save_search_ad', { brief_id: ad.id, headlines: ['One', 'Two', 'Three'], descriptions: ['a', 'b'], path1: 'x' })).toEqual({ headlines: ['One', 'Two', 'Three'], descriptions: ['a', 'b'], path1: 'x', path2: '' });
    expect(await json('save_ad_keywords', { brief_id: ad.id, clear: true })).toMatchObject({ keywords: [], targeting: null });
    // Publishing it creates a real (paused) campaign: that needs automation.execute, which this key lacks.
    const publish = await call('publish_ad', { brief_id: ad.id, destination: 'google_ads', search: true, campaign_name: 'Search', link_url: 'https://easysign.example', daily_budget: 10 });
    expect((publish.content[0] as { text: string }).text).toContain('"automation.execute"');
  });

  it('lets an agent plan the Meta audience: lookups say why without an account, targeting saves and validates', async () => {
    const { json, call } = await setup(['mcp.read', 'ai.use']);
    const { ad } = await json<{ ad: { id: string } }>('create_ad_brief', BRIEF);
    expect(await json('get_ad_audiences', { brief_id: ad.id })).toEqual({ status: 'unavailable', reason: 'no_meta_credential' });
    expect(await json('get_ad_performance_breakdown', { brief_id: ad.id, breakdown: 'country' })).toEqual({ status: 'unavailable', reason: 'no_meta_credential' });
    expect((await call('get_ad_performance_breakdown', { brief_id: ad.id, breakdown: 'weather' })).isError).toBe(true);
    expect(await json('estimate_ad_reach', { brief_id: ad.id, countries: ['IL'] })).toEqual({ status: 'unavailable', reason: 'no_meta_credential' });

    const saved = await json<{ meta_targeting: Record<string, unknown> }>('set_ad_targeting', {
      brief_id: ad.id,
      countries: ['il'],
      age_min: 25,
      genders: ['female'],
      interests: [{ id: '600', name: 'Law', size_lower: 100, size_upper: 200 }],
    });
    expect(saved.meta_targeting).toEqual({ countries: ['IL'], age_min: 25, age_max: 65, genders: ['female'], custom_audiences: [], interests: [{ id: '600', name: 'Law', size_lower: 100, size_upper: 200 }] });
    // Fields left out keep the saved value.
    expect((await json<{ meta_targeting: { age_min: number; interests: unknown[] } }>('set_ad_targeting', { brief_id: ad.id, age_max: 44 })).meta_targeting).toMatchObject({ age_min: 25, age_max: 44, interests: [{ id: '600' }] });
    const bad = await call('set_ad_targeting', { brief_id: ad.id, age_min: 50 });
    expect((bad.content[0] as { text: string }).text).toBe('The audience breaks these rules: invalid_age.');
    expect((await json<{ meta_targeting: unknown }>('get_ad_brief', { brief_id: ad.id })).meta_targeting).toMatchObject({ age_max: 44 });
    expect(await json('set_ad_targeting', { brief_id: ad.id, clear: true })).toEqual({ meta_targeting: null });
  });

  it('refuses without the permission each tool needs, and never lets an API key export', async () => {
    const readOnly = await setup(['mcp.read']);
    const refused = await readOnly.call('list_ad_briefs');
    expect(refused.isError).toBe(true);
    expect((refused.content[0] as { text: string }).text).toContain('"ai.use"');

    const agent = await setup(['mcp.read', 'ai.use', 'project.configure']);
    const { ad } = await agent.json<{ ad: { id: string } }>('create_ad_brief', BRIEF);
    const exported = await agent.call('export_ad_image', { brief_id: ad.id, image_id: 'x', destination: 'meta', title: 'x' });
    expect(exported.isError).toBe(true);
    expect((exported.content[0] as { text: string }).text).toContain('"automation.execute"');
    const published = await agent.call('publish_ad', { brief_id: ad.id, destination: 'meta', image_id: 'x', campaign_name: 'x', headline: 'x', primary_text: 'x', link_url: 'https://x.example', daily_budget: 10 });
    expect(published.isError).toBe(true);
    expect((published.content[0] as { text: string }).text).toContain('"automation.execute"');

    // The limits cap platform spend (KAN-363): a customer's key, even with project.configure, cannot raise them.
    const byKey = await agent.call('set_ad_studio_limits', { daily_text_generations: 1000, daily_video_seconds: 3600, daily_images: 500 });
    expect(byKey.isError).toBe(true);
    expect((byKey.content[0] as { text: string }).text).toContain('Only a GrowthOS platform operator');
    // Nor can the owner over OAuth unless they are a platform operator.
    const owner = agent.asOwner();
    process.env.GROWTHOS_PLATFORM_OPERATORS = 'someone-else@example.com';
    expect((await owner.call('set_ad_studio_limits', { daily_text_generations: 10, daily_video_seconds: 60 })).isError).toBe(true);
    process.env.GROWTHOS_PLATFORM_OPERATORS = agent.owner.email;
    try {
      const limits = await owner.json<{ daily_images: number }>('set_ad_studio_limits', { daily_text_generations: 10, daily_video_seconds: 60, daily_images: 0 });
      expect(limits.daily_images).toBe(0);
      // The AI quality check of clips: on with one retry by default; a partial change keeps the rest.
      expect((await agent.json<{ video_qa: unknown }>('get_ad_studio_usage')).video_qa).toEqual({ enabled: true, retries: 1 });
      const qa = await owner.json<{ video_qa: unknown }>('set_ad_studio_limits', { daily_text_generations: 10, daily_video_seconds: 60, video_qa_retries: 2 });
      expect(qa.video_qa).toEqual({ enabled: true, retries: 2 });
      const badRetries = await owner.call('set_ad_studio_limits', { daily_text_generations: 10, daily_video_seconds: 60, video_qa_retries: 9 });
      expect((badRetries.content[0] as { text: string }).text).toContain('videoQa.retries must be a whole number from 0 to 2');
      // The image size: 2K by default, settable, and kept by a call that leaves it out.
      expect((await agent.json<{ image_size: string }>('get_ad_studio_usage')).image_size).toBe('2K');
      expect((await owner.json<{ image_size: string }>('set_ad_studio_limits', { daily_text_generations: 10, daily_video_seconds: 60, daily_images: 0, image_size: '1K' })).image_size).toBe('1K');
      expect((await owner.json<{ image_size: string }>('set_ad_studio_limits', { daily_text_generations: 10, daily_video_seconds: 60, daily_images: 0 })).image_size).toBe('1K');
    } finally {
      delete process.env.GROWTHOS_PLATFORM_OPERATORS;
    }
    const ideas = await agent.json<{ id: string }[]>('save_ad_image_ideas', { brief_id: ad.id, ideas: [{ id: 'c1', visual_prompt: 'A phone', headline: '', formats: ['square'] }] });
    const overLimit = await agent.call('render_ad_image', { brief_id: ad.id, idea_id: ideas[0].id, format: 'square' });
    expect((overLimit.content[0] as { text: string }).text).toContain('daily Ad Studio limit for images is reached (0 of 0)');

    const audit = await listAuditLogEntriesForOrg(agent.orgId, 50);
    expect(audit.some((entry) => entry.action === 'mcp.tool_call')).toBe(true);
  });

  it('lists product walkthroughs and their moments, chooses moments for ads, and never takes or returns sign-in details', async () => {
    const agent = await setup(['mcp.read', 'ai.use']);
    const projectId = (agent.auth as { projectId: string }).projectId;
    // Without trial access nothing is recorded, and the agent is told where a person adds it.
    const refused = await agent.call('record_product_walkthrough');
    expect((refused.content[0] as { text: string }).text).toContain('cannot be set through MCP');

    const recording = await createAdStudioDemoRecording({ organizationId: agent.orgId, projectId, site: 'app.example.com', requestedBy: agent.owner.id });
    await markAdStudioDemoRecordingReady(recording, {
      gcsPath: `orgs/${agent.orgId}/projects/${projectId}/demo-recordings/${recording.id}.mp4`,
      durationSeconds: 12,
      segments: [
        { id: 'a', startSeconds: 0, endSeconds: 4, title: 'Dashboard', description: 'Overview', selected: true },
        { id: 'b', startSeconds: 4, endSeconds: 9, title: 'Reports', description: 'A report', selected: false },
      ],
    });
    type Listed = { trial_access_set: boolean; walkthroughs: { recording_id: string; status: string; segments: { id: string; selected: boolean }[] }[] };
    const listed = await agent.json<Listed>('list_product_walkthroughs');
    expect(listed.trial_access_set).toBe(false);
    expect(listed.walkthroughs).toEqual([expect.objectContaining({ recording_id: recording.id, status: 'ready' })]);
    expect(JSON.stringify(listed)).not.toMatch(/password|username/i);

    const chosen = await agent.json<{ segments: { id: string; selected: boolean }[] }>('select_walkthrough_segments', { recording_id: recording.id, segment_ids: ['b'] });
    expect(chosen.segments.map((segment) => segment.selected)).toEqual([false, true]);
    const unknown = await agent.call('select_walkthrough_segments', { recording_id: recording.id, segment_ids: ['zzz'] });
    expect((unknown.content[0] as { text: string }).text).toBe('Unknown moments: zzz.');

    const readOnly = await setup(['mcp.read']);
    expect((await readOnly.call('list_product_walkthroughs')).isError).toBe(true);
  });

  it('edits all ready scene clips with one instruction over MCP, translating once and checking batch quota', async () => {
    const agent = await setup(['mcp.read', 'ai.use']);
    const { ad } = await agent.json<{ ad: { id: string } }>('create_ad_brief', BRIEF);
    await agent.json('save_ad_script', {
      brief_id: ad.id,
      scenes: [
        { id: 's1', duration_seconds: 5, visual_prompt: 'A desk', voiceover: '', on_screen_text: '' },
        { id: 's2', duration_seconds: 8, visual_prompt: 'A phone', voiceover: '', on_screen_text: '' },
      ],
    });

    const omniStarts: Record<string, unknown>[] = [];
    let translations = 0;
    const prevImpl = fetchSpy.getMockImplementation();
    fetchSpy.mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      if (url === `${BASE}/interactions` && init?.method === 'POST' && String(body?.model ?? '').includes('gemini-omni')) {
        omniStarts.push(body as Record<string, unknown>);
        return Response.json({ id: `omni_${omniStarts.length}`, status: 'in_progress' });
      }
      if (/\/interactions\/omni_\d+$/.test(url)) {
        const n = url.split('omni_')[1];
        return Response.json({
          id: `omni_${n}`,
          status: 'completed',
          steps: [{ type: 'model_output', content: [{ type: 'video', mime_type: 'video/mp4', uri: `${BASE}/files/f${n}:download?alt=media` }] }],
        });
      }
      if (/\/files\/f\d+$/.test(url)) {
        return Response.json({ name: url.split('/v1beta/')[1], state: 'ACTIVE' });
      }
      if (/\/files\/f\d+:download\?alt=media$/.test(url)) {
        return new Response(Buffer.from('mp4-bytes'), { status: 200 });
      }
      if (url.endsWith(':generateContent') && JSON.stringify((body?.generationConfig as { responseJsonSchema?: unknown })?.responseJsonSchema ?? {}).includes('"english"')) {
        translations += 1;
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ english: 'Warm sunset light' }) }] } }] });
      }
      if (url.endsWith(':generateContent')) {
        return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript: '', issues: [] }) }] } }] });
      }
      return prevImpl ? prevImpl(input, init) : new Response(JSON.stringify({ error: { message: `unexpected ${url}` } }), { status: 404 });
    });

    await agent.json('render_ad_video', { brief_id: ad.id });
    for (let i = 0; i < 4; i += 1) {
      const status = await agent.json<{ scenes: { video_state: string }[] }>('get_ad_video_status', { brief_id: ad.id });
      if (status.scenes.every((scene) => scene.video_state === 'ready')) break;
    }
    const afterRenderCount = omniStarts.length;

    // Batch quota guard: 13s needed when only 10s remain (13s used + 10s left = 23s cap) fails before calling Omni.
    const operator = agent.asOwner();
    process.env.GROWTHOS_PLATFORM_OPERATORS = agent.owner.email;
    try {
      await operator.json('set_ad_studio_limits', { daily_text_generations: 100, daily_video_seconds: 23 });
    } finally {
      delete process.env.GROWTHOS_PLATFORM_OPERATORS;
    }

    const overLimit = await agent.call('edit_all_ad_scene_clips', { brief_id: ad.id, instruction: 'Make it warmer' });
    expect(overLimit.isError).toBe(true);
    expect((overLimit.content[0] as { text: string }).text).toContain('daily Ad Studio limit');
    expect(omniStarts).toHaveLength(afterRenderCount);

    process.env.GROWTHOS_PLATFORM_OPERATORS = agent.owner.email;
    try {
      await operator.json('set_ad_studio_limits', { daily_text_generations: 100, daily_video_seconds: 300 });
    } finally {
      delete process.env.GROWTHOS_PLATFORM_OPERATORS;
    }

    const started = await agent.json<{
      started_scene_ids: string[];
      clip_ids: string[];
      next: string;
    }>('edit_all_ad_scene_clips', { brief_id: ad.id, instruction: '\u05ea\u05d0\u05d5\u05e8\u05ea \u05e2\u05e8\u05d1' });

    expect(started).toEqual({
      started_scene_ids: ['s1', 's2'],
      clip_ids: expect.any(Array),
      next: expect.stringContaining('get_ad_video_status'),
    });
    expect(started.clip_ids).toHaveLength(2);
    expect(translations).toBe(1);

    const editCalls = omniStarts.slice(afterRenderCount);
    expect(editCalls).toHaveLength(2);
    expect(editCalls.map((call) => call.previous_interaction_id)).toEqual(['omni_1', 'omni_2']);

    const readOnly = await setup(['mcp.read']);
    const refused = await readOnly.call('edit_all_ad_scene_clips', { brief_id: ad.id, instruction: 'Make it warmer' });
    expect(refused.isError).toBe(true);
    expect((refused.content[0] as { text: string }).text).toContain('"ai.use"');
  });

  it('manages Brand Kit, client share links (without leaking tokens in list), gallery, and client feedback', async () => {
    const agent = await setup(['mcp.read', 'ai.use', 'project.configure']);
    const { ad: brief } = await agent.json<{ ad: { id: string } }>('create_ad_brief', {
      name: 'Brand Kit Campaign',
      objective: 'signups',
      product_description: 'Smart learning platform for kids',
      format: 'vertical',
      target_seconds: 15,
      language: 'en',
    });

    const updatedKit = await agent.json<{
      brand_name: string | null;
      slogan: string | null;
      tone_of_voice: string | null;
      avoid_words: string[];
      colors: string[];
    }>('update_brand_kit', {
      brand_name: 'Galileo Kid',
      slogan: 'Learning through play',
      tone_of_voice: 'Warm and encouraging',
      avoid_words: ['boring'],
      colors: ['#5b4fe9', '#10b981'],
    });
    expect(updatedKit).toMatchObject({
      brand_name: 'Galileo Kid',
      slogan: 'Learning through play',
      tone_of_voice: 'Warm and encouraging',
      avoid_words: ['boring'],
      colors: ['#5b4fe9', '#10b981'],
    });

    const fetchedKit = await agent.json<{ brand_name: string | null }>('get_brand_kit', {});
    expect(fetchedKit.brand_name).toBe('Galileo Kid');

    const createdLink = await agent.json<{ token: string; link: { id: string; label?: string } }>('create_ad_share_link', {
      brief_ids: [brief.id],
      label: 'Round 1 review',
      allow_feedback: true,
    });
    expect(createdLink.token.length).toBeGreaterThan(8);
    expect(createdLink.link.id).toBeTruthy();

    const listedLinks = await agent.json<{ links: Array<Record<string, unknown>> }>('list_ad_share_links', {});
    expect(listedLinks.links).toHaveLength(1);
    expect(JSON.stringify(listedLinks)).not.toContain(createdLink.token);
    expect(JSON.stringify(listedLinks)).not.toContain('token_hash');

    await agent.json('revoke_ad_share_link', { link_id: createdLink.link.id });

    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const uploaded = await agent.json<{ item: { assetId: string; label: string } }>('manage_ad_gallery_asset', {
      action: 'upload',
      file_name: 'hero.png',
      label: 'Hero card',
      media_base64: validPng.toString('base64'),
    });
    expect(uploaded.item.assetId).toBeTruthy();
    const gallery = await agent.json<{ items: Array<{ assetId?: string }> }>('list_ad_gallery', {});
    expect(gallery.items.length).toBeGreaterThanOrEqual(1);

    const addedFeedback = await agent.json<{ item: { id: string; comment: string } }>('manage_ad_client_feedback', {
      action: 'add_request',
      client_label: 'Acme reviewers',
      target_kind: 'brief',
      brief_id: brief.id,
      comment: 'Highlight the interactive science games.',
    });
    expect(addedFeedback.item.comment).toContain('interactive science games');
    const feedbackReport = await agent.json<{ feedback: unknown[]; report_markdown: string }>('list_ad_client_feedback', { locale: 'en' });
    expect(feedbackReport.feedback.length).toBeGreaterThanOrEqual(1);
    expect(feedbackReport.report_markdown).toContain('interactive science games');
  });

  it('uploads custom product clips, inspects screenshots, preserves visual clips on narration/voice edits, and auto-detects share link locale', async () => {
    const mp4Bytes = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0, 0, 0, 0]);
    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const prevStorage = createMemoryMediaStorage();
    configureAdStudioRuntime({
      mediaStorage: () => prevStorage,
      normalizeVideo: async ({ bytes }) => bytes,
    });

    const prevAppUrl = process.env.GROWTHOS_WEB_APP_URL;
    process.env.GROWTHOS_WEB_APP_URL = 'https://app.growthos.example';
    try {
      const agent = await setup(['mcp.read', 'ai.use', 'project.configure']);
      const { ad } = await agent.json<{ ad: { id: string } }>('create_ad_brief', { ...BRIEF, language: 'he' });

      // 1. Custom gameplay/product clip upload onto site_pages + Hebrew nikud vocalization
      const uploaded = await agent.json<{
        page: { id: string; title: string; mediaKind?: string; durationSeconds: number; voiceover: string; pronunciation?: string; selected: boolean };
        site_pages?: unknown[];
      }>('upload_ad_site_page_clip', {
        brief_id: ad.id,
        title: 'Space Fortress',
        file_name: 'fortress-mobile.mp4',
        video_base64: mp4Bytes.toString('base64'),
        screenshot_base64: validPng.toString('base64'),
        voiceover: PLAIN_WORD,
        duration_seconds: 8,
        selected: true,
      });
      expect(uploaded.page).toMatchObject({
        title: 'Space Fortress',
        mediaKind: 'video',
        durationSeconds: 8,
        voiceover: PLAIN_WORD,
        pronunciation: VOCALIZED_WORD,
        selected: true,
      });

      // 2. Visual inspection of site_pages screenshot
      const inspected = await agent.call('get_ad_site_page_screenshot', { brief_id: ad.id, page_id: uploaded.page.id });
      expect(inspected.isError).toBeUndefined();
      expect(inspected.content[1]).toMatchObject({ type: 'image', mimeType: 'image/png' });

      // 3. Updating metadata/narration preserves uploaded video and lets callers replace/remove entries
      const updated = await agent.json<{
        site_pages: { id: string; title: string; durationSeconds: number; mediaKind?: string; pronunciation?: string }[];
      }>('update_ad_site_pages', {
        brief_id: ad.id,
        page_id: uploaded.page.id,
        title: 'Space Fortress Gameplay',
        voiceover: PLAIN_WORD,
        pronunciation: `${VOCALIZED_WORD}!`,
        duration_seconds: 6,
      });
      expect(updated.site_pages[0]).toMatchObject({
        id: uploaded.page.id,
        title: 'Space Fortress Gameplay',
        durationSeconds: 6,
        mediaKind: 'video',
        pronunciation: `${VOCALIZED_WORD}!`,
      });

      const afterRemove = await agent.json<{ site_pages: unknown[] }>('update_ad_site_pages', {
        brief_id: ad.id,
        remove_page_id: uploaded.page.id,
      });
      expect(afterRemove.site_pages).toEqual([]);

      // 4. preserve_visual_clips keeps ready silent voiceover clips valid on script, voice, and nikud changes,
      // while still invalidating scenes whose visualPrompt changed or that use on_screen delivery.
      await agent.json('set_ad_narration_mode', { brief_id: ad.id, mode: 'mixed' });
      await agent.json('save_ad_script', {
        brief_id: ad.id,
        scenes: [
          { id: 's1', duration_seconds: 5, visual_prompt: 'Classroom desk', voiceover: 'Line A', delivery: 'voiceover', on_screen_text: '' },
          { id: 's2', duration_seconds: 5, visual_prompt: 'Math cards', voiceover: 'Line B', delivery: 'voiceover', on_screen_text: '' },
          { id: 's3', duration_seconds: 5, visual_prompt: 'Presenter', voiceover: 'Line C', delivery: 'on_screen', on_screen_text: '' },
        ],
      });
      for (const sceneId of ['s1', 's2', 's3']) {
        await agent.json('manage_ad_scene_media', {
          brief_id: ad.id,
          action: 'upload_clip',
          scene_id: sceneId,
          file_name: `${sceneId}.mp4`,
          media_base64: mp4Bytes.toString('base64'),
        });
      }

      const preservedScenes = await agent.json<{ id: string; video_state: string }[]>('save_ad_script', {
        brief_id: ad.id,
        preserve_visual_clips: true,
        scenes: [
          { id: 's1', duration_seconds: 5, visual_prompt: 'Classroom desk', voiceover: PLAIN_WORD, delivery: 'voiceover', on_screen_text: '' },
          { id: 's2', duration_seconds: 5, visual_prompt: 'Completely new visual', voiceover: 'Line B', delivery: 'voiceover', on_screen_text: '' },
          { id: 's3', duration_seconds: 5, visual_prompt: 'Presenter', voiceover: 'Changed on camera line', delivery: 'on_screen', on_screen_text: '' },
        ],
      });
      expect(preservedScenes.map((s) => ({ id: s.id, video_state: s.video_state }))).toEqual([
        { id: 's1', video_state: 'ready' },
        { id: 's2', video_state: 'out_of_date' },
        { id: 's3', video_state: 'out_of_date' },
      ]);

      const voiceChanged = await agent.json<{ narrator_voice: unknown; synced_scene_ids?: string[] }>('set_ad_voice', {
        brief_id: ad.id,
        preset: 'man_energetic',
        preserve_visual_clips: true,
      });
      expect(voiceChanged.narrator_voice).toEqual({ preset: 'man_energetic', description: null });
      expect(voiceChanged.synced_scene_ids).toEqual(['s1']);

      const vocalizedAfter = await agent.json<{ scenes: { id: string; video_state: string; pronunciation: string | null }[] }>('vocalize_ad_script', {
        brief_id: ad.id,
        scene_ids: ['s1'],
        preserve_visual_clips: true,
      });
      expect(vocalizedAfter.scenes.find((s) => s.id === 's1')).toMatchObject({
        video_state: 'ready',
        pronunciation: VOCALIZED_WORD,
      });

      // 5. Share link auto-detects /he/ for Hebrew briefs and respects explicit locale override
      const heShare = await agent.json<{ share_url: string | null }>('create_ad_share_link', { brief_ids: [ad.id] });
      expect(heShare.share_url).toMatch(/^https:\/\/app\.growthos\.example\/he\/share\/ads\//);

      const enShare = await agent.json<{ share_url: string | null }>('create_ad_share_link', { brief_ids: [ad.id], locale: 'en' });
      expect(enShare.share_url).toMatch(/^https:\/\/app\.growthos\.example\/en\/share\/ads\//);

      // 6. Permission enforcement for mcp.read-only caller on new tools
      const readOnly = await setup(['mcp.read']);
      expect((await readOnly.call('upload_ad_site_page_clip', { brief_id: ad.id, title: 'x', video_base64: mp4Bytes.toString('base64') })).isError).toBe(true);
      expect((await readOnly.call('get_ad_site_page_screenshot', { brief_id: ad.id, page_id: 'missing' })).isError).toBe(true);
    } finally {
      if (prevAppUrl === undefined) delete process.env.GROWTHOS_WEB_APP_URL;
      else process.env.GROWTHOS_WEB_APP_URL = prevAppUrl;
      configureAdStudioRuntime({ mediaStorage: () => prevStorage });
    }
  });
});
