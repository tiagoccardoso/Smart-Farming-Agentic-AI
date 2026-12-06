import Link from "next/link";
import HomeHeroImage from "../components/HomeHeroImage";
import { resolveHomepagePrimaryActionUrl } from "../lib/homepage-primary-action";
import { agriculturaOrganicaFallback, getSitePage } from "../lib/site-pages";

const steps = [
  {
    title: "Envie uma foto e conte os sintomas",
    description: "Registre o que observou e acrescente o contexto do cultivo que você já conhece.",
  },
  {
    title: "Receba uma leitura inicial",
    description: "A IA organiza sinais e hipóteses para ajudar você a entender quais informações ainda importam.",
  },
  {
    title: "Acompanhe e escolha o próximo passo",
    description: "Continue a conversa no mesmo caso e solicite avaliação profissional quando necessário.",
  },
];

const questions = [
  {
    question: "A avaliação da IA é um diagnóstico definitivo?",
    answer: "Não. Ela é uma orientação preliminar baseada nas imagens e informações enviadas e não substitui a avaliação de um profissional habilitado.",
  },
  {
    question: "Como começo uma análise?",
    answer: "Entre na sua conta, envie uma foto da planta e descreva os sintomas observados. O caso e as próximas mensagens ficam reunidos na área de acompanhamento.",
  },
  {
    question: "Posso pedir uma avaliação de especialista?",
    answer: "Quando o caso exigir uma avaliação profissional, você pode consultar as opções disponíveis para sua conta e acompanhar a solicitação pelo próprio caso.",
  },
];

