import type { Metadata } from "next";
import StoryMedia from "../../components/success-stories/StoryMedia";
import StorySubmission from "../../components/success-stories/StorySubmission";
import { STORY_DISCLAIMER, type PublicSuccessStory } from "../../lib/success-stories";
import { listApprovedStories } from "../../lib/server/success-stories";

// Aprovar ou retirar um relato precisa aparecer na hora.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Casos de sucesso",
  description: "Relatos de clientes do PlantaSa, publicados após aprovação.",
};

export default async function SuccessStoriesPage() {
  let stories: PublicSuccessStory[] = [];
  let failed = false;
  try {
    stories = await listApprovedStories();
  } catch (error) {
    failed = true;
    console.error("[success-stories] listagem pública", error instanceof Error ? error.name : typeof error);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-16">
      <h1 className="font-display text-4xl leading-tight text-moss-900 sm:text-5xl">Casos de sucesso</h1>
      <p className="mt-4 max-w-[68ch] text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
        Experiências contadas por clientes do PlantaSa e publicadas após aprovação.
      </p>
      <p className="mt-3 max-w-[68ch] text-sm leading-6 text-slate-600">{STORY_DISCLAIMER}</p>

      {failed ? (
        <p role="alert" className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          Não foi possível carregar os relatos agora. Tente novamente em alguns minutos.
        </p>
      ) : stories.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-paper-200 bg-paper-50 p-5 text-sm text-slate-600">
          Ainda não há relatos publicados.
        </p>
      ) : (
        <ul className="mt-8 divide-y divide-paper-200 border-y border-paper-200">
          {stories.map((story) => (
            <li key={story.id}>
              <article className="py-6 md:py-8">
                <h2 className="font-display text-2xl leading-snug text-moss-900 [overflow-wrap:anywhere]">{story.title}</h2>
                <p className="mt-1 text-sm font-semibold text-leaf-700">
                  {[story.display_name, [story.city, story.state].filter(Boolean).join("/"), story.crop].filter(Boolean).join(" · ")}
                </p>
                {story.body ? <p className="mt-3 max-w-[70ch] whitespace-pre-wrap text-base leading-7 text-slate-700 [overflow-wrap:anywhere]">{story.body}</p> : null}
                <StoryMedia title={story.title} photoUrls={story.photo_urls} audioUrl={story.audio_url} />
              </article>
            </li>
          ))}
        </ul>
      )}

      <StorySubmission />
    </div>
  );
}
