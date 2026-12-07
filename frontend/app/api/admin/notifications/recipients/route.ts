import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../../../lib/server/request-auth";
import { isUuid } from "../../../../../lib/server/notifications";
import { supabaseAdminRequest } from "../../../../../lib/server/supabaseAdmin";
import { getNotificationProviderAvailability } from "../../../../../lib/server/notification-providers";

type Recipient = {
  id: string;
  user_id: string;
  display_name: string | null;
  email: string | null;
  whatsapp: string | null;
  active: boolean;
  event_types: string[];
  channels: string[];
  quiet_start: string | null;
  quiet_end: string | null;
};
type ProfileRow = { id: string; full_name: string | null; role: "admin" | "specialist"; status: string | null };

const EVENTS = [
  "new_quote", "new_appointment", "new_technical_opinion", "human_review_requested", "client_message",
  "appointment_confirmed", "appointment_cancelled", "appointment_upcoming", "request_unattended", "request_overdue", "delivery_failed"
];

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, ["admin"]);
    const [recipients, profiles] = await Promise.all([
      supabaseAdminRequest<Recipient[]>("/rest/v1/notification_recipients?select=*&order=display_name.asc", { method: "GET" }),
      supabaseAdminRequest<ProfileRow[]>("/rest/v1/profiles?role=in.(admin,specialist)&select=id,full_name,role,status&order=full_name.asc", { method: "GET" })
    ]);
    const configured = new Map(recipients.map((recipient) => [recipient.user_id, recipient]));
    return NextResponse.json({ recipients: profiles.map((profile) => {
      const recipient = configured.get(profile.id);
      return recipient
        ? { ...recipient, role: profile.role, configured: true }
        : {
            id: null, user_id: profile.id, display_name: profile.full_name, email: null, whatsapp: null,
            active: profile.status !== "inactive", event_types: EVENTS.filter((event) => event !== "delivery_failed"), channels: [], quiet_start: null, quiet_end: null,
            role: profile.role, configured: false
          };
    }) });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível carregar os destinatários.") }, { status: errorStatus(error) });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { user } = await requireRole(request, ["admin"]);
    const payload = (await request.json().catch(() => null)) as Partial<Recipient> | null;
    if (!payload || !isUuid(payload.user_id)) return NextResponse.json({ error: "Destinatário inválido." }, { status: 400 });
    const profile = await supabaseAdminRequest<ProfileRow[]>(`/rest/v1/profiles?id=eq.${payload.user_id}&select=id,full_name,role,status&limit=1`, { method: "GET" });
    if (!profile[0] || !["admin", "specialist"].includes(profile[0].role) || profile[0].status === "inactive") {
      return NextResponse.json({ error: "Selecione um membro ativo da equipe." }, { status: 400 });
    }
    const currentRecipient = await supabaseAdminRequest<Array<{ id: string; quiet_start: string | null; quiet_end: string | null }>>(`/rest/v1/notification_recipients?user_id=eq.${payload.user_id}&select=id,quiet_start,quiet_end&limit=1`, { method: "GET" });
    const nextQuietStart = payload.quiet_start !== undefined ? payload.quiet_start : currentRecipient[0]?.quiet_start ?? null;
    const nextQuietEnd = payload.quiet_end !== undefined ? payload.quiet_end : currentRecipient[0]?.quiet_end ?? null;
    if (Boolean(nextQuietStart) !== Boolean(nextQuietEnd)) return NextResponse.json({ error: "Informe os dois limites do horário de silêncio ou deixe ambos vazios." }, { status: 400 });
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.display_name !== undefined) update.display_name = typeof payload.display_name === "string" ? payload.display_name.trim().slice(0, 120) : null;
    if (payload.email !== undefined) {
      const email = typeof payload.email === "string" ? payload.email.trim() : "";
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
      update.email = email || null;
    }
    if (payload.whatsapp !== undefined) {
      const whatsapp = typeof payload.whatsapp === "string" ? payload.whatsapp.trim() : "";
      if (whatsapp && !/^\+?[1-9]\d{7,14}$/.test(whatsapp.replace(/[\s()-]/g, ""))) return NextResponse.json({ error: "Informe um número internacional, com DDI." }, { status: 400 });
      update.whatsapp = whatsapp.replace(/[\s()-]/g, "") || null;
    }
    if (payload.active !== undefined) {
      if (typeof payload.active !== "boolean") return NextResponse.json({ error: "Estado do destinatário inválido." }, { status: 400 });
      update.active = payload.active;
    }
    if (payload.event_types !== undefined) {
      if (!Array.isArray(payload.event_types) || payload.event_types.some((event) => !EVENTS.includes(event))) return NextResponse.json({ error: "Lista de eventos inválida." }, { status: 400 });
      update.event_types = [...new Set(payload.event_types)];
    }
    if (payload.channels !== undefined) {
      if (!Array.isArray(payload.channels) || payload.channels.some((channel) => !["email", "whatsapp"].includes(channel))) return NextResponse.json({ error: "Canais inválidos." }, { status: 400 });
      update.channels = [...new Set(payload.channels)];
      const availability = getNotificationProviderAvailability();
      for (const channel of payload.channels) {
        const provider = availability[channel as "email" | "whatsapp"];
        if (!provider.configured || !provider.enabled) return NextResponse.json({ error: `Configure e habilite ${channel} na Vercel antes de selecionar este destinatário.` }, { status: 409 });
        const test = await supabaseAdminRequest<Array<{ details: { success?: boolean } }>>(`/rest/v1/notification_audit_log?action=eq.notification_test&target_type=eq.channel&target_id=eq.${channel}&select=details&order=created_at.desc&limit=1`, { method: "GET" });
        if (test[0]?.details.success !== true) return NextResponse.json({ error: `Envie um teste de ${channel} bem-sucedido antes de habilitar o destinatário.` }, { status: 409 });
      }
    }
    for (const key of ["quiet_start", "quiet_end"] as const) {
      const value = payload[key];
      if (value !== undefined) {
        if (value !== null && (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))) return NextResponse.json({ error: "Horário de silêncio inválido." }, { status: 400 });
        update[key] = value;
      }
    }
    const rows = currentRecipient.length
      ? await supabaseAdminRequest<Recipient[]>(`/rest/v1/notification_recipients?user_id=eq.${payload.user_id}&select=*`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(update) })
      : await supabaseAdminRequest<Recipient[]>("/rest/v1/notification_recipients?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ user_id: payload.user_id, display_name: profile[0].full_name, ...update }) });
    await supabaseAdminRequest("/rest/v1/notification_audit_log", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ actor_id: user.id, action: "notification_recipient_updated", target_type: "recipient", target_id: payload.user_id, details: { fields: Object.keys(update) } })
    });
    return NextResponse.json({ recipient: rows[0] ?? null });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível salvar o destinatário.") }, { status: errorStatus(error) });
  }
}
