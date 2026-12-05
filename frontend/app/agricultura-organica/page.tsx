import Image from "next/image";
import Link from "next/link";
import { getSitePage } from "../../lib/site-pages";

export const dynamic = "force-dynamic";

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
}

const supportImageAlt = "Ilustração de uma propriedade agrícola e cultivo de hortaliças.";

export default async function Page() {
  const page = await getSitePage("agricultura-organica");
  const content = page.content ?? {};
  const benefits = asList(content.benefits);
  const challenges = asList(content.challenges);
  const steps = asList(content.steps);
  const services = asList(content.services);
  const image = page.image_url || "/images/organic-consulting-premium.svg";
  const contactHref = "/contact?requestType=transicao_organica";

  return (
    <div className="bg-paper-100 px-4 py-8 sm:px-6 sm:py-12 lg:py-16">
      <div className="mx-auto max-w-7xl space-y-5 sm:space-y-7">
        <section className="grid gap-7 rounded-2xl border border-paper-300 bg-paper-50 p-5 sm:p-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center lg:gap-12 lg:p-12">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-moss-700 sm:text-sm">Agricultura orgânica</p>
            <h1 className="mt-3 max-w-[18ch] font-display text-4xl leading-[1.05] text-moss-900 sm:text-5xl">{page.title || "Planejamento para a produção orgânica"}</h1>
            <p className="mt-4 text-lg leading-7 text-slate-700">{page.subtitle}</p>
            {content.intro ? <p className="mt-4 max-w-[68ch] text-base leading-7 text-slate-700">{content.intro}</p> : null}
            <Link href={contactHref} className="ps-button ps-button-primary mt-6 w-full sm:w-auto">{content.ctaText || "Conversar sobre a transição"}</Link>
            <p className="mt-4 max-w-[68ch] text-xs leading-5 text-slate-600">A orientação considera as condições e os objetivos de cada propriedade.</p>
          </div>
          <figure className="m-0 min-w-0">
            <div className="overflow-hidden rounded-xl border border-paper-300 bg-paper-100 p-2 sm:p-3">
              {image.startsWith("/") ? (
                <Image src={image} alt={supportImageAlt} width={900} height={620} className="aspect-[4/3] w-full rounded-lg object-cover" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- imagem de apoio pode ser definida no painel.
                <img src={image} alt={supportImageAlt} width={900} height={620} className="aspect-[4/3] w-full rounded-lg object-cover" />
              )}
            </div>
            <figcaption className="mt-2 text-xs leading-5 text-slate-600">Imagem de apoio; não representa uma propriedade ou resultado específico.</figcaption>
          </figure>
        </section>

        <section className="rounded-2xl border border-paper-300 bg-white p-5 sm:p-7" aria-labelledby="organic-intro-title">
          <p className="text-xs font-bold uppercase tracking-[0.1em] text-clay-700">Princípios</p>
          <h2 id="organic-intro-title" className="mt-2 font-display text-2xl text-moss-900">O que é agricultura orgânica</h2>
          <p className="mt-3 max-w-[78ch] text-sm leading-7 text-slate-700">É um sistema de produção baseado no equilíbrio do solo, biodiversidade e manejo sustentável, com menor dependência de insumos químicos sintéticos. Valoriza a saúde do solo, da água, das plantas e do consumidor, com planejamento e rastreabilidade.</p>
        </section>

        <section className="grid gap-4 md:grid-cols-2" aria-label="Benefícios e desafios da conversão">
          <article className="rounded-2xl border border-paper-300 bg-white p-5 sm:p-7">
            <h2 className="font-display text-2xl text-moss-900">Benefícios para o produtor, solo e ambiente</h2>
            <ul className="mt-4 divide-y divide-paper-200 text-sm leading-6 text-slate-700">
              {benefits.map((item) => <li key={item} className="py-2.5 first:pt-0 last:pb-0">{item}</li>)}
            </ul>
          </article>
          <article className="rounded-2xl border border-paper-300 bg-white p-5 sm:p-7">
            <h2 className="font-display text-2xl text-moss-900">Desafios da conversão</h2>
            <ul className="mt-4 divide-y divide-paper-200 text-sm leading-6 text-slate-700">
              {challenges.map((item) => <li key={item} className="py-2.5 first:pt-0 last:pb-0">{item}</li>)}
            </ul>
          </article>
        </section>

        <section className="rounded-2xl border border-paper-300 bg-paper-50 p-5 sm:p-7" aria-labelledby="organic-services-title">
          <p className="text-xs font-bold uppercase tracking-[0.1em] text-clay-700">Apoio especializado</p>
          <h2 id="organic-services-title" className="mt-2 font-display text-2xl text-moss-900">Serviços oferecidos</h2>
          <ul className="mt-4 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((item) => <li key={item} className="border-t border-paper-300 py-3 text-sm leading-6 text-slate-700">{item}</li>)}
          </ul>
        </section>

        <section className="rounded-2xl border border-paper-300 bg-white p-5 sm:p-7" aria-labelledby="organic-steps-title">
          <p className="text-xs font-bold uppercase tracking-[0.1em] text-clay-700">Etapas</p>
          <h2 id="organic-steps-title" className="mt-2 font-display text-2xl text-moss-900">Planejamento da transição</h2>
          <ol className="mt-4 grid gap-x-7 sm:grid-cols-2">
            {steps.map((step, index) => (
              <li key={`${step}-${index}`} className="flex gap-3 border-t border-paper-200 py-3 text-sm leading-6 text-slate-700">
                <span className="font-bold text-clay-700">{String(index + 1).padStart(2, "0")}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid gap-4 rounded-2xl bg-moss-900 p-5 text-paper-50 sm:p-8 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-paper-100">Consultoria agronômica</p>
            <h2 className="mt-2 font-display text-3xl leading-tight">Avalie as possibilidades para sua propriedade.</h2>
            <p className="mt-2 max-w-[68ch] text-sm leading-6 text-paper-100/85">Converse com a equipe para apresentar seu contexto produtivo e conhecer as opções de orientação.</p>
          </div>
          <Link href={contactHref} className="ps-button w-full border border-paper-100 bg-paper-100 text-moss-900 hover:bg-white md:w-auto">{content.ctaText || "Falar pelo contato"}</Link>
        </section>
      </div>
    </div>
  );
}
