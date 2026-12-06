import { NextResponse, type NextRequest } from 'next/server';
import {
  getAdShareAudioSuggestion,
  updateAdShareAudioSuggestionDecision,
} from '@growthos/firebase-orm-models';
import { isAdShareAudioDecisionAction } from '@growthos/shared';
import { requireProjectPermission } from '@/lib/orgs/access';
import { ensureFirestoreOrm } from '@/lib/firebase/firestore';
import { parseJsonBody } from '@/lib/http/parse-json-body';
import { adStudioErrorResponse } from '@/lib/ad-studio/http';
import {
  applyAudioSuggestionToVideo,
  resolveAdStudioVideoDeps,
  toAdStudioVideoView,
} from '@/lib/ad-studio/engine';

interface RouteParams {
  params: Promise<{ orgId: string; projectId: string; briefId: string; suggestionId: string }>;
}

export const maxDuration = 120;

/**
 * Admin review decision on a client audio suggestion:
 * - `reject` / `reopen`: updates status while preserving Firestore + GCS media.
 * - `approve_active` / `create_version`: renders a new MP4 video version with FFmpeg and updates status.
 */
export async function POST(request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { orgId, projectId, briefId, suggestionId } = await params;
  const { user, error } = await requireProjectPermission(orgId, projectId, 'ai.use');
  if (error) return error;

  const parsed = await parseJsonBody<{
    action?: unknown;
    label?: unknown;
    rejectionNote?: unknown;
  }>(request);
  if (parsed.error) return parsed.error;
  const body = parsed.body ?? {};
  if (!isAdShareAudioDecisionAction(body.action)) {
    return NextResponse.json({ error: 'invalid_decision' }, { status: 400 });
  }
  if (body.label !== undefined && body.label !== null && typeof body.label !== 'string') {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  if (body.rejectionNote !== undefined && body.rejectionNote !== null && typeof body.rejectionNote !== 'string') {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  try {
    await ensureFirestoreOrm();
    const existing = await getAdShareAudioSuggestion(orgId, projectId, suggestionId);
    if (existing.brief_id !== briefId) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }

    if (body.action === 'reject' || body.action === 'reopen') {
      const suggestion = await updateAdShareAudioSuggestionDecision({
        organizationId: orgId,
        projectId,
        suggestionId,
        action: body.action,
        rejectionNote: typeof body.rejectionNote === 'string' ? body.rejectionNote : null,
        actorId: user.id,
      });
      return NextResponse.json({ suggestion });
    }

    const { storage, runner } = resolveAdStudioVideoDeps();
    const video = await applyAudioSuggestionToVideo(
      {
        organizationId: orgId,
        projectId,
        briefId,
        suggestionId,
        actorId: user.id,
        makeActive: body.action === 'approve_active',
        ...(typeof body.label === 'string' ? { label: body.label } : {}),
      },
      { storage, runner },
    );

    const suggestion = await updateAdShareAudioSuggestionDecision({
      organizationId: orgId,
      projectId,
      suggestionId,
      action: body.action,
      resultingVideoId: video.id,
      actorId: user.id,
    });

    return NextResponse.json({ suggestion, video: toAdStudioVideoView(video) });
  } catch (err) {
    return adStudioErrorResponse(err);
  }
}
