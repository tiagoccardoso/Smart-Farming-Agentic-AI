export const PLANTASA_WHATSAPP = {
  number: "5546991025340",
  displayNumber: "(46) 99102-5340",
  initialMessage:
    "Olá! Conheci o PlantaSa e gostaria de obter mais informações sobre os serviços da plataforma."
} as const;

export const PLANTASA_WHATSAPP_URL = `https://wa.me/${PLANTASA_WHATSAPP.number}?text=${encodeURIComponent(PLANTASA_WHATSAPP.initialMessage)}`;
