import { forwardRef, type ReactNode } from "react";

type Props = { tone: "success" | "error" | "info"; title?: string; children: ReactNode };

const toneClass = {
  success: "border-moss-300 bg-moss-50 text-moss-900",
  error: "border-red-300 bg-red-50 text-red-900",
  info: "border-paper-300 bg-paper-50 text-slate-700"
};

const FormAlert = forwardRef<HTMLDivElement, Props>(function FormAlert({ tone, title, children }, ref) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border p-4 text-sm leading-6 outline-none ${toneClass[tone]}`}
    >
      {title ? <p className="font-bold">{title}</p> : null}
      <div className={title ? "mt-1" : ""}>{children}</div>
    </div>
  );
});

export default FormAlert;
