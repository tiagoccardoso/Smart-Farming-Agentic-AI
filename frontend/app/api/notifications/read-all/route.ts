import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../../lib/server/request-auth";
import { supabaseAdminRequest } from "../../../../lib/server/supabaseAdmin";

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireRole(request, ["admin", "specialist", "client"]);
    await supabaseAdminRequest(`/rest/v1/notifications?recipient_user_id=eq.${encodeURIComponent(user.id)}&read_at=is.null`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ read_at: new Date().toISOString() })
    });
    return NextResponse.json({ updated: true });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível atualizar as notificações.") }, { status: errorStatus(error) });
  }
}
