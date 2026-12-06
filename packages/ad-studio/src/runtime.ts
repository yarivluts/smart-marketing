import { LocalKmsProvider, loadLocalKmsKeyRingFromEnv, type KmsProvider } from '@growthos/firebase-orm-models';
import type { AdStudioMediaStorage } from './media-storage';
import type { concatClips, mixCustomAudioTrack, mixNarration, mixUnifiedNarration, renderScrollingPageVideo } from './ffmpeg';
import type { PlanningSourceDeps } from './planning-sources';
import type { DemoBrowserLauncher } from './demo-recorder';
import type { SitePageCapturer } from './site-scroll';

/**
 * How the host app plugs into the Ad Studio engine. The engine is shared by the web app (routes and
 * pages) and the API's MCP server, which connect the Firestore ORM differently: the web app lazily
 * per request, the API once at boot. Everything else - the vault, the model clients, storage,
 * ffmpeg - the engine resolves itself from the environment.
 */
export interface AdStudioRuntime {
  /** Makes sure the ORM is connected before the engine reads or writes. The API connects at boot, so its default is a no-op. */
  ensureOrm: () => Promise<void>;
  /**
   * Test seams: a media store and a clip joiner to use instead of the environment's. Only tests set
   * these; production resolves GCS and runs the real ffmpeg binary.
   */
  mediaStorage?: () => AdStudioMediaStorage;
  concatClips?: typeof concatClips;
  /** Lays a voice-over onto its clip (a fake in route tests, whose clips are not real video). */
  mixNarration?: typeof mixNarration;
  /** Lays one whole-ad voice-over recording onto the joined video across segment timestamps. */
  mixUnifiedNarration?: typeof mixUnifiedNarration;
  /** Mixes an external client audio suggestion onto an assembled video. */
  mixCustomAudioTrack?: typeof mixCustomAudioTrack;
  /** How Growth Pilot reads websites (a fake fetch and resolver); production reads the real site. */
  siteReader?: PlanningSourceDeps;
  /** The browser the walkthrough recorder drives (a fake in tests); production launches Chromium. */
  demoBrowser?: DemoBrowserLauncher;
  /** The address guard the recorder applies to every request (tests serving a local app relax it). */
  demoAddressCheck?: (url: string) => Promise<void>;
  /** Captures full-page screenshots and links of public website pages for scrolling clips. */
  sitePageCapturer?: SitePageCapturer;
  /** Renders a smooth vertical scrolling video over a tall full-page screenshot. */
  renderScrollingVideo?: typeof renderScrollingPageVideo;
  normalizeVideo?: (params: {
    bytes: Buffer;
    mimeType: string;
    aspectRatio: string;
    resolution: string;
    durationSeconds?: number;
  }) => Promise<Buffer>;
}

let runtime: AdStudioRuntime = { ensureOrm: async () => undefined };

export function configureAdStudioRuntime(next: Partial<AdStudioRuntime>): void {
  runtime = { ...runtime, ...next };
}

/** Restores the defaults (tests). */
export function resetAdStudioRuntime(): void {
  runtime = { ensureOrm: async () => undefined };
}

export function adStudioRuntime(): AdStudioRuntime {
  return runtime;
}

export async function ensureOrm(): Promise<void> {
  await runtime.ensureOrm();
}

/** The vault's KMS provider from GROWTHOS_VAULT_KEYS (throws VaultNotConfiguredError if unset) - the same provider both apps build. */
export function getServerKmsProvider(): KmsProvider {
  const { keyRing, currentKeyId } = loadLocalKmsKeyRingFromEnv();
  return new LocalKmsProvider(keyRing, currentKeyId);
}
