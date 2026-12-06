import WhatsAppIcon from "../WhatsAppIcon";
import WhatsAppLink from "../WhatsAppLink";
import { PLANTASA_WHATSAPP } from "../../lib/site-contact";

export default function WhatsAppContactCard() {
  return (
    <section
      aria-labelledby="whatsapp-contact-title"
      className="mt-8 grid gap-5 rounded-2xl border border-moss-200 bg-moss-50 p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-8"
    >
      <div className="flex items-start gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white text-[#25D366]">
          <WhatsAppIcon className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h2 id="whatsapp-contact-title" className="text-base font-bold text-moss-900">
            WhatsApp
          </h2>
          <WhatsAppLink
            aria-label={`WhatsApp PlantaSa: ${PLANTASA_WHATSAPP.displayNumber}`}
            className="inline-flex min-h-11 items-center rounded-lg text-base font-bold text-moss-900 underline decoration-moss-500 underline-offset-4 hover:decoration-2 focus-visible:ring-4 focus-visible:ring-leaf-200"
          >
            {PLANTASA_WHATSAPP.displayNumber}
          </WhatsAppLink>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-moss-900/80">
            Entre em contato com nossa equipe para esclarecer dúvidas e conhecer nossos serviços.
          </p>
        </div>
      </div>

      <WhatsAppLink className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#128C46] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#0F7137] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-leaf-200 focus-visible:ring-offset-2 focus-visible:ring-offset-moss-50 md:whitespace-nowrap">
        <WhatsAppIcon className="h-5 w-5 shrink-0" />
        <span>Fale conosco pelo WhatsApp</span>
      </WhatsAppLink>
    </section>
  );
}
