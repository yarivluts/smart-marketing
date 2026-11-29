import { NextResponse, type NextRequest } from 'next/server';
import { requireProjectPermission } from '@/lib/orgs/access';
import { parseJsonBody } from '@/lib/http/parse-json-body';
import { adStudioErrorResponse } from '@/lib/ad-studio/http';
import {
  resolveAdStudioVideoDeps,
  scanBriefSitePages,
  setBriefSitePageSelection,
  updateBriefSitePageNarration,
} from '@/lib/ad-studio/engine';

interface RouteParams {
  params: Promise<{ orgId: string; projectId: string; briefId: string }>;
}

export const maxDuration = 300;

/**
 * Signs in with saved product demo access (or uses an explicitly supplied product URL), captures
 * inside-the-product screens, generates & synthesizes voice-over narration, and stores smooth
 * scrolling clips on the brief. Gated on `ai.use`.
 */
export async function POST(request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { orgId, projectId, briefId } = await params;
  const { user, error } = await requireProjectPermission(orgId, projectId, 'ai.use');
  if (error) return error;

  let siteUrl: string | undefined;
  let requireDemoAccess = false;
  const rawBody = await request.text().catch(() => '');
  if (rawBody.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }
    if (parsed && typeof parsed === 'object') {
      if ('siteUrl' in parsed) {
        const candidate = (parsed as { siteUrl?: unknown }).siteUrl;
        if (candidate !== undefined && candidate !== null && typeof candidate !== 'string') {
          return NextResponse.json({ error: 'site_scroll', code: 'invalid_url' }, { status: 400 });
        }
        siteUrl = typeof candidate === 'string' && candidate.trim().length > 0 ? candidate : undefined;
      }
      if ('requireDemoAccess' in parsed && (parsed as { requireDemoAccess?: unknown }).requireDemoAccess === true) {
        requireDemoAccess = true;
      }
    }
  }

  try {
    const { llm, tts, storage, runner } = resolveAdStudioVideoDeps();
    const sitePages = await scanBriefSitePages(
      {
        organizationId: orgId,
        projectId,
        briefId,
        actorId: user.id,
        siteUrl,
        ...(requireDemoAccess ? { requireDemoAccess: true } : {}),
      },
      { llm, tts, storage, runner },
    );
    return NextResponse.json({ sitePages });
  } catch (err) {
    return adStudioErrorResponse(err);
  }
}

/** Updates which scanned scrolling clips are woven into the video, or updates a clip's narration. */
export async function PATCH(request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { orgId, projectId, briefId } = await params;
  const { user, error } = await requireProjectPermission(orgId, projectId, 'ai.use');
  if (error) return error;

  const parsed = await parseJsonBody<{
    selectedPageIds?: unknown;
    pageNarration?: { pageId?: unknown; voiceover?: unknown };
  }>(request);
  if (parsed.error) return parsed.error;

  const pageNarration = parsed.body?.pageNarration;
  if (pageNarration && typeof pageNarration === 'object') {
    if (typeof pageNarration.pageId !== 'string' || typeof pageNarration.voiceover !== 'string') {
      return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
    }
    try {
      const { llm, tts, storage, runner } = resolveAdStudioVideoDeps();
      const sitePages = await updateBriefSitePageNarration(
        {
          organizationId: orgId,
          projectId,
          briefId,
          actorId: user.id,
          pageId: pageNarration.pageId,
          voiceover: pageNarration.voiceover,
        },
        { llm, tts, storage, runner },
      );
      return NextResponse.json({ sitePages });
    } catch (err) {
      return adStudioErrorResponse(err);
    }
  }

  const selected = parsed.body?.selectedPageIds;
  if (!Array.isArray(selected) || selected.some((id) => typeof id !== 'string')) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  try {
    const sitePages = await setBriefSitePageSelection({
      organizationId: orgId,
      projectId,
      briefId,
      selectedPageIds: selected,
    });
    return NextResponse.json({ sitePages });
  } catch (err) {
    return adStudioErrorResponse(err);
  }
}
