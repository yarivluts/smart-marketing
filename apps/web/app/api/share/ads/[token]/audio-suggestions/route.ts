import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  AdShareAudioSuggestionInvalidError,
  AdShareAudioSuggestionLimitError,
  AdStudioBriefNotFoundError,
  AdStudioVideoNotFoundError,
  createAdShareAudioSuggestion,
  emitActivityEvent,
  getAdStudioBrief,
  getAdStudioVideo,
  listAdShareAudioSuggestionsForLink,
} from '@growthos/firebase-orm-models';
import {
  AD_SHARE_AUDIO_MAX_BYTES,
  defaultAdShareAudioEdits,
  isAllowedAdShareAudioMimeType,
  normalizeAudioMimeType,
  sanitizeAdShareAudioEdits,
  validateAdShareAudioSuggestionInput,
} from '@growthos/shared';
import {
  adStudioAudioSuggestionObjectPath,
  audioExtensionForMime,
  resolveAdStudioVideoDeps,
} from '@/lib/ad-studio/engine';
import { isShareableId, resolveShareLink, sharedNotFound, shareLinkCoversBrief } from '@/lib/ad-studio/share';
import { sharedAudioSuggestionMediaSrc } from '@/lib/ad-studio/share-view';

interface RouteParams {
  params: Promise<{ token: string }>;
}

export const dynamic = 'force-dynamic';

/** Lists external client audio suggestions submitted under an active share link. Public, token-gated. */
export async function GET(_request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { token } = await params;
  const link = await resolveShareLink(token);
  if (!link) return sharedNotFound();

  const suggestions = link.allowAudioSuggestions
    ? (await listAdShareAudioSuggestionsForLink(link.organizationId, link.projectId, link.id)).map((item) => ({
        ...item,
        audioSrc: sharedAudioSuggestionMediaSrc(token, item.id),
      }))
    : [];

  return NextResponse.json(
    { allowAudioSuggestions: link.allowAudioSuggestions, suggestions },
    { headers: { 'cache-control': 'no-store' } },
  );
}

interface UploadedAudioLike {
  size: number;
  type?: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

function isUploadedAudioLike(value: unknown): value is UploadedAudioLike {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as UploadedAudioLike).size === 'number' &&
    typeof (value as UploadedAudioLike).arrayBuffer === 'function'
  );
}

/** Uploads an external client audio suggestion and timeline edits onto a shared video. */
export async function POST(request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { token } = await params;
  const link = await resolveShareLink(token);
  if (!link) return sharedNotFound();
  if (!link.allowAudioSuggestions) {
    return NextResponse.json(
      { error: 'audio_suggestions_disabled' },
      { status: 403, headers: { 'cache-control': 'no-store' } },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'invalid_audio_suggestion', reasons: ['invalid_form_data'] },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  const audio = formData.get('audio');
  if (!isUploadedAudioLike(audio) || audio.size <= 0) {
    return NextResponse.json(
      { error: 'invalid_audio_suggestion', reasons: ['missing_audio'] },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }
  if (audio.size > AD_SHARE_AUDIO_MAX_BYTES) {
    return NextResponse.json(
      { error: 'invalid_audio_suggestion', reasons: ['file_too_large'] },
      { status: 413, headers: { 'cache-control': 'no-store' } },
    );
  }

  const briefId = String(formData.get('briefId') ?? '').trim();
  const baseVideoId = String(formData.get('baseVideoId') ?? '').trim();
  if (!briefId || !isShareableId(briefId)) {
    return NextResponse.json(
      { error: 'invalid_audio_suggestion', reasons: ['invalid_brief_id'] },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }
  if (!shareLinkCoversBrief(link, briefId)) {
    return NextResponse.json(
      { error: 'invalid_audio_suggestion', reasons: ['brief_not_in_share_link'] },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  const authorRaw = formData.get('authorName');
  const noteRaw = formData.get('note');
  const authorName = typeof authorRaw === 'string' ? authorRaw : undefined;
  const note = typeof noteRaw === 'string' ? noteRaw : undefined;
  const durationSeconds = Number(formData.get('durationSeconds'));
  const mimeType = normalizeAudioMimeType(typeof audio.type === 'string' ? audio.type : '');
  if (!isAllowedAdShareAudioMimeType(mimeType)) {
    return NextResponse.json(
      { error: 'invalid_audio_suggestion', reasons: ['invalid_mime_type'] },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  let rawEdits: unknown = defaultAdShareAudioEdits();
  const editsRaw = formData.get('edits');
  if (typeof editsRaw === 'string' && editsRaw.trim().length > 0) {
    try {
      rawEdits = JSON.parse(editsRaw);
    } catch {
      return NextResponse.json(
        { error: 'invalid_audio_suggestion', reasons: ['invalid_edits'] },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
  }

  const validationIssues = validateAdShareAudioSuggestionInput({
    briefId,
    baseVideoId,
    authorName,
    note,
    mimeType,
    durationSeconds,
    byteLength: audio.size,
    edits: rawEdits,
  });
  if (validationIssues.length > 0) {
    return NextResponse.json(
      { error: 'invalid_audio_suggestion', reasons: validationIssues },
      { status: 400, headers: { 'cache-control': 'no-store' } },
    );
  }

  try {
    const [brief, baseVideo] = await Promise.all([
      getAdStudioBrief(link.organizationId, link.projectId, briefId),
      getAdStudioVideo(link.organizationId, link.projectId, briefId, baseVideoId),
    ]);

    const buffer = Buffer.from(await audio.arrayBuffer());
    const ext = audioExtensionForMime(mimeType);
    const gcsPath = adStudioAudioSuggestionObjectPath({
      organizationId: link.organizationId,
      projectId: link.projectId,
      briefId,
      suggestionId: randomUUID(),
      ext,
    });

    const { storage } = resolveAdStudioVideoDeps();
    await storage.upload(gcsPath, buffer, mimeType);

    const edits = sanitizeAdShareAudioEdits(rawEdits, baseVideo.duration_seconds);
    const created = await createAdShareAudioSuggestion({
      organizationId: link.organizationId,
      projectId: link.projectId,
      shareLinkId: link.id,
      briefId,
      baseVideoId,
      authorName,
      note,
      gcsPath,
      mimeType,
      durationSeconds,
      byteLength: buffer.byteLength,
      edits,
    });

    await emitActivityEvent({
      source: 'ad_studio',
      kind: 'audio_suggestion_received',
      organizationId: link.organizationId,
      projectId: link.projectId,
      briefId,
      item: 'video',
      subject: brief.name,
      forceNotify: true,
      actor: 'external_client',
    });

    return NextResponse.json(
      {
        item: {
          ...created,
          audioSrc: sharedAudioSuggestionMediaSrc(token, created.id),
        },
      },
      { status: 201, headers: { 'cache-control': 'no-store' } },
    );
  } catch (err) {
    if (err instanceof AdShareAudioSuggestionInvalidError) {
      return NextResponse.json(
        { error: 'invalid_audio_suggestion', reasons: err.reasons },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof AdStudioBriefNotFoundError || err instanceof AdStudioVideoNotFoundError) {
      return NextResponse.json(
        { error: 'not_found' },
        { status: 404, headers: { 'cache-control': 'no-store' } },
      );
    }
    if (err instanceof AdShareAudioSuggestionLimitError) {
      return NextResponse.json(
        { error: 'audio_suggestion_limit_reached' },
        { status: 429, headers: { 'cache-control': 'no-store' } },
      );
    }
    throw err;
  }
}
