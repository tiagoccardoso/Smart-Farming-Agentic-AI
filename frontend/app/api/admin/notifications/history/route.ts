import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../../../lib/server/request-auth";
import { isUuid } from "../../../../../lib/server/notifications";
import { getNotificationProviderAvailability } from "../../../../../lib/server/notification-providers";
import { supabaseAdminRequest } from "../../../../../lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

type EventRow = { id: string; event_type: string; title: string; summary: string; status: string; attempts: number; created_at: string; processed_at: string | null; last_error: string | null };
type DeliveryRow = { id: string; event_id: string; recipient_user_id: string; channel: string; status: string; attempts: number; provider_message_id: string | null; last_error: string | null; last_attempt_at: string | null; delivered_at: string | null; created_at: string };
type RetrySetting = { event_type: string; enabled: boolean; email_enabled: boolean; whatsapp_enabled: boolean };
type RetryRecipient = { user_id: string; active: boolean; event_types: string[]; channels: string[]; email: string | null; whatsapp: string | null };

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, ["admin"]);
    const search = request.nextUrl.searchParams;
    const [events, deliveries, recipients] = await Promise.all([
      supabaseAdminRequest<EventRow[]>("/rest/v1/notification_events?select=id,event_type,title,summary,status,attempts,created_at,processed_at,last_error&order=created_at.desc&limit=200", { method: "GET" }),
      supabaseAdminRequest<DeliveryRow[]>("/rest/v1/notification_deliveries?select=id,event_id,recipient_user_id,channel,status,attempts,provider_message_id,last_error,last_attempt_at,delivered_at,created_at&order=created_at.desc&limit=500", { method: "GET" }),
      supabaseAdminRequest<Array<{ user_id: string; display_name: string | null }>>("/rest/v1/notification_recipients?select=user_id,display_name", { method: "GET" })
    ]);
    const eventMap = new Map(events.map((event) => [event.id, event]));
    const recipientMap = new Map(recipients.map((recipient) => [recipient.user_id, recipient.display_name ?? "Equipe"]));
    const status = search.get("status");
    const channel = search.get("channel");
    const filtered = deliveries
      .filter((delivery) => !status || status === "todos" || delivery.status === status)
      .filter((delivery) => !channel || channel === "todos" || delivery.channel === channel)
      .map((delivery) => ({ ...delivery, recipient_name: recipientMap.get(delivery.recipient_user_id) ?? "Equipe", event: eventMap.get(delivery.event_id) ?? null }));
    return NextResponse.json({ events, deliveries: filtered, queued: events.filter((event) => ["pending", "retry", "processing"].includes(event.status)).length });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível carregar o histórico."), status: errorStatus(error) }, { status: errorStatus(error) });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireRole(request, ["admin"]);
    const payload = (await request.json().catch(() => null)) as { deliveryIds?: unknown } | null;
    const ids = Array.isArray(payload?.deliveryIds) ? [...new Set(payload.deliveryIds.filter(isUuid))].slice(0, 50) : [];
    if (!ids.length) return NextResponse.json({ error: "Selecione falhas elegíveis para reprocessar." }, { status: 400 });
    const rows = await supabaseAdminRequest<Array<Pick<DeliveryRow, "id" | "event_id" | "recipient_user_id" | "channel" | "status" | "attempts" | "last_error">>>(`/rest/v1/notification_deliveries?id=in.(${ids.join(",")})&select=id,event_id,recipient_user_id,channel,status,attempts,last_error`, { method: "GET" });
    const eventIds = [...new Set(rows.map((row) => row.event_id))];
    const recipientIds = [...new Set(rows.map((row) => row.recipient_user_id))];
    const [events, settings, recipients] = await Promise.all([
      eventIds.length ? supabaseAdminRequest<Array<{ id: string; event_type: string }>>(`/rest/v1/notification_events?id=in.(${eventIds.join(",")})&select=id,event_type`, { method: "GET" }) : Promise.resolve([]),
      supabaseAdminRequest<RetrySetting[]>("/rest/v1/notification_settings?select=event_type,enabled,email_enabled,whatsapp_enabled", { method: "GET" }),
      recipientIds.length ? supabaseAdminRequest<RetryRecipient[]>(`/rest/v1/notification_recipients?user_id=in.(${recipientIds.join(",")})&select=user_id,active,event_types,channels,email,whatsapp`, { method: "GET" }) : Promise.resolve([])
    ]);
    const repairableConfigurationErrors = new Set([
      "email_provider_disabled_or_unconfigured", "whatsapp_provider_disabled_or_unconfigured",
      "email_recipient_missing", "whatsapp_recipient_missing"
    ]);
    const availability = getNotificationProviderAvailability();
    const eventMap = new Map(events.map((event) => [event.id, event]));
    const settingMap = new Map(settings.map((setting) => [setting.event_type, setting]));
    const recipientMap = new Map(recipients.map((recipient) => [recipient.user_id, recipient]));
    const eligible = rows.filter((row) => {
      const channel = row.channel === "email" || row.channel === "whatsapp" ? row.channel : null;
      if (!channel) return false;
      const event = eventMap.get(row.event_id);
      const setting = event ? settingMap.get(event.event_type) : undefined;
      const recipient = recipientMap.get(row.recipient_user_id);
      const provider = availability[channel];
      if (!event || !setting?.enabled || !setting[`${channel}_enabled`] || !provider.enabled || !provider.configured) return false;
      if (!recipient?.active || !recipient.channels.includes(channel) || !recipient.event_types.includes(event.event_type)) return false;
      if (channel === "email" ? !recipient.email : !recipient.whatsapp) return false;
      const retryableProviderError = row.last_error === "network_or_timeout"
        || row.last_error === "resend_missing_message_id"
        || /^(resend|whatsapp)_http_(429|5\d\d)$/.test(row.last_error ?? "");
      return (row.status === "failed" && row.attempts < 5 && retryableProviderError)
        || (row.status === "blocked" && repairableConfigurationErrors.has(row.last_error ?? ""));
    });
    let reprocessed = 0;
    for (const delivery of eligible) {
      await supabaseAdminRequest(`/rest/v1/notification_deliveries?id=eq.${delivery.id}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "pending", attempts: 0, available_at: new Date().toISOString(), locked_until: null, last_error: null })
      });
      await supabaseAdminRequest(`/rest/v1/notification_events?id=eq.${delivery.event_id}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ status: "retry", attempts: 0, available_at: new Date().toISOString(), locked_until: null, processed_at: null, last_error: null })
      });
      reprocessed += 1;
    }
    await supabaseAdminRequest("/rest/v1/notification_audit_log", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ actor_id: user.id, action: "notification_deliveries_reprocessed", target_type: "delivery", target_id: eligible.map((row) => row.id).join(","), details: { count: reprocessed } })
    });
    return NextResponse.json({ reprocessed });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível reprocessar as falhas.") }, { status: errorStatus(error) });
  }
}
