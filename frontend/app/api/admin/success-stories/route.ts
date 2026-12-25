/** Moderação dos casos de sucesso. Administradores e especialistas. */

import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "../../../../lib/server/request-auth";
import { listStoriesForAdmin, moderateStory } from "../../../../lib/server/success-stories";
import { storyErrorResponse } from "../../../../lib/server/success-stories-response";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user, profile } = await requireRole(request, ["admin", "specialist"]);
    return NextResponse.json({ stories: await listStoriesForAdmin({ id: user.id, role: profile.role }) });
  } catch (error) {
    return storyErrorResponse(error, "Não foi possível carregar os relatos.");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user, profile } = await requireRole(request, ["admin", "specialist"]);
    const payload = (await request.json().catch(() => null)) as { id?: unknown; action?: unknown; reason?: unknown } | null;
    const status = await moderateStory({ id: user.id, role: profile.role }, payload ?? {});
    return NextResponse.json({ status });
  } catch (error) {
    return storyErrorResponse(error, "Não foi possível atualizar o relato.");
  }
}
