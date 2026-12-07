import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../../../lib/server/request-auth";
import { supabaseAdminRequest } from "../../../../../lib/server/supabaseAdmin";
import { getNotificationProviderAvailability } from "../../../../../lib/server/notification-providers";

export const dynamic = "force-dynamic";

type Setting = {
  event_type: string;
  enabled: boolean;
  email_enabled: boolean;
  whatsapp_enabled: boolean;
  reminder_hours: number[];
  max_reminders: number;
};

const EVENT_TYPES = new Set([
  "new_quote", "new_appointment", "new_technical_opinion", "human_review_requested", "client_message",
  "appointment_confirmed", "appointment_cancelled", "appointment_upcoming", "request_unattended", "request_overdue", "delivery_failed"
]);

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, ["admin"]);
    const [settings, tests] = await Promise.all([
      supabaseAdminRequest<Setting[]>("/rest/v1/notification_settings?select=*&order=event_type.asc", { method: "GET" }),
      supabaseAdminRequest<Array<{ target_id: string; details: { success?: boolean }; created_at: string }>>("/rest/v1/notification_audit_log?action=eq.notification_test&target_type=eq.channel&select=target_id,details,created_at&order=created_at.desc&limit=20", { method: "GET" })
    ]);
    const lastTestByChannel = new Map<string, { success: boolean; createdAt: string }>();
    for (const test of tests) if (!lastTestByChannel.has(test.target_id)) lastTestByChannel.set(test.target_id, { success: test.details.success === true, createdAt: test.created_at });
    const availability = getNotificationProviderAvailability();
    return NextResponse.json({ settings, providers: {
      email: { ...availability.email, lastTest: lastTestByChannel.get("email") ?? null },
      whatsapp: { ...availability.whatsapp, lastTest: lastTestByChannel.get("whatsapp") ?? null }
    } });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível carregar as configurações.") }, { status: errorStatus(error) });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireRole(request, ["admin"]);
    const payload = (await request.json().catch(() => null)) as Partial<Setting> | null;
    if (!payload || !EVENT_TYPES.has(payload.event_type ?? "")) return NextResponse.json({ error: "Evento inválido." }, { status: 400 });
    const update: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: user.id };
    for (const key of ["enabled", "email_enabled", "whatsapp_enabled"] as const) {
      if (payload[key] !== undefined) {
        if (typeof payload[key] !== "boolean") return NextResponse.json({ error: "Preferência inválida." }, { status: 400 });
        update[key] = payload[key];
      }
    }
    if (payload.reminder_hours !== undefined) {
      if (!Array.isArray(payload.reminder_hours) || payload.reminder_hours.length > 10 || payload.reminder_hours.some((value) => !Number.isInteger(value) || value < 0 || value > 720)) {
        return NextResponse.json({ error: "Os intervalos de lembrete devem ser inteiros entre 0 e 720 horas." }, { status: 400 });
      }
      update.reminder_hours = [...new Set(payload.reminder_hours)].sort((a, b) => a - b);
    }
    if (payload.max_reminders !== undefined) {
      if (!Number.isInteger(payload.max_reminders) || payload.max_reminders < 0 || payload.max_reminders > 10) return NextResponse.json({ error: "O limite deve ficar entre 0 e 10." }, { status: 400 });
      update.max_reminders = payload.max_reminders;
    }
    for (const [field, channel] of [["email_enabled", "email"], ["whatsapp_enabled", "whatsapp"]] as const) {
      if (payload[field] !== true) continue;
      const availability = getNotificationProviderAvailability()[channel];
      if (!availability.enabled || !availability.configured) return NextResponse.json({ error: "Ative e configure o canal na Vercel, envie um teste administrativo e recarregue esta tela antes de habilitá-lo." }, { status: 409 });
      const test = await supabaseAdminRequest<Array<{ details: { success?: boolean } }>>(`/rest/v1/notification_audit_log?action=eq.notification_test&target_type=eq.channel&target_id=eq.${channel}&select=details&order=created_at.desc&limit=1`, { method: "GET" });
      if (test[0]?.details.success !== true) return NextResponse.json({ error: `Envie um teste de ${channel} bem-sucedido antes de ativar este canal.` }, { status: 409 });
    }
    const rows = await supabaseAdminRequest<Setting[]>(`/rest/v1/notification_settings?event_type=eq.${payload.event_type}&select=*`, {
      method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(update)
    });
    await supabaseAdminRequest("/rest/v1/notification_audit_log", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ actor_id: user.id, action: "notification_settings_updated", target_type: "event", target_id: payload.event_type, details: update })
    });
    return NextResponse.json({ setting: rows[0] ?? null });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível salvar as configurações.") }, { status: errorStatus(error) });
  }
}
