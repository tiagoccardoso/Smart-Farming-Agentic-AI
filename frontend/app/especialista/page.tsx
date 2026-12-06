import Link from "next/link";
import { getSitePage } from "../../lib/site-pages";

export const dynamic = "force-dynamic";

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
}

export default async function EspecialistaPage() {
  const page = await getSitePage("especialista");
  const content = page.content ?? {};
  const education = asList(content.education);
  const experiences = asList(content.experiences);
  const competencies = asList(content.competencies);

  return (
    <div className="bg-paper-100 px-4 py-8 sm:px-6 sm:py-12 lg:py-16">
      <div className="mx-auto max-w-7xl space-y-8">
        <section className="grid gap-7 rounded-2xl border border-paper-300 bg-paper-50 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.62fr)] lg:items-center lg:gap-12 lg:p-12">
          <div className="min-w-0">
            <p className="inline-flex min-h-9 items-center rounded-full border border-moss-500 px-3 text-xs font-bold uppercase tracking-[0.1em] text-moss-900">
              Revisão profissional especializada
            </p>
            <h1 className="mt-5 font-display text-4xl leading-[1.05] text-moss-900 sm:text-5xl">{page.title || "Consultoria agronômica especializada"}</h1>
            <p className="mt-4 text-xl leading-7 text-clay-800">{page.subtitle}</p>
            {content.professionalTitle ? <p className="mt-4 text-base font-semibold leading-7 text-moss-900">{content.professionalTitle}</p> : null}
            {content.summary ? <p className="mt-4 max-w-[68ch] text-base leading-7 text-slate-700">{content.summary}</p> : null}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link href="/enviar-caso" className="ps-button ps-button-primary">Enviar um caso para revisão</Link>
              <Link href="/contact" className="ps-button ps-button-secondary">Falar pelo formulário</Link>
            </div>
            <p className="mt-5 max-w-[68ch] border-t border-paper-300 pt-4 text-sm leading-6 text-slate-700">
              A revisão humana é uma etapa profissional própria. Ela não se confunde com a leitura preliminar gerada por IA.
            </p>
          </div>

          <div className="mx-auto w-full max-w-sm lg:mx-0 lg:justify-self-end">
            {page.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element -- imagem profissional é administrada pelo painel.
              <img src={page.image_url} alt={`Foto profissional de ${page.title ?? "especialista agronômica"}`} className="block h-auto w-full rounded-xl border border-paper-300 bg-paper-100 object-contain" />
            ) : (
              <div className="flex aspect-[4/5] w-full flex-col justify-end rounded-xl border border-paper-300 bg-paper-100 p-5 sm:p-6">
                <span className="font-display text-7xl text-moss-500" aria-hidden="true">Pl.</span>
                <p className="mt-3 border-t border-paper-300 pt-3 text-sm font-semibold text-moss-900">Foto profissional não cadastrada</p>
                <p className="mt-1 text-xs leading-5 text-slate-600">As informações de formação e experiência estão disponíveis ao lado.</p>
              </div>
            )}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2" aria-label="Formação e competências">
          <article className="rounded-2xl border border-paper-300 bg-white p-5 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-clay-700">Trajetória</p>
            <h2 className="mt-2 font-display text-2xl text-moss-900">Formação acadêmica</h2>
            <ul className="mt-4 divide-y divide-paper-200 text-sm leading-6 text-slate-700">
              {education.map((item) => <li key={item} className="py-3 first:pt-0 last:pb-0">{item}</li>)}
            </ul>
          </article>
          <article className="rounded-2xl border border-paper-300 bg-white p-5 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-clay-700">Áreas de atuação</p>
            <h2 className="mt-2 font-display text-2xl text-moss-900">Competências</h2>
            <ul className="mt-4 grid gap-x-5 gap-y-2 text-sm leading-6 text-slate-700 sm:grid-cols-2">
              {competencies.map((item) => <li key={item} className="border-t border-paper-200 pt-2">{item}</li>)}
            </ul>
          </article>
        </section>

        <section className="rounded-2xl border border-paper-300 bg-paper-50 p-5 sm:p-7" aria-labelledby="experience-title">
          <p className="text-xs font-bold uppercase tracking-[0.1em] text-clay-700">Experiência aplicada</p>
          <h2 id="experience-title" className="mt-2 font-display text-2xl text-moss-900">Atuação no campo e na pesquisa</h2>
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {experiences.map((item, index) => (
              <li key={item} className="flex gap-3 border-t border-paper-300 pt-3 text-sm leading-6 text-slate-700">
                <span aria-hidden="true" className="font-bold text-clay-700">{String(index + 1).padStart(2, "0")}</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="grid gap-4 rounded-2xl bg-moss-900 p-5 text-paper-50 sm:p-8 md:grid-cols-[1fr_auto] md:items-center" aria-labelledby="specialist-next-step">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-paper-100">Próximo passo</p>
            <h2 id="specialist-next-step" className="mt-2 font-display text-3xl leading-tight">Conte o que está acontecendo na sua lavoura.</h2>
            {content.ctaFinal ? <p className="mt-2 max-w-[70ch] text-sm leading-6 text-paper-100">{content.ctaFinal}</p> : null}
          </div>
          <Link href="/enviar-caso" className="ps-button w-full border border-paper-100 bg-paper-100 text-moss-900 hover:bg-white md:w-auto">Enviar meu caso</Link>
        </section>
      </div>
    </div>
  );
}
