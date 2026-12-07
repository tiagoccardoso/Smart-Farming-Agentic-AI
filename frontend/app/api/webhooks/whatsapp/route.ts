import { NextRequest, NextResponse } from "next/server";
import { constantTimeEqual, verifyMetaSignature } from "../../../../lib/server/notification-webhooks";
import { supabaseAdminRequest } from "../../../../lib/server/supabaseAdmin";

export const dynamic = "force-dynamic";

type Delivery = { id: string; event_id: string; status: string };
type MetaPayload = {
  entry?: Array<{ id?: string; changes?: Array<{ value?: { metadata?: { phone_number_id?: string }; statuses?: Array<{ id?: string; status?: string; errors?: Array<{ code?: number }> }> } }> }>;
};

async function enqueueDeliveryFailure(delivery: Delivery, channel: string) {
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
      p_title: `Falha na entrega por ${channel}`,
      p_summary: "O provedor informou uma falha permanente de entrega. Revise o destinatário e o histórico."
    })
  });
}

async function markDelivery(messageId: string, providerStatus: string) {
  const rows = await supabaseAdminRequest<Delivery[]>(`/rest/v1/notification_deliveries?provider_message_id=eq.${encodeURIComponent(messageId)}&channel=eq.whatsapp&select=id,event_id,status&limit=1`, { method: "GET" });
  const delivery = rows[0];
  if (!delivery) return;
  if (providerStatus === "delivered" || providerStatus === "read") {
    if (delivery.status !== "delivered") {
      await supabaseAdminRequest(`/rest/v1/notification_deliveries?id=eq.${delivery.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "delivered", delivered_at: new Date().toISOString(), last_error: null }) });
    }
  } else if (providerStatus === "failed" && delivery.status !== "delivered") {
    await supabaseAdminRequest(`/rest/v1/notification_deliveries?id=eq.${delivery.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ status: "blocked", last_error: "whatsapp_delivery_failed", locked_until: null }) });
    await enqueueDeliveryFailure(delivery, "WhatsApp");
  }
}

export async function GET(request: NextRequest) {
  const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  if (!verifyToken || mode !== "subscribe" || !token || !constantTimeEqual(token, verifyToken) || !challenge) return new NextResponse("Não autorizado", { status: 403 });
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: NextRequest) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) return NextResponse.json({ error: "Webhook não configurado." }, { status: 503 });
  const rawBody = await request.text();
  if (!verifyMetaSignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
  let payload: MetaPayload;
  try { payload = JSON.parse(rawBody) as MetaPayload; }
  catch { return NextResponse.json({ error: "Evento inválido." }, { status: 400 }); }
  const businessAccountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!businessAccountId || !phoneNumberId) return NextResponse.json({ error: "Conta do webhook não configurada." }, { status: 503 });
  try {
    const statuses = payload.entry?.filter((entry) => entry.id === businessAccountId)
      .flatMap((entry) => entry.changes?.flatMap((change) => change.value?.metadata?.phone_number_id === phoneNumberId ? change.value.statuses ?? [] : []) ?? []) ?? [];
    for (const status of statuses) if (status.id && status.status) await markDelivery(status.id, status.status);
    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: "Não foi possível registrar o status." }, { status: 500 });
  }
}
