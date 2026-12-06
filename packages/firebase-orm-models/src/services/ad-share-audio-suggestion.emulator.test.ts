import 'reflect-metadata';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultAdShareAudioEdits, type AdStudioBriefInput } from '@growthos/shared';
import {
  AdShareAudioSuggestionInvalidError,
  AdShareAudioSuggestionNotFoundError,
  AdStudioVideoNotFoundError,
  createAdShareAudioSuggestion,
  createAdShareLink,
  createAdStudioBrief,
  createAdStudioVideo,
  createOrganizationWithOwner,
  createProject,
  ensureUserForFirebaseSession,
  getAdShareAudioSuggestion,
  listAdShareAudioSuggestionsForBrief,
  listAdShareAudioSuggestionsForLink,
  listAdShareAudioSuggestionsForProject,
  markAdStudioVideoReady,
  updateAdShareAudioSuggestionDecision,
} from '../index';
import { connectToFirestoreEmulator } from '../test-utils/emulator';

beforeAll(async () => {
  await connectToFirestoreEmulator('ad-share-audio-suggestion-tests');
});

function unique(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

const INPUT: AdStudioBriefInput = {
  name: 'Audio Review Ad',
  objective: 'Signups',
  productDescription: 'Fast contract signing',
  landingPageUrl: 'https://example.com',
  format: 'vertical',
  language: 'en',
  targetSeconds: 15,
};

async function setup() {
  const owner = await ensureUserForFirebaseSession({
    firebaseUid: unique('uid'),
    email: `${unique('owner')}@example.com`,
  });
  const { organization } = await createOrganizationWithOwner({ name: 'Audio Org', ownerUserId: owner.id });
  const { project } = await createProject({ organizationId: organization.id, name: 'Audio Project' });
  const brief = await createAdStudioBrief({
    organizationId: organization.id,
    projectId: project.id,
    input: INPUT,
    createdByUserId: owner.id,
  });
  const video = await createAdStudioVideo({
    organizationId: organization.id,
    projectId: project.id,
    briefId: brief.id,
    clipIds: ['c1'],
    sceneIds: ['s1'],
    aspectRatio: '9:16',
    durationSeconds: 15,
    requestedBy: owner.id,
  });
  await markAdStudioVideoReady(video, { gcsPath: 'orgs/o/videos/v1.mp4', durationSeconds: 15 });
  const { link } = await createAdShareLink({
    organizationId: organization.id,
    projectId: project.id,
    briefIds: [brief.id],
    label: 'Dana',
    actorId: owner.id,
  });
  return { ownerId: owner.id, orgId: organization.id, projectId: project.id, briefId: brief.id, videoId: video.id, linkId: link.id };
}

describe('ad share audio suggestions persistence & review decisions', () => {
  it('creates, lists by brief/project/link, and preserves gcs_path across reject -> reopen -> approve/version_created', async () => {
    const ctx = await setup();

    const first = await createAdShareAudioSuggestion({
      organizationId: ctx.orgId,
      projectId: ctx.projectId,
      shareLinkId: ctx.linkId,
      briefId: ctx.briefId,
      baseVideoId: ctx.videoId,
      authorName: 'Dana',
      note: 'Warmer opening read',
      gcsPath: 'orgs/o/audio-suggestions/s1.webm',
      mimeType: 'audio/webm;codecs=opus',
      durationSeconds: 12.5,
      byteLength: 240_000,
      edits: {
        ...defaultAdShareAudioEdits(),
        trimStartSec: 0.5,
        trimEndSec: 12,
        offsetSec: 1,
        mixMode: 'mix',
        originalVolume: 0.2,
      },
      now: new Date('2026-12-01T10:00:00.000Z'),
    });
    expect(first).toMatchObject({
      shareLinkId: ctx.linkId,
      briefId: ctx.briefId,
      baseVideoId: ctx.videoId,
      resultingVideoId: null,
      authorName: 'Dana',
      note: 'Warmer opening read',
      mimeType: 'audio/webm',
      status: 'pending',
      rejectionNote: null,
    });

    const second = await createAdShareAudioSuggestion({
      organizationId: ctx.orgId,
      projectId: ctx.projectId,
      shareLinkId: ctx.linkId,
      briefId: ctx.briefId,
      baseVideoId: ctx.videoId,
      authorName: 'Eli',
      gcsPath: 'orgs/o/audio-suggestions/s2.mp4',
      mimeType: 'audio/mp4',
      durationSeconds: 14,
      byteLength: 310_000,
      edits: defaultAdShareAudioEdits(),
      now: new Date('2026-12-01T10:05:00.000Z'),
    });

    expect((await listAdShareAudioSuggestionsForBrief(ctx.orgId, ctx.projectId, ctx.briefId)).map((s) => s.id)).toEqual([
      second.id,
      first.id,
    ]);
    expect((await listAdShareAudioSuggestionsForProject(ctx.orgId, ctx.projectId)).map((s) => s.id)).toEqual([
      second.id,
      first.id,
    ]);
    expect((await listAdShareAudioSuggestionsForLink(ctx.orgId, ctx.projectId, ctx.linkId)).map((s) => s.id)).toEqual([
      first.id,
      second.id,
    ]);

    // Reject preserves Firestore document and gcs_path.
    const rejected = await updateAdShareAudioSuggestionDecision({
      organizationId: ctx.orgId,
      projectId: ctx.projectId,
      suggestionId: first.id,
      action: 'reject',
      rejectionNote: 'Too much room echo',
      actorId: ctx.ownerId,
      now: new Date('2026-12-01T10:10:00.000Z'),
    });
    expect(rejected.status).toBe('rejected');
    expect(rejected.rejectionNote).toBe('Too much room echo');
    const storedAfterReject = await getAdShareAudioSuggestion(ctx.orgId, ctx.projectId, first.id);
    expect(storedAfterReject.gcs_path).toBe('orgs/o/audio-suggestions/s1.webm');

    // Reopen brings it back to pending.
    const reopened = await updateAdShareAudioSuggestionDecision({
      organizationId: ctx.orgId,
      projectId: ctx.projectId,
      suggestionId: first.id,
      action: 'reopen',
      actorId: ctx.ownerId,
    });
    expect(reopened.status).toBe('pending');
    expect(reopened.rejectionNote).toBeNull();
    expect(reopened.decidedOn).toBeNull();

    // Direct transition from rejected -> approved or version_created works too.
    await updateAdShareAudioSuggestionDecision({
      organizationId: ctx.orgId,
      projectId: ctx.projectId,
      suggestionId: first.id,
      action: 'reject',
      actorId: ctx.ownerId,
    });
    const approvedFromRejected = await updateAdShareAudioSuggestionDecision({
      organizationId: ctx.orgId,
      projectId: ctx.projectId,
      suggestionId: first.id,
      action: 'approve_active',
      resultingVideoId: 'vid-new-1',
      actorId: ctx.ownerId,
      now: new Date('2026-12-01T10:20:00.000Z'),
    });
    expect(approvedFromRejected.status).toBe('approved');
    expect(approvedFromRejected.resultingVideoId).toBe('vid-new-1');

    const versionCreated = await updateAdShareAudioSuggestionDecision({
      organizationId: ctx.orgId,
      projectId: ctx.projectId,
      suggestionId: second.id,
      action: 'create_version',
      resultingVideoId: 'vid-new-2',
      actorId: ctx.ownerId,
    });
    expect(versionCreated.status).toBe('version_created');
    expect(versionCreated.resultingVideoId).toBe('vid-new-2');
  });

  it('validates payloads, base video existence, and missing suggestion lookup', async () => {
    const ctx = await setup();
    await expect(
      createAdShareAudioSuggestion({
        organizationId: ctx.orgId,
        projectId: ctx.projectId,
        shareLinkId: ctx.linkId,
        briefId: ctx.briefId,
        baseVideoId: ctx.videoId,
        gcsPath: '',
        mimeType: 'video/mp4',
        durationSeconds: 0,
        byteLength: 100,
        edits: defaultAdShareAudioEdits(),
      }),
    ).rejects.toBeInstanceOf(AdShareAudioSuggestionInvalidError);

    await expect(
      createAdShareAudioSuggestion({
        organizationId: ctx.orgId,
        projectId: ctx.projectId,
        shareLinkId: ctx.linkId,
        briefId: ctx.briefId,
        baseVideoId: 'missing-video',
        gcsPath: 'orgs/o/a.webm',
        mimeType: 'audio/webm',
        durationSeconds: 5,
        byteLength: 1000,
        edits: defaultAdShareAudioEdits(),
      }),
    ).rejects.toBeInstanceOf(AdStudioVideoNotFoundError);

    await expect(
      getAdShareAudioSuggestion(ctx.orgId, ctx.projectId, 'missing-suggestion'),
    ).rejects.toBeInstanceOf(AdShareAudioSuggestionNotFoundError);
  });
});
