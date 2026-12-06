import assert from "node:assert/strict";
import test from "node:test";
import { PLANTASA_WHATSAPP, PLANTASA_WHATSAPP_URL } from "../lib/site-contact";

test("contato do WhatsApp usa o número internacional e a mensagem inicial codificada", () => {
  assert.equal(PLANTASA_WHATSAPP.number, "5546991025340");
  assert.equal(PLANTASA_WHATSAPP.displayNumber, "(46) 99102-5340");
  assert.equal(
    PLANTASA_WHATSAPP.initialMessage,
    "Olá! Conheci o PlantaSa e gostaria de obter mais informações sobre os serviços da plataforma."
  );
  assert.equal(
    PLANTASA_WHATSAPP_URL,
    `https://wa.me/${PLANTASA_WHATSAPP.number}?text=${encodeURIComponent(PLANTASA_WHATSAPP.initialMessage)}`
  );
  assert.equal(new URL(PLANTASA_WHATSAPP_URL).searchParams.get("text"), PLANTASA_WHATSAPP.initialMessage);
});
