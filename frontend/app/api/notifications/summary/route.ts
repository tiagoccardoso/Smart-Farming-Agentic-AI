import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../../lib/server/request-auth";
import { supabaseAdminRequest } from "../../../../lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

type Summary = {
  unreadCount: number;
  pendingCount: number;
  resolvedCount: number;
  categories: { newQuotes: number; newAppointments: number; technicalOpinions: number; clientMessages: number; overdue: number; upcoming: number };
  items: unknown[];
};

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireRole(request, ["admin", "specialist"]);
    const summary = await supabaseAdminRequest<Summary>("/rest/v1/rpc/get_notification_summary", {
      method: "POST", body: JSON.stringify({ p_user_id: user.id })
    });
    return NextResponse.json(summary);
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível carregar as pendências.") }, { status: errorStatus(error) });
  }
}
