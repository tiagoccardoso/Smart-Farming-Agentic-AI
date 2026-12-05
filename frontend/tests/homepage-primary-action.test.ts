import assert from "node:assert/strict";
import test from "node:test";
import { AI_NEW_CASE_HREF, resolveHomepagePrimaryActionUrl } from "../lib/homepage-primary-action";

test("defaults the homepage action to the AI case intake", () => {
  assert.equal(resolveHomepagePrimaryActionUrl(undefined), AI_NEW_CASE_HREF);
  assert.equal(resolveHomepagePrimaryActionUrl("  "), AI_NEW_CASE_HREF);
});

test("upgrades legacy case intake links to the AI flow and preserves tracking", () => {
  assert.equal(
    resolveHomepagePrimaryActionUrl("/enviar-caso?utm_source=home&caseId=old-case#form"),
    "/enviar-caso?utm_source=home&destino=consultoria-ia#form",
  );
  assert.equal(
    resolveHomepagePrimaryActionUrl("https://plantasa.com.br/enviar-caso"),
    "/enviar-caso?destino=consultoria-ia",
  );
});

test("keeps non-case homepage destinations and safe external links", () => {
  assert.equal(resolveHomepagePrimaryActionUrl("/consultoria-ia"), "/consultoria-ia");
  assert.equal(resolveHomepagePrimaryActionUrl("https://example.com/consultoria"), "https://example.com/consultoria");
  assert.equal(resolveHomepagePrimaryActionUrl("javascript:alert(1)"), AI_NEW_CASE_HREF);
});
