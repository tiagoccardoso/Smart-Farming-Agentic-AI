export const AI_NEW_CASE_HREF = "/enviar-caso?destino=consultoria-ia";

const INTERNAL_BASE_URL = "https://plantasa.invalid";

/** Keep the homepage action on the AI intake flow, including legacy CMS links. */
export function resolveHomepagePrimaryActionUrl(rawUrl: unknown): string {
  const value = typeof rawUrl === "string" ? rawUrl.trim() : "";
  if (!value) return AI_NEW_CASE_HREF;

  try {
    const parsed = new URL(value, INTERNAL_BASE_URL);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return AI_NEW_CASE_HREF;

    const isPlantaSaHost = parsed.hostname === "plantasa.com.br" || parsed.hostname.endsWith(".plantasa.com.br");
    if ((parsed.origin === INTERNAL_BASE_URL || isPlantaSaHost) && parsed.pathname.replace(/\/+$/, "") === "/enviar-caso") {
      parsed.searchParams.delete("caseId");
      parsed.searchParams.set("destino", "consultoria-ia");
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    return AI_NEW_CASE_HREF;
  }

  return value;
}
