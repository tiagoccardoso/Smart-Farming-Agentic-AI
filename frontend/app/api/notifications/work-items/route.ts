import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../../lib/server/request-auth";
import { isUuid, type NotificationSource, type NotificationWorkItem } from "../../../../lib/server/notifications";
import { supabaseAdminRequest } from "../../../../lib/server/supabaseAdmin";

type ProfileRow = { id: string; role: string; status: string | null };
type WorkRow = NotificationWorkItem & { id: string; assigned_to: string | null };
type ExistingWorkRow = { id: string; assigned_to: string | null };

export async function PATCH(request: NextRequest) {
  try {
    const { user, profile } = await requireRole(request, ["admin", "specialist"]);
    const payload = (await request.json().catch(() => null)) as {
      sourceType?: NotificationSource;
      sourceId?: string;
      assignedTo?: string | null;
      status?: string;
      internalNotes?: string;
    } | null;
    if (!payload || !["request", "case", "opinion"].includes(payload.sourceType ?? "") || !isUuid(payload.sourceId)) {
      return NextResponse.json({ error: "Solicitação inválida." }, { status: 400 });
    }
    const sourceType = payload.sourceType;
    const sourceId = payload.sourceId;
    let sourceStatus: string | null = null;
    if (sourceType === "request") {
      const rows = await supabaseAdminRequest<Array<{ status: string }>>(`/rest/v1/specialist_visit_requests?id=eq.${sourceId}&select=status&limit=1`, { method: "GET" });
      if (!rows[0]) return NextResponse.json({ error: "Solicitação não encontrada." }, { status: 404 });
      sourceStatus = rows[0].status;
    } else if (sourceType === "case") {
      const rows = await supabaseAdminRequest<Array<{ human_review_status: string }>>(`/rest/v1/agronomic_cases?id=eq.${sourceId}&select=human_review_status&limit=1`, { method: "GET" });
      if (!rows[0]) return NextResponse.json({ error: "Caso não encontrado." }, { status: 404 });
      sourceStatus = rows[0].human_review_status;
    } else {
      const rows = await supabaseAdminRequest<Array<{ status: string }>>(`/rest/v1/technical_opinions?id=eq.${sourceId}&select=status&limit=1`, { method: "GET" });
      if (!rows[0]) return NextResponse.json({ error: "Demanda técnica não encontrada." }, { status: 404 });
      sourceStatus = rows[0].status;
    }
    const existing = await supabaseAdminRequest<ExistingWorkRow[]>(`/rest/v1/notification_work_items?source_type=eq.${sourceType}&source_id=eq.${sourceId}&select=id,assigned_to&limit=1`, { method: "GET" });

    if (profile.role !== "admin" && existing[0]?.assigned_to && existing[0].assigned_to !== user.id) {
      return NextResponse.json({ error: "Este atendimento está atribuído a outra pessoa da equipe." }, { status: 403 });
    }

    if (profile.role !== "admin" && payload.assignedTo === null && existing[0]?.assigned_to && existing[0].assigned_to !== user.id) {
      return NextResponse.json({ error: "Somente quem assumiu o atendimento ou um administrador pode liberá-lo." }, { status: 403 });
    }

    const update: Record<string, unknown> = { updated_by: user.id, updated_at: new Date().toISOString() };
    if (payload.assignedTo !== undefined) {
      if (payload.assignedTo !== null && !isUuid(payload.assignedTo)) return NextResponse.json({ error: "Responsável inválido." }, { status: 400 });
      if (profile.role !== "admin" && payload.assignedTo !== null && payload.assignedTo !== user.id) {
        return NextResponse.json({ error: "Especialistas só podem assumir o próprio atendimento." }, { status: 403 });
      }
      if (payload.assignedTo) {
        const staff = await supabaseAdminRequest<ProfileRow[]>(`/rest/v1/profiles?id=eq.${payload.assignedTo}&select=id,role,status&limit=1`, { method: "GET" });
        if (!staff[0] || !["admin", "specialist"].includes(staff[0].role) || staff[0].status === "inactive") {
          return NextResponse.json({ error: "O responsável precisa ser um membro ativo da equipe." }, { status: 400 });
        }
      }
      update.assigned_to = payload.assignedTo;
    }
    if (payload.status !== undefined) {
      if (!["new", "in_progress", "waiting_customer"].includes(payload.status)) {
        return NextResponse.json({ error: "Status de atendimento inválido." }, { status: 400 });
      }
      const isClosed = sourceType === "request"
        ? ["concluido", "cancelado"].includes(sourceStatus ?? "")
        : sourceType === "case"
          ? ["completed", "reviewed", "rejected", "cancelled"].includes(sourceStatus ?? "")
          : ["respondido", "concluido", "cancelado"].includes(sourceStatus ?? "");
      if (isClosed) return NextResponse.json({ error: "O registro já foi concluído ou cancelado e não pode voltar à fila." }, { status: 409 });
      update.status = payload.status;
    }
    if (payload.internalNotes !== undefined) {
      if (typeof payload.internalNotes !== "string" || payload.internalNotes.length > 4000) {
        return NextResponse.json({ error: "As observações devem ter até 4.000 caracteres." }, { status: 400 });
      }
      update.internal_notes = payload.internalNotes.trim();
    }
    if (Object.keys(update).length === 2) return NextResponse.json({ error: "Nenhuma alteração informada." }, { status: 400 });
    if (profile.role !== "admin" && !existing[0]?.assigned_to && (payload.status !== undefined || payload.internalNotes !== undefined)) update.assigned_to = user.id;

    let rows: WorkRow[];
    if (existing.length) {
      const assigneeGuard = profile.role === "admin"
        ? ""
        : existing[0].assigned_to
          ? `&assigned_to=eq.${user.id}`
          : "&assigned_to=is.null";
      rows = await supabaseAdminRequest<WorkRow[]>(`/rest/v1/notification_work_items?source_type=eq.${sourceType}&source_id=eq.${sourceId}${assigneeGuard}&select=*`, {
        method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(update)
      });
      if (!rows[0]) return NextResponse.json({ error: "Outra pessoa assumiu este atendimento; atualize a Central antes de editar." }, { status: 409 });
    } else {
      rows = await supabaseAdminRequest<WorkRow[]>("/rest/v1/notification_work_items?select=*", {
        method: "POST", headers: { Prefer: "return=representation" },
        body: JSON.stringify({ source_type: sourceType, source_id: sourceId, status: payload.status ?? "new", ...update })
      });
      if (!rows[0]) return NextResponse.json({ error: "Não foi possível assumir o atendimento; atualize a Central." }, { status: 409 });
    }

    await supabaseAdminRequest("/rest/v1/notification_audit_log", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        actor_id: user.id,
        action: payload.internalNotes !== undefined ? "internal_notes_updated" : "work_item_updated",
        target_type: sourceType,
        target_id: sourceId,
        details: { status: payload.status ?? null, assigned_to: payload.assignedTo ?? null, notes_changed: payload.internalNotes !== undefined }
      })
    });
    return NextResponse.json({ workItem: rows[0] ?? null });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível atualizar o atendimento.") }, { status: errorStatus(error) });
  }
}
