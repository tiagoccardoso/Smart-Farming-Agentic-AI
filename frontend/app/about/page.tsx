import Link from "next/link";

const areas = [
  {
    number: "01",
    title: "Produção orgânica",
    description: "Apoio para conversão de propriedades, diagnóstico técnico e manejo sustentável de hortaliças.",
    href: "/agricultura-organica",
    link: "Conhecer a consultoria",
  },
  {
    number: "02",
    title: "Triagem da saúde vegetal",
    description: "Orientação inicial para sintomas visuais, pragas, doenças e riscos produtivos.",
    href: "/doencas",
    link: "Ver saúde vegetal",
  },
  {
    number: "03",
    title: "Revisão especializada",
    description: "Casos que exigem maior segurança podem receber avaliação humana conduzida por especialista.",
    href: "/especialista",
    link: "Conhecer a especialista",
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
      <header className="max-w-4xl border-b border-paper-300 pb-7">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-moss-700">Sobre o PlantaSa</p>
        <h1 className="mt-3 max-w-[18ch] font-display text-4xl leading-tight text-moss-900 sm:text-5xl">Tecnologia e agronomia a serviço do campo.</h1>
        <p className="mt-4 max-w-[72ch] text-base leading-7 text-slate-700">
          O PlantaSa combina triagem inicial por inteligência artificial, organização de informações da lavoura e possibilidade de revisão técnica humana para apoiar produtores, técnicos e consultores.
        </p>
      </header>

      <section className="mt-8 grid gap-4 md:grid-cols-3" aria-label="Áreas de atuação">
        {areas.map((area) => (
          <article key={area.number} className="flex min-h-60 flex-col rounded-2xl border border-paper-300 bg-paper-50 p-5 sm:p-6">
            <span className="text-sm font-bold text-clay-700">{area.number}</span>
            <h2 className="mt-4 font-display text-2xl text-moss-900">{area.title}</h2>
            <p className="mt-2 flex-1 text-sm leading-6 text-slate-700">{area.description}</p>
            <Link href={area.href} className="mt-4 inline-flex min-h-11 items-center font-bold text-moss-800 underline decoration-paper-400 underline-offset-4 hover:text-clay-800">
              {area.link}<span aria-hidden="true" className="ml-2">→</span>
            </Link>
          </article>
        ))}
      </section>

      <section className="mt-8 grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl bg-moss-900 p-5 text-paper-50 sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-paper-100">Como a plataforma atua</p>
          <h2 className="mt-2 font-display text-2xl">A observação inicia o acompanhamento.</h2>
          <p className="mt-3 text-sm leading-6 text-paper-100/85">
            O produtor envia dados e imagens. A IA organiza uma primeira leitura orientativa, e a especialista pode complementar a avaliação quando o caso exigir revisão técnica.
          </p>
        </article>
        <article className="rounded-2xl border border-clay-300 bg-clay-50 p-5 sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-clay-800">Limites da orientação</p>
          <h2 className="mt-2 font-display text-2xl text-moss-900">A leitura inicial não é um diagnóstico definitivo.</h2>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Antes de decisões de grande impacto produtivo, valide recomendações com dados locais, análise de solo e apoio de um profissional de agronomia.
          </p>
        </article>
      </section>

      <div className="mt-8 flex flex-col gap-4 border-t border-paper-300 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm leading-6 text-slate-700">Comece registrando o que você observou na sua lavoura.</p>
        <Link href="/enviar-caso?destino=consultoria-ia" className="ps-button ps-button-primary w-full sm:w-auto">Começar análise</Link>
      </div>
    </div>
  );
}
