import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { errorMessage, errorStatus, requireRole } from "../../../../../lib/server/request-auth";
import { getNotificationProviderAvailability, NotificationProviderError, sendNotificationEmail, sendNotificationWhatsApp } from "../../../../../lib/server/notification-providers";
import { supabaseAdminRequest } from "../../../../../lib/server/supabaseAdmin";

type Recipient = { user_id: string; display_name: string | null; email: string | null; whatsapp: string | null; active: boolean };

export async function POST(request: NextRequest) {
  try {
    const { user } = await requireRole(request, ["admin"]);
    const payload = (await request.json().catch(() => null)) as { recipientId?: string; channel?: string } | null;
    if (!payload?.recipientId || !["email", "whatsapp"].includes(payload.channel ?? "")) return NextResponse.json({ error: "Selecione um destinatário e canal válidos." }, { status: 400 });
    const recipient = await supabaseAdminRequest<Recipient[]>(`/rest/v1/notification_recipients?user_id=eq.${encodeURIComponent(payload.recipientId)}&active=eq.true&select=user_id,display_name,email,whatsapp,active&limit=1`, { method: "GET" });
    if (!recipient[0]) return NextResponse.json({ error: "Destinatário ativo não encontrado." }, { status: 404 });
    const channel = payload.channel as "email" | "whatsapp";
    const availability = getNotificationProviderAvailability();
    const provider = availability[channel];
    if (!provider.enabled || !provider.configured) return NextResponse.json({ error: `Habilite o canal e configure as credenciais de ${channel === "email" ? "e-mail" : "WhatsApp"} na Vercel antes do teste.` }, { status: 409 });
    const to = channel === "email" ? recipient[0].email : recipient[0].whatsapp;
    if (!to) return NextResponse.json({ error: `Cadastre o ${channel === "email" ? "e-mail" : "WhatsApp"} desse destinatário.` }, { status: 409 });

    const id = randomUUID();
    const event = {
      id,
      event_type: "notification_test",
      source_type: "delivery",
      source_id: id,
      priority: "normal" as const,
      title: "Teste da Central de Notificações",
      summary: "Este é um teste solicitado por um administrador. As notificações reais continuam sob controle das configurações de evento.",
      status: "pending",
      created_at: new Date().toISOString()
    };
    try {
      const providerMessageId = channel === "email"
        ? await sendNotificationEmail({ event, recipientName: recipient[0].display_name ?? "equipe PlantaSa", to, idempotencyKey: `notification-test:${id}` })
        : await sendNotificationWhatsApp({ event, to });
      await supabaseAdminRequest("/rest/v1/notification_audit_log", {
        method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ actor_id: user.id, action: "notification_test", target_type: "channel", target_id: channel, details: { success: true, recipient_id: recipient[0].user_id, provider_message_id: providerMessageId } })
      });
      return NextResponse.json({ sent: true });
    } catch (cause) {
      const providerError = cause instanceof NotificationProviderError ? cause.code : "provider_request_failed";
      await supabaseAdminRequest("/rest/v1/notification_audit_log", {
        method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ actor_id: user.id, action: "notification_test", target_type: "channel", target_id: channel, details: { success: false, recipient_id: recipient[0].user_id, error_code: providerError } })
      });
      return NextResponse.json({ error: `O teste falhou (${providerError}). Verifique a configuração do provedor e tente novamente.` }, { status: 502 });
    }
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error, "Não foi possível enviar o teste."), status: errorStatus(error) }, { status: errorStatus(error) });
  }
}