export default async function HomePage() {
  const [page, organicPage] = await Promise.all([
    getSitePage("home"),
    getSitePage("agricultura-organica"),
  ]);
  const heroImage = organicPage.image_url?.trim() || agriculturaOrganicaFallback.image_url;
  const content = page.content ?? {};
  const heroTitle = page.title || "Entenda melhor o que pode estar acontecendo com sua planta.";
  const heroSubtitle = page.subtitle || "Envie fotos e descreva os sintomas. O PlantaSa organiza uma avaliação inicial por IA e ajuda você a encontrar os próximos passos.";
  const heroText = content.heroText || "A avaliação é preliminar. Ela não substitui o olhar de um profissional habilitado quando o caso precisa de confirmação técnica.";
  const primaryButtonText = content.primaryButtonText || "Começar análise";
  const primaryButtonUrl = resolveHomepagePrimaryActionUrl(content.primaryButtonUrl);

  return (
    <div className="bg-paper-100 text-moss-900">
      <section data-home-hero aria-labelledby="home-title" className="border-b border-paper-200 bg-paper-100">
        <div className="mx-auto grid max-w-7xl gap-9 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-start lg:gap-14 lg:px-8 lg:py-16">
          <div data-home-hero-copy>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-moss-700 px-3.5 py-2 text-xs font-bold uppercase tracking-[0.12em] text-moss-900 sm:text-sm">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-leaf-600" />
              Avaliação inicial da saúde vegetal
            </p>
            <h1 id="home-title" className="max-w-[13ch] font-display text-4xl leading-[1.02] text-moss-900 sm:text-5xl lg:text-6xl">
              {heroTitle}
            </h1>
            <p className="mt-5 max-w-[62ch] text-lg leading-8 text-slate-700 sm:text-xl sm:leading-9">
              {heroSubtitle}
            </p>
            <div className="mt-7 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <Link href={primaryButtonUrl} className="ps-button ps-button-primary w-full sm:w-auto">{primaryButtonText}<span aria-hidden="true" className="text-xl leading-none">→</span></Link>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-600">Entre na sua conta ou crie uma para enviar o caso.</p>
            <p className="mt-5 flex max-w-[66ch] gap-3 border-t border-paper-300 pt-4 text-sm leading-6 text-slate-700">
              <span aria-hidden="true" className="mt-0.5 shrink-0 font-display text-xl text-clay-700">i</span>
              <span><strong className="font-bold text-moss-900">Orientação inicial por IA.</strong> {heroText || "A análise é preliminar e não substitui a avaliação de um profissional de agronomia."}</span>
            </p>
          </div>
          <div data-home-hero-visual className="lg:pl-2 lg:pt-12">
            <HomeHeroImage
              src={heroImage}
              alt="Ilustração de uma propriedade agrícola e cultivo de hortaliças."
            />
          </div>
        </div>
      </section>

      <section id="como-funciona" aria-labelledby="how-title" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
        <div className="max-w-2xl">
          <h2 id="how-title" className="font-display text-3xl leading-tight text-moss-900 sm:text-4xl">Como funciona</h2>
          <p className="mt-3 text-base leading-7 text-slate-600">Da observação da planta ao próximo passo, com o contexto do caso sempre junto.</p>
        </div>
        <ol className="mt-9 grid gap-7 md:grid-cols-3 md:divide-x md:divide-paper-300">
          {steps.map((step, index) => (
            <li key={step.title} className="min-w-0 border-t border-paper-300 pt-5 md:border-t-0 md:px-6 md:pt-0 first:md:pl-0 last:md:pr-0">
              <span className="font-display text-2xl text-clay-700" aria-label={`Etapa ${index + 1}`}>{String(index + 1).padStart(2, "0")}</span>
              <h3 className="mt-3 font-display text-2xl leading-tight text-moss-900">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{step.description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="guidance-title" className="border-y border-paper-200 bg-paper-50">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-16">
          <div className="max-w-2xl">
            <h2 id="guidance-title" className="font-display text-3xl leading-tight text-moss-900 sm:text-4xl">Duas formas de seguir com o caso</h2>
            <p className="mt-3 text-base leading-7 text-slate-600">A tecnologia ajuda a organizar a observação. A avaliação profissional entra quando o contexto pede.</p>
          </div>
          <div className="mt-8 grid gap-8 border-y border-paper-300 py-7 md:grid-cols-2 md:divide-x md:divide-paper-300">
            <article className="md:pr-8">
              <h3 className="font-display text-2xl text-moss-900">Leitura inicial por IA</h3>
              <p className="mt-2 max-w-[62ch] text-sm leading-6 text-slate-600">Organiza os sinais descritos, apresenta hipóteses para consideração e permite continuar a conversa sobre o mesmo caso.</p>
              <p className="mt-3 text-sm font-semibold text-moss-800">É orientativa, não conclusiva.</p>
            </article>
            <article className="md:pl-8">
              <h3 className="font-display text-2xl text-moss-900">Avaliação agronômica</h3>
              <p className="mt-2 max-w-[62ch] text-sm leading-6 text-slate-600">Quando é preciso uma análise profissional, consulte as opções de atendimento especializado e acompanhe o parecer no caso.</p>
              <Link href="/especialista" className="mt-3 inline-flex min-h-11 items-center font-semibold text-moss-800 underline underline-offset-4 hover:text-clay-700">Conhecer a especialista</Link>
            </article>
          </div>
        </div>
      </section>

      <section aria-labelledby="organic-title" className="mx-auto grid max-w-7xl gap-6 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1fr_auto] lg:items-center lg:px-8">
        <div className="max-w-3xl">
          <h2 id="organic-title" className="font-display text-3xl leading-tight text-moss-900 sm:text-4xl">Orientação para o trabalho no campo</h2>
          <p className="mt-3 text-base leading-7 text-slate-600">Além do acompanhamento de casos, o PlantaSa apresenta consultoria agronômica em saúde vegetal, cultivo de hortaliças (olericultura) e agricultura orgânica.</p>
        </div>
        <Link href="/agricultura-organica" className="ps-button ps-button-secondary w-full sm:w-auto">Ver consultoria agronômica</Link>
      </section>

      <section aria-labelledby="faq-title" className="border-t border-paper-200 bg-paper-50">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <h2 id="faq-title" className="font-display text-3xl leading-tight text-moss-900 sm:text-4xl">Perguntas frequentes</h2>
          <div className="mt-5 max-w-4xl divide-y divide-paper-300 border-y border-paper-300">
            {questions.map((item) => (
              <details key={item.question} className="group py-4">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-semibold text-moss-900 [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <span aria-hidden="true" className="font-sans text-xl text-clay-700 group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-[70ch] pb-2 pr-8 text-sm leading-6 text-slate-600">{item.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="next-step-title" className="bg-moss-900 text-paper-50">
        <div className="mx-auto grid max-w-7xl gap-5 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto] md:items-center md:py-12 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="next-step-title" className="font-display text-3xl leading-tight sm:text-4xl">Comece pelo que você observou.</h2>
            <p className="mt-3 text-sm leading-6 text-paper-100/80">Envie o contexto e as fotos para abrir um caso e acompanhar os próximos passos.</p>
          </div>
          <Link href="/enviar-caso" className="ps-button w-full border border-paper-100 bg-paper-100 text-moss-900 hover:bg-white sm:w-auto">Começar análise</Link>
        </div>
      </section>
    </div>
  );
}
