import Link from "next/link";

const actions = [
  {
    number: "01",
    title: "Abrir um novo caso",
    description: "Registre a cultura, as condições observadas e envie fotos para iniciar o acompanhamento.",
    href: "/enviar-caso?destino=consultoria-ia",
    linkText: "Começar análise",
  },
  {
    number: "02",
    title: "Acompanhar meus casos",
    description: "Retome uma conversa e consulte as informações reunidas em cada caso enviado.",
    href: "/consultoria-ia",
    linkText: "Ver casos",
  },
  {
    number: "03",
    title: "Consultar meus relatórios",
    description: "Acesse os relatórios disponíveis para sua conta.",
    href: "/meus-relatorios",
    linkText: "Ver relatórios",
  },
];

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
      <header className="max-w-3xl border-b border-paper-300 pb-7">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-moss-700">Seu caderno de campo</p>
        <h1 className="mt-3 font-display text-4xl leading-tight text-moss-900 sm:text-5xl">O que você observou hoje?</h1>
        <p className="mt-4 max-w-[64ch] text-base leading-7 text-slate-700">
          Comece um caso ou retome um acompanhamento. As informações ficam organizadas para ajudar a definir os próximos passos.
        </p>
      </header>

      <section aria-labelledby="dashboard-actions" className="mt-8">
        <h2 id="dashboard-actions" className="font-display text-2xl text-moss-900">Ações do seu espaço</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {actions.map((action) => (
            <article key={action.number} className="flex min-h-64 flex-col rounded-2xl border border-paper-300 bg-paper-50 p-5 sm:p-6">
              <span className="text-sm font-bold tracking-wide text-clay-700">{action.number}</span>
              <h3 className="mt-5 font-display text-2xl leading-tight text-moss-900">{action.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-6 text-slate-700">{action.description}</p>
              <Link href={action.href} className="mt-5 inline-flex min-h-11 items-center font-bold text-moss-800 underline decoration-paper-400 underline-offset-4 hover:text-clay-800">
                {action.linkText}<span aria-hidden="true" className="ml-2">→</span>
              </Link>
            </article>
          ))}
        </div>
      </section>

      <aside className="mt-8 flex flex-col gap-3 border-l-4 border-clay-500 bg-paper-50 px-4 py-4 sm:flex-row sm:items-start sm:px-5" aria-label="Informação sobre as avaliações por IA">
        <span className="shrink-0 text-sm font-bold text-moss-900">Sobre a IA</span>
        <p className="text-sm leading-6 text-slate-700">
          A leitura inicial organiza sinais e hipóteses para consideração. Ela não é um diagnóstico definitivo nem substitui uma avaliação agronômica.
        </p>
      </aside>
    </div>
  );
}
