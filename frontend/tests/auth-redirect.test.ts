import assert from "node:assert/strict";
import test from "node:test";
import { resolvePostAuthRedirect } from "../lib/auth-redirect";

test("uses the configured safe destination for known internal routes", () => {
  assert.equal(resolvePostAuthRedirect("/enviar-caso"), "/enviar-caso");
  assert.equal(resolvePostAuthRedirect("/enviar-caso?destino=consultoria-ia"), "/enviar-caso?destino=consultoria-ia");
  assert.equal(resolvePostAuthRedirect("/consultoria-ia?caseId=case-123"), "/consultoria-ia?caseId=case-123");
});

test("rejects external and unknown destinations", () => {
  assert.equal(resolvePostAuthRedirect("https://example.com/enviar-caso"), "/consultoria-ia");
  assert.equal(resolvePostAuthRedirect("/admin"), "/consultoria-ia");
  assert.equal(resolvePostAuthRedirect("//example.com"), "/consultoria-ia");
});

test("volta aos casos de sucesso depois do login", () => {
  assert.equal(resolvePostAuthRedirect("/casos-de-sucesso"), "/casos-de-sucesso");
});
