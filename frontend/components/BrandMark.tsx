export default function BrandMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" aria-hidden="true" className={`h-8 w-8 shrink-0 ${className}`.trim()}>
      <path d="M18 31V15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M17.7 20.5c-6.6 0-10.5-3.8-10.8-10.2 6.4.2 10.8 3.8 10.8 10.2Z" fill="currentColor" />
      <path d="M18.3 16.5c.4-6.5 4.8-10 11.1-10-0.1 6.5-4.1 10.2-11.1 10Z" fill="currentColor" opacity=".72" />
      <path d="M18 30.5c-.2-5.4-3.6-8.5-8.6-8.6.1 5.4 3.3 8.5 8.6 8.6Z" fill="currentColor" opacity=".5" />
    </svg>
  );
}
