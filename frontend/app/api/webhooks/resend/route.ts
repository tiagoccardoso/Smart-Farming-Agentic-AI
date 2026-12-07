import { NextRequest, NextResponse } from "next/server";
import { verifyResendSignature } from "../../../../lib/server/notification-webhooks";
import { supabaseAdminRequest } from "../../../../lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

type Delivery = { id: string; event_id: string; status: string };
type ResendEvent = { type?: string; data?: { email_id?: string; id?: string } };

async function updateByProviderId(providerId: string, eventType: string) {
  const rows = await supabaseAdminRequest<Delivery[]>(`/rest/v1/notification_deliveries?provider_message_id=eq.${encodeURIComponent(providerId)}&channel=eq.email&select=id,event_id,status&limit=1`, { method: "GET" });
  const delivery = rows[0];
  if (!delivery || delivery.status === "delivered") return;
  if (eventType === "email.delivered") {
    await supabaseAdminRequest(`/rest/v1/notification_deliveries?id=eq.${delivery.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "delivered", delivered_at: new Date().toISOString(), last_error: null }) });
    return;
  }
  if (["email.bounced", "email.failed", "email.complained"].includes(eventType)) {
    await supabaseAdminRequest(`/rest/v1/notification_deliveries?id=eq.${delivery.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "blocked", last_error: `resend_${eventType.slice("email.".length)}`, locked_until: null }) });
    const sourceEvents = await supabaseAdminRequest<Array<{ event_type: string }>>(`/rest/v1/notification_events?id=eq.${delivery.event_id}&select=event_type&limit=1`, { method: "GET" });
    if (!sourceEvents[0] || sourceEvents[0].event_type === "delivery_failed") return;
    await supabaseAdminRequest("/rest/v1/rpc/enqueue_notification_event", {
      method: "POST",
      body: JSON.stringify({
        p_event_key: `delivery-failed:${delivery.id}`,
        p_event_type: "delivery_failed",
        p_source_type: "delivery",
        p_source_id: delivery.id,
        p_priority: "administrative",
        p_title: "Falha na entrega por e-mail",
        p_summary: "O provedor informou uma falha permanente de entrega. Revise o destinatário e o histórico."
      })
    });
  }
}

export async function POST(request: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook não configurado." }, { status: 503 });
  const rawBody = await request.text();
  const valid = verifyResendSignature({
    rawBody,
    secret,
    id: request.headers.get("svix-id"),
    timestamp: request.headers.get("svix-timestamp"),
    signature: request.headers.get("svix-signature")
  });
  if (!valid) return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
  let event: ResendEvent;
  try { event = JSON.parse(rawBody) as ResendEvent; }
  catch { return NextResponse.json({ error: "Evento inválido." }, { status: 400 }); }
  try {
    const providerId = event.data?.email_id ?? event.data?.id;
    if (providerId && event.type) await updateByProviderId(providerId, event.type);
    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: "Não foi possível registrar o status." }, { status: 500 });
  }
}
