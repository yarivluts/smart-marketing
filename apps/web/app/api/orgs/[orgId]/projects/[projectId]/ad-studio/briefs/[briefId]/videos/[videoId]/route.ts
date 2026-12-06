import { NextResponse, type NextRequest } from 'next/server';
import {
  chooseAdStudioVideo,
  renameAdStudioVideo,
  type AdStudioVideoModel,
} from '@growthos/firebase-orm-models';
import { requireProjectPermission } from '@/lib/orgs/access';
import { ensureFirestoreOrm } from '@/lib/firebase/firestore';
import { parseJsonBody } from '@/lib/http/parse-json-body';
import { adStudioErrorResponse } from '@/lib/ad-studio/http';
import { toAdStudioVideoView } from '@/lib/ad-studio/engine';

interface RouteParams {
  params: Promise<{ orgId: string; projectId: string; briefId: string; videoId: string }>;
}

/** Updates an assembled video version: sets it as the active (`chosen: true`) version and/or renames its label. */
export async function PATCH(request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { orgId, projectId, briefId, videoId } = await params;
  const { error } = await requireProjectPermission(orgId, projectId, 'ai.use');
  if (error) return error;

  const parsed = await parseJsonBody<{ chosen?: unknown; label?: unknown }>(request);
  if (parsed.error) return parsed.error;
  const body = parsed.body ?? {};

  const wantsChoose = body.chosen !== undefined;
  const wantsLabel = body.label !== undefined;
  if (!wantsChoose && !wantsLabel) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  if (wantsChoose && body.chosen !== true) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  if (wantsLabel && body.label !== null && typeof body.label !== 'string') {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  try {
    await ensureFirestoreOrm();
    let video: AdStudioVideoModel;
    if (wantsChoose) {
      video = await chooseAdStudioVideo({
        organizationId: orgId,
        projectId,
        briefId,
        videoId,
      });
      if (wantsLabel) {
        video = await renameAdStudioVideo({
          organizationId: orgId,
          projectId,
          briefId,
          videoId,
          label: body.label as string | null,
        });
      }
    } else {
      video = await renameAdStudioVideo({
        organizationId: orgId,
        projectId,
        briefId,
        videoId,
        label: body.label as string | null,
      });
    }
    return NextResponse.json({ video: toAdStudioVideoView(video) });
  } catch (err) {
    return adStudioErrorResponse(err);
  }
}
