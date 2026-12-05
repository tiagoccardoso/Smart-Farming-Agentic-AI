"use client";

import { useId, useState, type InputHTMLAttributes } from "react";

type Props = {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  value: string | number;
  onChange: (value: string) => void;
  required?: boolean;
  autoComplete?: InputHTMLAttributes<HTMLInputElement>["autoComplete"];
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  revealable?: boolean;
};

export default function InputField({
  label,
  name,
  type = "number",
  placeholder,
  value,
  onChange,
  required = false,
  autoComplete,
  inputMode,
  revealable = false,
}: Props) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const inputType = revealable && type === "password" && revealed ? "text" : type;

  return (
    <div className="flex flex-col gap-2 text-sm font-semibold text-moss-900">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={inputType}
          placeholder={placeholder}
          value={value}
          required={required}
          autoComplete={autoComplete}
          inputMode={inputMode}
          onChange={(event) => onChange(event.target.value)}
          className={`min-h-12 w-full rounded-xl border border-paper-300 bg-paper-50 px-4 py-3 text-base font-normal text-slate-900 shadow-inner-soft outline-none transition placeholder:text-slate-500 focus:border-moss-600 focus:bg-white focus:ring-4 focus:ring-moss-100 ${revealable ? "pr-24" : ""}`}
        />
        {revealable ? (
          <button
            type="button"
            aria-label={revealed ? "Ocultar senha" : "Mostrar senha"}
            aria-pressed={revealed}
            onClick={() => setRevealed((current) => !current)}
            className="absolute inset-y-1 right-1 inline-flex min-w-20 items-center justify-center rounded-lg px-3 text-xs font-bold text-moss-800 underline decoration-paper-400 underline-offset-4 hover:bg-paper-100 focus-visible:outline-offset-1"
          >
            {revealed ? "Ocultar" : "Mostrar"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
