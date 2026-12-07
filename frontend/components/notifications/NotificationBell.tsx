"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useNotifications } from "./NotificationProvider";

function formatTime(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export default function NotificationBell() {
  const { summary, loading, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function handleMarkRead(id: string) {
    setError("");
    try { await markRead(id); } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao atualizar."); }
  }

  async function handleMarkAll() {
    setError("");
    try { await markAllRead(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao atualizar."); }
  }

  const unread = summary?.unreadCount ?? 0;
  const items = summary?.items ?? [];

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`Notificações${unread ? `, ${unread} não lidas` : ""}`}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-paper-200 bg-white text-moss-700 transition hover:bg-moss-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf-600"
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
        {unread > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full border-2 border-white bg-moss-700 px-1 text-center text-[10px] font-bold leading-4 text-white tabular-nums">{unread > 99 ? "99+" : unread}</span>}
      </button>

      {open && (
        <section aria-label="Notificações recentes" className="absolute right-0 top-[calc(100%+0.65rem)] z-[60] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-paper-200 bg-white shadow-soft">
          <header className="flex items-center justify-between gap-3 border-b border-paper-200 px-4 py-3">
            <h2 className="text-sm font-bold text-moss-800">Notificações</h2>
            <button type="button" onClick={handleMarkAll} disabled={!unread} className="text-xs font-semibold text-leaf-700 underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-slate-400">Marcar todas como lidas</button>
          </header>
          {error && <p role="alert" className="px-4 pt-3 text-xs text-red-800">{error}</p>}
          <div className="max-h-[24rem] overflow-y-auto">
            {loading && !items.length && <p className="px-4 py-6 text-sm text-slate-600">Carregando notificações…</p>}
            {!loading && !items.length && <p className="px-4 py-6 text-sm text-slate-600">Nenhuma notificação recente.</p>}
            {items.slice(0, 6).map((item) => (
              <article key={item.id} className={`border-b border-paper-100 px-4 py-3 last:border-0 ${item.readAt ? "bg-white" : "bg-moss-50/60"}`}>
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.priority === "high" ? "bg-amber-600" : item.priority === "administrative" ? "bg-red-700" : "bg-leaf-600"}`} />
                  <div className="min-w-0 flex-1">
                    <Link href={item.href} onClick={() => { if (!item.readAt) void handleMarkRead(item.id); setOpen(false); }} className="block text-sm font-semibold text-moss-800 underline-offset-4 hover:underline">{item.title}</Link>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{item.summary}</p>
                    <time dateTime={item.createdAt} className="mt-1 block text-[11px] text-slate-500">{formatTime(item.createdAt)}</time>
                  </div>
                  {!item.readAt && <button type="button" onClick={() => void handleMarkRead(item.id)} className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-leaf-700 hover:bg-leaf-50">Lida</button>}
                </div>
              </article>
            ))}
          </div>
          <footer className="border-t border-paper-200 px-4 py-3">
            <Link href="/notificacoes" onClick={() => setOpen(false)} className="text-sm font-semibold text-leaf-700 underline-offset-4 hover:underline">Abrir Central de Notificações</Link>
          </footer>
        </section>
      )}
    </div>
  );
}
