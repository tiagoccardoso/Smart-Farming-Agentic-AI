import Link from "next/link";
import SectionTitle from "../SectionTitle";

type Props = {
  eyebrow?: string;
  title: string;
  subtitle: string;
  backLink?: { href: string; label: string };
};

/** Cabecalho comum das paginas de Contato e Solicitacao de Orcamento. */
export default function PageHeader({ eyebrow, title, subtitle, backLink }: Props) {
  return (
    <>
      {backLink ? (
        <Link href={backLink.href} className="inline-flex min-h-11 items-center text-sm font-bold text-moss-800 underline decoration-paper-400 underline-offset-4">
          ← {backLink.label}
        </Link>
      ) : null}
      <div className={backLink ? "mt-4" : ""}>
        {eyebrow ? (
          <p className="mb-3 inline-flex max-w-full rounded-full border border-moss-500 px-3.5 py-2 text-xs font-bold uppercase tracking-[0.1em] text-moss-900">
            {eyebrow}
          </p>
        ) : null}
        <SectionTitle title={title} subtitle={subtitle} />
      </div>
    </>
  );
}
