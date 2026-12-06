import {
  AD_SHARE_AUDIO_MAX_PER_LINK,
  AD_SHARE_AUDIO_REJECTION_NOTE_MAX,
  isAdShareAudioDecisionAction,
  normalizeAudioMimeType,
  sanitizeAdShareAudioEdits,
  validateAdShareAudioSuggestionInput,
  type AdShareAudioDecisionAction,
  type AdShareAudioEdits,
  type AdShareAudioSuggestionView,
} from '@growthos/shared';
import { AdShareAudioSuggestionModel } from '../models/ad-share-audio-suggestion.model';
import { ProjectModel } from '../models/project.model';
import { getAdStudioBrief } from './ad-studio.service';
import { getAdStudioVideo } from './ad-studio-video.service';
import { recordAuditLogEntry } from './audit-log.service';
import { ProjectNotFoundError } from './resource-library.service';

export class AdShareAudioSuggestionInvalidError extends Error {
  constructor(public readonly reasons: string[]) {
    super(`Invalid audio suggestion: ${reasons.join(', ')}`);
    this.name = 'AdShareAudioSuggestionInvalidError';
  }
}

export class AdShareAudioSuggestionNotFoundError extends Error {
  constructor() {
    super('No audio suggestion with this id exists in this project.');
    this.name = 'AdShareAudioSuggestionNotFoundError';
  }
}

export class AdShareAudioSuggestionLimitError extends Error {
  constructor() {
    super('This share link has reached its audio suggestion limit.');
    this.name = 'AdShareAudioSuggestionLimitError';
  }
}

function pathParams(organizationId: string, projectId: string) {
  return { organization_id: organizationId, project_id: projectId };
}

async function requireProject(organizationId: string, projectId: string): Promise<void> {
  const project = await ProjectModel.init(projectId, { organization_id: organizationId });
  if (!project || project.organization_id !== organizationId) throw new ProjectNotFoundError();
}

export function toAdShareAudioSuggestionView(
  model: AdShareAudioSuggestionModel,
  audioSrc?: string,
): AdShareAudioSuggestionView {
  return {
    id: model.id,
    shareLinkId: model.share_link_id,
    briefId: model.brief_id,
    baseVideoId: model.base_video_id,
    resultingVideoId: model.resulting_video_id ?? null,
    authorName: model.author_name,
    note: model.note ?? null,
    mimeType: model.mime_type,
    durationSeconds: model.duration_seconds,
    byteLength: model.byte_length,
    edits: sanitizeAdShareAudioEdits(model.edits),
    status: model.status,
    rejectionNote: model.rejection_note ?? null,
    createdOn: model.created_on,
    decidedOn: model.decided_on ?? null,
    ...(audioSrc ? { audioSrc } : {}),
  };
}

/** Lists all audio suggestions for a specific brief in a project, newest first. */
export async function listAdShareAudioSuggestionsForBrief(
  organizationId: string,
  projectId: string,
  briefId: string,
): Promise<AdShareAudioSuggestionView[]> {
  await requireProject(organizationId, projectId);
  const rows = await AdShareAudioSuggestionModel.initPath(pathParams(organizationId, projectId))
    .where('brief_id', '==', briefId)
    .get();
  return rows
    .filter((row) => row.organization_id === organizationId && row.project_id === projectId)
    .sort((a, b) => b.created_on.localeCompare(a.created_on))
    .map((row) => toAdShareAudioSuggestionView(row));
}

/** Lists all audio suggestions across a project, newest first. */
export async function listAdShareAudioSuggestionsForProject(
  organizationId: string,
  projectId: string,
): Promise<AdShareAudioSuggestionView[]> {
  await requireProject(organizationId, projectId);
  const rows = await AdShareAudioSuggestionModel.initPath(pathParams(organizationId, projectId)).query().get();
  return rows
    .filter((row) => row.organization_id === organizationId && row.project_id === projectId)
    .sort((a, b) => b.created_on.localeCompare(a.created_on))
    .map((row) => toAdShareAudioSuggestionView(row));
}

/** Lists audio suggestions submitted under a specific share link, oldest first. */
export async function listAdShareAudioSuggestionsForLink(
  organizationId: string,
  projectId: string,
  shareLinkId: string,
): Promise<AdShareAudioSuggestionView[]> {
  const rows = await AdShareAudioSuggestionModel.initPath(pathParams(organizationId, projectId)).query().get();
  return rows
    .filter((row) => row.organization_id === organizationId && row.project_id === projectId && row.share_link_id === shareLinkId)
    .sort((a, b) => a.created_on.localeCompare(b.created_on))
    .map((row) => toAdShareAudioSuggestionView(row));
}

export async function getAdShareAudioSuggestion(
  organizationId: string,
  projectId: string,
  suggestionId: string,
): Promise<AdShareAudioSuggestionModel> {
  const row = await AdShareAudioSuggestionModel.init(suggestionId, pathParams(organizationId, projectId));
  if (!row || row.organization_id !== organizationId || row.project_id !== projectId) {
    throw new AdShareAudioSuggestionNotFoundError();
  }
  return row;
}

