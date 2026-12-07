import { createHash, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus } from "../../../../lib/server/request-auth";
import { getNotificationProviderAvailability, getQuietHoursDeferral, NotificationProviderError, sendNotificationEmail, sendNotificationWhatsApp } from "../../../../lib/server/notification-providers";
import { supabaseAdminRequest } from "../../../../lib/server/supabaseAdmin";
import type { NotificationEventRow } from "../../../../lib/server/notifications";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type EventRow = NotificationEventRow & {
  event_key: string;
  source_type: string;
  source_id: string;
  attempts: number;
};
type Setting = { event_type: string; enabled: boolean; email_enabled: boolean; whatsapp_enabled: boolean; max_reminders: number };
type Recipient = {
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
type Delivery = {
  id: string;
  channel: string;
  status: string;
  attempts: number;
  available_at: string;
  idempotency_key: string;
  provider_message_id: string | null;
  last_attempt_at: string | null;
};
type SendResult = { sent: boolean; retryAt?: string; error?: string; permanent?: boolean };

function hasValidSecret(request: NextRequest, secret: string) {
  const supplied = request.headers.get("x-cron-secret") ?? request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const expectedHash = createHash("sha256").update(secret).digest();
  const suppliedHash = createHash("sha256").update(supplied).digest();
  return timingSafeEqual(expectedHash, suppliedHash) && supplied.length > 0;
}

async function updateEvent(eventId: string, status: "processed" | "retry" | "failed", values: { available_at?: string; last_error?: string | null }) {
  await supabaseAdminRequest(`/rest/v1/notification_events?id=eq.${eventId}`, {
    method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ status, locked_until: null, processed_at: status === "processed" ? new Date().toISOString() : null, ...values })
  });
}

async function updateDelivery(deliveryId: string, values: Record<string, unknown>) {
  await supabaseAdminRequest(`/rest/v1/notification_deliveries?id=eq.${deliveryId}`, {
    method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(values)
  });
}

async function blockDelivery(event: EventRow, recipient: Recipient, channel: "email" | "whatsapp", code: string, idempotencyKey: string, previous?: Delivery) {
  const values = { status: "blocked", available_at: new Date().toISOString(), last_error: code, locked_until: null };
  let deliveryId = previous?.id;
  if (deliveryId) {
    await updateDelivery(deliveryId, values);
  } else {
    const rows = await supabaseAdminRequest<Delivery[]>("/rest/v1/notification_deliveries?select=id,status,attempts,available_at,idempotency_key,provider_message_id,last_attempt_at", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ event_id: event.id, recipient_user_id: recipient.user_id, channel, attempts: 0, idempotency_key: idempotencyKey, ...values })
    });
    deliveryId = rows[0]?.id;
  }
  if (deliveryId) await createFailureEvent(event, deliveryId, channel, code);
  return { sent: false, permanent: true, error: code } satisfies SendResult;
}

async function createFailureEvent(event: EventRow, deliveryId: string, channel: string, errorCode: string) {
  if (event.event_type === "delivery_failed") return;
  await supabaseAdminRequest("/rest/v1/rpc/enqueue_notification_event", {
    method: "POST",
    body: JSON.stringify({
      p_event_key: `delivery-failed:${deliveryId}`,
      p_event_type: "delivery_failed",
      p_source_type: "delivery",
      p_source_id: deliveryId,
      p_priority: "administrative",
      p_title: `Falha no envio por ${channel === "email" ? "e-mail" : "WhatsApp"}`,
      p_summary: `O envio relacionado a “${event.title.slice(0, 80)}” precisa de revisão administrativa (${errorCode}).`
    })
  });
}

