import { NextResponse, type NextRequest } from 'next/server';
import {
  AdShareLinkNotFoundError,
  revokeAdShareLink,
  updateAdShareLinkSettings,
} from '@growthos/firebase-orm-models';
import { requireProjectPermission } from '@/lib/orgs/access';
import { parseJsonBody } from '@/lib/http/parse-json-body';
import { adStudioErrorResponse } from '@/lib/ad-studio/http';
import { ensureFirestoreOrm } from '@/lib/firebase/firestore';

interface RouteParams {
  params: Promise<{ orgId: string; projectId: string; linkId: string }>;
}

/** Updates mutable settings (such as audio suggestions toggle) on an active share link. `project.configure`. */
export async function PATCH(request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { orgId, projectId, linkId } = await params;
  const { user, error } = await requireProjectPermission(orgId, projectId, 'project.configure');
  if (error) return error;
  const parsed = await parseJsonBody<{ allowAudioSuggestions?: unknown }>(request);
  if (parsed.error) return parsed.error;
  if (typeof parsed.body?.allowAudioSuggestions !== 'boolean') {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }
  try {
    await ensureFirestoreOrm();
    const link = await updateAdShareLinkSettings({
      organizationId: orgId,
      projectId,
      linkId,
      allowAudioSuggestions: parsed.body.allowAudioSuggestions,
      actorId: user.id,
    });
    return NextResponse.json({ link });
  } catch (err) {
    if (err instanceof AdShareLinkNotFoundError) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    return adStudioErrorResponse(err);
  }
}

/** Revokes a client share link at once; the client then sees "link no longer active". `project.configure`. */
export async function DELETE(_request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { orgId, projectId, linkId } = await params;
  const { user, error } = await requireProjectPermission(orgId, projectId, 'project.configure');
  if (error) return error;
  try {
    await ensureFirestoreOrm();
    return NextResponse.json({ link: await revokeAdShareLink({ organizationId: orgId, projectId, linkId, actorId: user.id }) });
  } catch (err) {
    if (err instanceof AdShareLinkNotFoundError) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    return adStudioErrorResponse(err);
  }
}