/** Creates an external client audio suggestion attached to an existing brief video. Audited. */
export async function createAdShareAudioSuggestion(params: {
  organizationId: string;
  projectId: string;
  shareLinkId: string;
  briefId: string;
  baseVideoId: string;
  authorName?: string | null;
  note?: string | null;
  gcsPath: string;
  mimeType: string;
  durationSeconds: number;
  byteLength: number;
  edits: AdShareAudioEdits;
  now?: Date;
}): Promise<AdShareAudioSuggestionView> {
  const issues = validateAdShareAudioSuggestionInput({
    briefId: params.briefId,
    baseVideoId: params.baseVideoId,
    authorName: params.authorName,
    note: params.note,
    mimeType: params.mimeType,
    durationSeconds: params.durationSeconds,
    byteLength: params.byteLength,
    edits: params.edits,
  });
  if (typeof params.shareLinkId !== 'string' || !params.shareLinkId.trim()) {
    issues.push('invalid_share_link_id');
  }
  if (typeof params.gcsPath !== 'string' || !params.gcsPath.trim()) {
    issues.push('invalid_gcs_path');
  }
  if (issues.length > 0) {
    throw new AdShareAudioSuggestionInvalidError(issues);
  }

  await requireProject(params.organizationId, params.projectId);
  const brief = await getAdStudioBrief(params.organizationId, params.projectId, params.briefId);
  const baseVideo = await getAdStudioVideo(
    params.organizationId,
    params.projectId,
    params.briefId,
    params.baseVideoId,
  );

  const existing = await AdShareAudioSuggestionModel.initPath(pathParams(params.organizationId, params.projectId))
    .query()
    .get();
  const linkCount = existing.filter((entry) => entry.share_link_id === params.shareLinkId).length;
  if (linkCount >= AD_SHARE_AUDIO_MAX_PER_LINK) {
    throw new AdShareAudioSuggestionLimitError();
  }

  const nowIso = (params.now ?? new Date()).toISOString();
  const row = new AdShareAudioSuggestionModel();
  row.organization_id = params.organizationId;
  row.project_id = params.projectId;
  row.share_link_id = params.shareLinkId.trim();
  row.brief_id = params.briefId;
  row.base_video_id = params.baseVideoId;
  row.resulting_video_id = null;
  row.author_name = (params.authorName ?? '').trim();
  row.note = params.note?.trim() || null;
  row.gcs_path = params.gcsPath.trim();
  row.mime_type = normalizeAudioMimeType(params.mimeType);
  row.duration_seconds = params.durationSeconds;
  row.byte_length = params.byteLength;
  row.edits = sanitizeAdShareAudioEdits(params.edits, baseVideo.duration_seconds);
  row.status = 'pending';
  row.rejection_note = null;
  row.created_on = nowIso;
  row.decided_on = null;
  row.decided_by = null;
  row.setPathParams(pathParams(params.organizationId, params.projectId));
  await row.save();

  try {
    await recordAuditLogEntry({
      organizationId: params.organizationId,
      projectId: params.projectId,
      actorType: 'user',
      actorId: `client:${params.shareLinkId.slice(0, 12)}`,
      action: 'ad_studio.audio_suggestion_created',
      targetType: 'ad_share_audio_suggestion',
      targetId: row.id,
      summary: `Client audio suggestion added on ${brief.name}`,
    });
  } catch {
    // Best-effort audit write.
  }

  return toAdShareAudioSuggestionView(row);
}

/**
 * Updates an audio suggestion's review decision (`approve_active`, `create_version`, `reject`, or `reopen`).
 * Rejecting preserves the Firestore record and `gcs_path` so an admin can reopen or approve it later.
 */
export async function updateAdShareAudioSuggestionDecision(params: {
  organizationId: string;
  projectId: string;
  suggestionId: string;
  action: AdShareAudioDecisionAction;
  resultingVideoId?: string | null;
  rejectionNote?: string | null;
  actorId: string;
  now?: Date;
}): Promise<AdShareAudioSuggestionView> {
  if (!isAdShareAudioDecisionAction(params.action)) {
    throw new AdShareAudioSuggestionInvalidError(['invalid_action']);
  }
  if (
    params.rejectionNote !== undefined &&
    params.rejectionNote !== null &&
    params.rejectionNote.trim().length > AD_SHARE_AUDIO_REJECTION_NOTE_MAX
  ) {
    throw new AdShareAudioSuggestionInvalidError(['rejection_note_too_long']);
  }

  const row = await getAdShareAudioSuggestion(params.organizationId, params.projectId, params.suggestionId);
  const nowIso = (params.now ?? new Date()).toISOString();

  if (params.action === 'approve_active') {
    row.status = 'approved';
    if (params.resultingVideoId !== undefined) row.resulting_video_id = params.resultingVideoId;
    row.rejection_note = null;
    row.decided_on = nowIso;
    row.decided_by = params.actorId;
  } else if (params.action === 'create_version') {
    row.status = 'version_created';
    if (params.resultingVideoId !== undefined) row.resulting_video_id = params.resultingVideoId;
    row.rejection_note = null;
    row.decided_on = nowIso;
    row.decided_by = params.actorId;
  } else if (params.action === 'reject') {
    row.status = 'rejected';
    row.rejection_note = params.rejectionNote?.trim() || null;
    row.decided_on = nowIso;
    row.decided_by = params.actorId;
  } else {
    row.status = 'pending';
    row.rejection_note = null;
    row.decided_on = null;
    row.decided_by = null;
  }

  await row.save();

  try {
    await recordAuditLogEntry({
      organizationId: params.organizationId,
      projectId: params.projectId,
      actorType: 'user',
      actorId: params.actorId,
      action: 'ad_studio.audio_suggestion_decided',
      targetType: 'ad_share_audio_suggestion',
      targetId: row.id,
      summary: `Audio suggestion ${row.id} marked ${row.status}`,
    });
  } catch {
    // Best-effort audit write.
  }

  return toAdShareAudioSuggestionView(row);
}
