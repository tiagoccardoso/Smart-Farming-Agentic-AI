/**
 * Gravação de anexos de casos (Storage, case_images e mensagens com arquivo).
 *
 * A RLS não deixa o usuário gravar anexos direto pela API: só o servidor grava,
 * com a service role, depois de conferir o plano e que o caso é do usuário.
 * Como a service role ignora a RLS, quem chama DEVE ter confirmado a
 * propriedade do caso antes. Sem a chave, falha (não cai no token do usuário).
 */
import { getSupabaseConfig, supabaseRequest } from "./supabase-rest";

export function getAttachmentServiceKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Configure SUPABASE_SERVICE_ROLE_KEY para gravar anexos.");
  return key;
}

/** O caminho precisa ficar dentro de `<usuário>/<caso>/`. */
export function assertOwnedCasePath(path: string, userId: string, caseId: string) {
  const segments = path.split("/");
  const unsafe = segments.some((segment) => !segment || segment === "." || segment === "..") || /[\\%?#]/.test(path);
  if (!userId || !caseId || segments[0] !== userId || segments[1] !== caseId || segments.length < 3 || unsafe) {
    throw new Error("Caminho de anexo inválido.");
  }
}

export async function supabaseAttachmentRequest<T>(path: string, init: RequestInit) {
  const key = getAttachmentServiceKey();
  const config = getSupabaseConfig();
  return supabaseRequest<T>(path, init, key, { supabaseUrl: config.supabaseUrl, anonKey: key });
}