async function sendToRecipient(event: EventRow, recipient: Recipient, channel: "email" | "whatsapp", availability: ReturnType<typeof getNotificationProviderAvailability>): Promise<SendResult> {
  const channelEnabled = channel === "email" ? availability.email.enabled : availability.whatsapp.enabled;
  const providerConfigured = channel === "email" ? availability.email.configured : availability.whatsapp.configured;
  const contact = channel === "email" ? recipient.email : recipient.whatsapp;
  const idempotencyKey = `notification:${event.id}:${recipient.user_id}:${channel}`;
  const existingRows = await supabaseAdminRequest<Delivery[]>(
    `/rest/v1/notification_deliveries?event_id=eq.${event.id}&recipient_user_id=eq.${recipient.user_id}&channel=eq.${channel}&select=id,status,attempts,available_at,idempotency_key,provider_message_id,last_attempt_at&limit=1`,
    { method: "GET" }
  );
  const previous = existingRows[0];
  if (previous && ["sent", "delivered", "unknown", "blocked"].includes(previous.status)) return { sent: previous.status === "sent" || previous.status === "delivered" };
  const now = Date.now();
  if (previous && previous.status === "failed" && new Date(previous.available_at).getTime() > now) return { sent: false, retryAt: previous.available_at, error: "retry_backoff" };

  if (!channelEnabled || !providerConfigured) return blockDelivery(event, recipient, channel, `${channel}_provider_disabled_or_unconfigured`, idempotencyKey, previous);
  if (!contact) return blockDelivery(event, recipient, channel, `${channel}_recipient_missing`, idempotencyKey, previous);

  const deferral = getQuietHoursDeferral(recipient.quiet_start, recipient.quiet_end);
  if (deferral) return { sent: false, retryAt: deferral, error: "quiet_hours" };

  const ambiguousWhatsApp = channel === "whatsapp" && previous?.status === "processing";
  if (ambiguousWhatsApp) {
    await updateDelivery(previous.id, { status: "unknown", last_error: "whatsapp_outcome_unknown", locked_until: null });
    await createFailureEvent(event, previous.id, channel, "whatsapp_outcome_unknown");
    return { sent: false, permanent: true, error: "whatsapp_outcome_unknown" };
  }

  const attempt = (previous?.attempts ?? 0) + 1;
  const lockedUntil = new Date(now + 60_000).toISOString();
  let deliveryId = previous?.id;
  if (previous) {
    await updateDelivery(previous.id, { status: "processing", attempts: attempt, last_attempt_at: new Date(now).toISOString(), locked_until: lockedUntil, last_error: null });
  } else {
    const created = await supabaseAdminRequest<Delivery[]>("/rest/v1/notification_deliveries?select=id,status,attempts,available_at,idempotency_key,provider_message_id,last_attempt_at", {
      method: "POST", headers: { Prefer: "return=representation" },
      body: JSON.stringify({ event_id: event.id, recipient_user_id: recipient.user_id, channel, status: "processing", attempts: attempt, locked_until: lockedUntil, last_attempt_at: new Date(now).toISOString(), idempotency_key: idempotencyKey })
    });
    deliveryId = created[0]?.id;
  }
  if (!deliveryId) return { sent: false, permanent: true, error: "delivery_row_missing" };

  try {
    const providerId = channel === "email"
      ? await sendNotificationEmail({ event, recipientName: recipient.display_name ?? "equipe PlantaSa", to: contact, idempotencyKey })
      : await sendNotificationWhatsApp({ event, to: contact });
    await updateDelivery(deliveryId, { status: "sent", provider_message_id: providerId, delivered_at: null, last_error: null, locked_until: null });
    return { sent: true };
  } catch (error) {
    const providerError = error instanceof NotificationProviderError ? error : new NotificationProviderError("provider_request_failed", false);
    const ambiguous = channel === "whatsapp" && providerError.code === "network_or_timeout";
    const retryable = providerError.retryable && !ambiguous && attempt < 5;
    const backoffMinutes = [1, 5, 15, 60, 240][Math.min(attempt - 1, 4)];
    const retryAt = retryable ? new Date(Date.now() + backoffMinutes * 60_000).toISOString() : undefined;
    const status = ambiguous ? "unknown" : "failed";
    await updateDelivery(deliveryId, { status, available_at: retryAt ?? new Date().toISOString(), last_error: providerError.code, locked_until: null });
    if (!retryable) await createFailureEvent(event, deliveryId, channel, providerError.code);
    return { sent: false, retryAt, error: providerError.code, permanent: !retryable };
  }
}

async function runWorker(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "Worker não configurado." }, { status: 503 });
  if (!hasValidSecret(request, secret)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  try {
    await supabaseAdminRequest<number>("/rest/v1/rpc/enqueue_notification_reminders", { method: "POST", body: "{}" });
    const events = await supabaseAdminRequest<EventRow[]>("/rest/v1/rpc/claim_notification_events", {
      method: "POST", body: JSON.stringify({ p_limit: 5, p_lease_seconds: 90 })
    });
    if (!events.length) return NextResponse.json({ processed: 0, remaining: false });

    const [settings, recipients] = await Promise.all([
      supabaseAdminRequest<Setting[]>("/rest/v1/notification_settings?select=*&limit=100", { method: "GET" }),
      supabaseAdminRequest<Recipient[]>("/rest/v1/notification_recipients?active=eq.true&select=*&limit=1000", { method: "GET" })
    ]);
    const settingByType = new Map(settings.map((setting) => [setting.event_type, setting]));
    const availability = getNotificationProviderAvailability();
    let processed = 0;

    for (const event of events) {
      const setting = settingByType.get(event.event_type);
      if (!setting?.enabled) {
        await updateEvent(event.id, "processed", { last_error: null });
        processed += 1;
        continue;
      }
      const relevant = recipients.filter((recipient) => recipient.event_types.includes(event.event_type));
      let retryAt: string | undefined;
      const errors: string[] = [];

      for (const recipient of relevant) {
        const channels: Array<"email" | "whatsapp"> = [];
        if (setting.email_enabled && recipient.channels.includes("email")) channels.push("email");
        if (setting.whatsapp_enabled && recipient.channels.includes("whatsapp")) channels.push("whatsapp");
        for (const channel of channels) {
          const result = await sendToRecipient(event, recipient, channel, availability);
          if (result.retryAt && (!retryAt || result.retryAt < retryAt)) retryAt = result.retryAt;
          if (result.error && result.error !== "retry_backoff" && result.error !== "quiet_hours") errors.push(result.error);
        }
      }

      if (retryAt) {
        const hasDeliveryErrors = errors.some((value) => value !== "quiet_hours" && value !== "retry_backoff");
        const exhausted = event.attempts >= 5 && hasDeliveryErrors;
        await updateEvent(event.id, exhausted ? "failed" : "retry", { available_at: retryAt, last_error: errors.slice(0, 4).join(", ") || null });
        if (exhausted) {
          for (const recipient of relevant) {
            const recent = await supabaseAdminRequest<Delivery[]>(`/rest/v1/notification_deliveries?event_id=eq.${event.id}&recipient_user_id=eq.${recipient.user_id}&status=eq.failed&select=id,channel&limit=10`, { method: "GET" });
            for (const delivery of recent) await createFailureEvent(event, delivery.id, delivery.channel, "retry_limit_reached");
          }
        }
      } else {
        await updateEvent(event.id, errors.length ? "failed" : "processed", { last_error: errors.slice(0, 4).join(", ") || null });
      }
      processed += 1;
    }

    return NextResponse.json({ processed, remaining: events.length === 5 });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível processar a fila.") }, { status: errorStatus(error) });
  }
}

// Vercel Cron invokes routes with GET; the shared secret keeps this endpoint private.
export async function GET(request: NextRequest) {
  return runWorker(request);
}

export async function POST(request: NextRequest) {
  return runWorker(request);
}
