"use client";

import Image from "next/image";
import { useMemo, useState } from "react";

type HomeHeroImageProps = {
  src?: string | null;
  alt: string;
};

const fallbackImage = "/images/organic-consulting-premium.svg";

export default function HomeHeroImage({ src, alt }: HomeHeroImageProps) {
  const normalizedSrc = useMemo(() => {
    const value = (src ?? "").trim();
    return value.length > 0 ? value : fallbackImage;
  }, [src]);
  const [failed, setFailed] = useState(false);
  const resolvedSrc = failed ? fallbackImage : normalizedSrc;
  const isLocalFallback = resolvedSrc === fallbackImage;
  const mediaFrameClassName = isLocalFallback ? "aspect-[4/3]" : "min-h-[20rem]";

  return (
    <figure className="m-0">
      <div className={`relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-paper-200 bg-paper-100 ${mediaFrameClassName}`}>
        {isLocalFallback ? (
          <Image
            src={fallbackImage}
            alt={alt}
            fill
            sizes="(max-width: 1024px) 100vw, 46vw"
            priority
            onError={() => setFailed(true)}
            className="object-contain"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- imagem pode vir do conteúdo administrável e precisa de fallback em runtime.
          <img
            src={resolvedSrc}
            alt={alt}
            onError={() => setFailed(true)}
            className="mx-auto block h-auto w-auto max-w-full object-contain"
            style={{ maxHeight: "min(32rem, calc(100svh - 10rem))" }}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        )}
        <span className="absolute bottom-3 left-3 rounded-md bg-paper-50/95 px-2.5 py-1.5 text-xs font-semibold text-moss-900">
          Imagem ilustrativa
        </span>
        {failed ? (
          <span role="status" className="absolute right-3 top-3 rounded-md bg-paper-50/95 px-2.5 py-1.5 text-xs font-semibold text-moss-900">
            Exibindo imagem de apoio
          </span>
        ) : null}
      </div>
      <figcaption className="mt-2 text-xs leading-5 text-slate-600">
        Imagem de apoio; não representa uma propriedade ou resultado específico.
      </figcaption>
    </figure>
  );
}
