/** Fotos e áudio de um relato, a partir de URLs temporárias. */
export default function StoryMedia({ title, photoUrls, audioUrl }: { title: string; photoUrls: string[]; audioUrl: string | null }) {
  if (!photoUrls.length && !audioUrl) return null;
  return (
    <div className="mt-4 grid max-w-3xl gap-3">
      {audioUrl ? (
        <audio controls preload="none" src={audioUrl} className="w-full max-w-md" aria-label={`Áudio do relato ${title}`}>
          Seu navegador não reproduz este áudio.
        </audio>
      ) : null}
      {photoUrls.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {photoUrls.map((url, index) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-paper-200 bg-paper-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`Foto ${index + 1} do relato ${title}`} loading="lazy" className="aspect-square w-full object-cover" />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
