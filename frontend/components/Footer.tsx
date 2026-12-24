import Link from "next/link";
import BrandMark from "./BrandMark";
import WhatsAppIcon from "./WhatsAppIcon";
import WhatsAppLink from "./WhatsAppLink";
import { PLANTASA_WHATSAPP } from "../lib/site-contact";

const footerGroups = [
  {
    title: "Explorar",
    links: [
      { href: "/culturas", label: "Culturas" },
      { href: "/doencas", label: "Saúde vegetal" },
      { href: "/planos", label: "Planos" },
      { href: "/casos-de-sucesso", label: "Casos de sucesso" },
      { href: "/agricultura-organica", label: "Agricultura orgânica" },
    ],
  },
  {
    title: "Atendimento",
    links: [
      { href: "/especialista", label: "Especialista" },
      { href: "/qa", label: "Perguntas frequentes" },
      { href: "/contact", label: "Contato" },
      { href: "/about", label: "Sobre o PlantaSa" },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="border-t border-moss-800 bg-moss-900 text-paper-50">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[1.3fr_1fr_1fr] md:gap-12 md:px-8 md:py-14">
        <div>
          <Link href="/" className="inline-flex items-center gap-3 rounded-lg text-paper-50" aria-label="PlantaSa, página inicial">
            <BrandMark className="bg-white/10 text-paper-50" />
            <span className="text-lg font-bold">PlantaSa</span>
          </Link>
          <p className="mt-4 max-w-sm text-sm leading-6 text-paper-100/80">
            Orientação inicial para a saúde vegetal, acompanhamento de casos e consultoria agronômica.
          </p>
        </div>

        {footerGroups.map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <h2 className="font-sans text-sm font-bold text-paper-50">{group.title}</h2>
            <ul className="mt-3 grid gap-2">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="inline-flex min-h-11 items-center text-sm text-paper-100/80 underline-offset-4 hover:text-white hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
              {group.title === "Atendimento" ? (
                <li>
                  <WhatsAppLink className="inline-flex min-h-11 items-center gap-3 rounded-lg text-sm text-paper-100/80 underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-leaf-300 focus-visible:ring-offset-2 focus-visible:ring-offset-moss-900">
                    <WhatsAppIcon className="h-5 w-5 shrink-0 text-[#25D366]" />
                    <span className="grid gap-0.5">
                      <span className="font-semibold text-paper-50">WhatsApp</span>
                      <span className="text-xs text-paper-100/75">{PLANTASA_WHATSAPP.displayNumber}</span>
                    </span>
                  </WhatsAppLink>
                </li>
              ) : null}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-paper-50/15 px-4 py-5 text-center text-xs leading-5 text-paper-100/70">
        <p>As orientações geradas por IA são preliminares e não substituem a avaliação de um profissional habilitado.</p>
        <p className="mt-1">© PlantaSa</p>
      </div>
    </footer>
  );
}
