"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNotifications } from "./NotificationProvider";

function formatWait(minutes: number) {
  if (minutes < 60) return `há ${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  return `há ${Math.floor(hours / 24)} d`;
}

export default function NotificationSummary() {
  const pathname = usePathname();
  const { profile, summary, loading, dismissed, dismissSummary } = useNotifications();
  if (!profile || !["admin", "specialist", "client"].includes(profile.role) || loading || dismissed || !summary) return null;

  if (profile.role === "client") {
    if (!summary.unreadCount) return null;
    return (
      <aside aria-label="Atualizações dos seus casos" className={pathname === "/notificacoes" ? "hidden border-b border-paper-200 bg-paper-50/90 lg:block" : "border-b border-paper-200 bg-paper-50/90"}>
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-6">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-moss-800">
              {summary.unreadCount === 1 ? "1 atualização não lida" : summary.unreadCount + " atualizações não lidas"}
            </h2>
            {summary.items.slice(0, 2).length > 0 && (
              <ul className="mt-2 flex flex-col gap-x-4 gap-y-1 text-xs sm:flex-row sm:flex-wrap">
                {summary.items.slice(0, 2).map((item) => (
                  <li key={item.id}>
                    <Link href={item.href} className="font-semibold text-leaf-800 underline-offset-4 hover:underline">{item.title}</Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <Link href="/notificacoes" className="text-sm font-bold text-leaf-800 underline-offset-4 hover:underline">Abrir notificações</Link>
            <button type="button" onClick={dismissSummary} className="min-h-11 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 underline-offset-4 hover:bg-paper-100 hover:underline">Ocultar resumo</button>
          </div>
        </div>
      </aside>
    );
  }

  const { categories } = summary;
  const categoriesToShow = [
    ["Orçamentos", categories.newQuotes], ["Agendamentos", categories.newAppointments],
    ["Pareceres pendentes", categories.technicalOpinions], ["Mensagens aguardando resposta", categories.clientMessages],
    ["Atrasadas", categories.overdue], ["Próximas", categories.upcoming]
  ].filter(([, count]) => Number(count) > 0);
  const firstItems = summary.items.slice(0, 2);

  return (
    <aside aria-label="Resumo de pendências" className={`${pathname === "/notificacoes" ? "hidden lg:block " : ""}border-b border-paper-200 bg-paper-50/90`}>
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-sm font-bold text-moss-800">{summary.pendingCount ? `${summary.pendingCount} solicitações precisam de atenção` : "Tudo em dia"}</h2>
            <span className="text-xs text-slate-600">{summary.pendingCount ? `${summary.unreadCount} não lidas` : "Não há pendências ativas no momento."}</span>
          </div>
          {categoriesToShow.length > 0 && <p className="mt-1 text-xs leading-5 text-slate-600">{categoriesToShow.map(([label, count]) => `${label}: ${count}`).join(" · ")}</p>}
          {firstItems.length > 0 && (
            <ul className="mt-2 flex flex-col gap-x-4 gap-y-1 text-xs sm:flex-row sm:flex-wrap">
              {firstItems.map((item) => <li key={item.id}><Link href={item.href} className="font-semibold text-leaf-800 underline-offset-4 hover:underline">{item.title} <span className="font-normal text-slate-600">· {formatWait(item.elapsedMinutes)}</span></Link></li>)}
            </ul>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <Link href="/notificacoes" className="text-sm font-bold text-leaf-800 underline-offset-4 hover:underline">Abrir central</Link>
          <button type="button" onClick={dismissSummary} className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 underline-offset-4 hover:bg-paper-100 hover:underline">Ocultar resumo</button>
        </div>
      </div>
    </aside>
  );
}
