import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../../lib/server/request-auth";
import { isUuid } from "../../../../lib/server/notifications";
import { supabaseAdminRequest } from "../../../../lib/server/supabaseAdmin";

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const { user } = await requireRole(request, ["admin", "specialist", "client"]);
    if (!isUuid(params.id)) return NextResponse.json({ error: "Notificação inválida." }, { status: 400 });
    const payload = (await request.json().catch(() => null)) as { action?: string } | null;
    if (payload?.action !== "read" && payload?.action !== "archive") {
      return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
    }
    const field = payload.action === "read" ? "read_at" : "archived_at";
    const rows = await supabaseAdminRequest<Array<{ id: string }>>(
      `/rest/v1/notifications?id=eq.${params.id}&recipient_user_id=eq.${encodeURIComponent(user.id)}&select=id`,
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ [field]: new Date().toISOString() }) }
    );
    if (!rows.length) return NextResponse.json({ error: "Notificação não encontrada." }, { status: 404 });
    return NextResponse.json({ updated: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível atualizar a notificação.") }, { status: errorStatus(error) });
  }
}
