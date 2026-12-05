type Props = {
  title: string;
  subtitle?: string;
};

export default function SectionTitle({ title, subtitle }: Props) {
  return (
    <div className="mb-6">
      <h2 className="max-w-4xl font-display text-3xl leading-tight text-moss-900 sm:text-4xl md:text-5xl">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-4 max-w-[68ch] text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
          {subtitle}
        </p>
      )}
    </div>
  );
}
