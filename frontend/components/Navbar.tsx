"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Profile, UserRole } from "../lib/auth";
import { AI_NEW_CASE_HREF } from "../lib/homepage-primary-action";
import { getCurrentAuthSession, logout } from "../lib/supabaseAuth";
import BrandMark from "./BrandMark";
import NotificationBell from "./notifications/NotificationBell";

type NavigationLink = {
  href: string;
  label: string;
  requiresAuth?: boolean;
  allowedRoles?: UserRole[];
};

const publicLinks: NavigationLink[] = [
  { href: "/#como-funciona", label: "Como funciona" },
  { href: "/especialista", label: "Consultoria especializada" },
  { href: "/planos", label: "Planos" },
  { href: "/casos-de-sucesso", label: "Casos de sucesso" },
];

const accountLinks: NavigationLink[] = [
  { href: "/dashboard", label: "Painel", requiresAuth: true },
  { href: "/consultoria-ia", label: "Meus casos", requiresAuth: true },
  { href: AI_NEW_CASE_HREF, label: "Nova análise", requiresAuth: true },
  { href: "/revisao-humana", label: "Revisão especializada", requiresAuth: true },
  { href: "/meus-relatorios", label: "Meus relatórios", requiresAuth: true },
  { href: "/acompanhamento", label: "Acompanhamento", requiresAuth: true, allowedRoles: ["admin", "specialist"] },
  { href: "/admin/agendamentos", label: "Agendamentos", requiresAuth: true, allowedRoles: ["admin", "specialist"] },
  { href: "/notificacoes", label: "Notificações", requiresAuth: true, allowedRoles: ["admin", "specialist", "client"] },
  { href: "/painel-doutora", label: "Painel da especialista", requiresAuth: true, allowedRoles: ["admin", "specialist"] },
  { href: "/configuracoes", label: "Configurações", requiresAuth: true },
  { href: "/admin/oportunidades", label: "Oportunidades", requiresAuth: true, allowedRoles: ["admin"] },
  { href: "/admin/casos-de-sucesso", label: "Aprovar relatos", requiresAuth: true, allowedRoles: ["admin", "specialist"] },
];

function canShowLink(link: NavigationLink, profile: Profile | null) {
  if (link.requiresAuth && !profile) return false;
  if (link.allowedRoles && !link.allowedRoles.includes(profile?.role as UserRole)) return false;
  return true;
}

function NavLink({ link, pathname, onClick }: { link: NavigationLink; pathname: string; onClick?: () => void }) {
  const routePath = link.href.split(/[?#]/, 1)[0] || "/";
  const active = link.href === "/"
    ? pathname === "/"
    : !link.href.startsWith("/#") && (pathname === routePath || pathname.startsWith(`${routePath}/`));

  return (
    <Link
      href={link.href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold transition-colors ${
        active ? "bg-moss-100 text-moss-900" : "text-slate-700 hover:bg-paper-100 hover:text-moss-900"
      }`}
    >
      {link.label}
    </Link>
  );
}

function MenuGlyph({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="h-5 w-5">
      {open ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
    </svg>
  );
}

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadSession() {
      setLoadingSession(true);
      const session = await getCurrentAuthSession().catch(() => null);
      if (active) {
        setProfile(session?.profile ?? null);
        setLoadingSession(false);
      }
    }
    function handleAuthChanged() {
      void loadSession();
    }
    void loadSession();
    window.addEventListener("auth:changed", handleAuthChanged);
    return () => {
      active = false;
      window.removeEventListener("auth:changed", handleAuthChanged);
    };
  }, [pathname]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);

  const visibleAccountLinks = useMemo(
    () => accountLinks.filter((link) => canShowLink(link, profile)),
    [profile],
  );
  const producerLinks = visibleAccountLinks.filter((link) => !link.allowedRoles);
  const teamLinks = visibleAccountLinks.filter((link) => Boolean(link.allowedRoles));

  async function handleLogout() {
    await logout();
    setProfile(null);
    window.dispatchEvent(new Event("auth:changed"));
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-50 border-b border-paper-200 bg-paper-50">
      <div className="mx-auto flex min-h-[4.5rem] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label="PlantaSa, página inicial" className="flex shrink-0 items-center gap-2.5 text-moss-900">
          <BrandMark />
          <span className="text-lg font-bold tracking-tight">PlantaSa</span>
        </Link>

        <nav aria-label="Navegação principal" className="hidden min-w-0 flex-1 items-center justify-center gap-1 xl:flex">
          {publicLinks.map((link) => <NavLink key={link.href} link={link} pathname={pathname} />)}
          {profile ? (
            <>
              <NavLink link={{ href: "/consultoria-ia", label: "Meus casos" }} pathname={pathname} />
              <NavLink link={{ href: AI_NEW_CASE_HREF, label: "Nova análise" }} pathname={pathname} />
            </>
          ) : null}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          {profile ? (
            <>
              {["admin", "specialist", "client"].includes(profile.role) ? <NotificationBell /> : null}
              <details className="group relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg border border-paper-200 bg-paper-50 px-3 text-sm font-semibold text-moss-900 hover:bg-paper-100 [&::-webkit-details-marker]:hidden">
                <span className="max-w-36 truncate">Minha área</span>
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180">
                  <path d="m5 7.5 5 5 5-5" />
                </svg>
              </summary>
              <div className="absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-6rem)] w-64 overflow-y-auto overscroll-contain rounded-xl border border-paper-200 bg-paper-50 p-2 shadow-soft">
                <p className="px-3 pb-2 pt-2 text-xs font-semibold text-slate-500">{profile.full_name || "Conta PlantaSa"}</p>
                <nav aria-label="Minha área" className="grid gap-1">
                  {visibleAccountLinks.map((link) => <NavLink key={link.href} link={link} pathname={pathname} />)}
                </nav>
                <button type="button" onClick={handleLogout} className="mt-2 min-h-11 w-full rounded-lg px-3 text-left text-sm font-semibold text-slate-700 hover:bg-paper-100 hover:text-moss-900">
                  Sair da conta
                </button>
              </div>
              </details>
            </>
          ) : (
            <>
              {!loadingSession ? <Link href="/login" className="ps-button ps-button-secondary">Entrar</Link> : null}
              <Link href={AI_NEW_CASE_HREF} className="ps-button ps-button-primary">Começar análise</Link>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 xl:hidden">
          {profile && ["admin", "specialist", "client"].includes(profile.role) ? <NotificationBell /> : null}
          <button
            type="button"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-paper-200 bg-paper-50 text-moss-900 hover:bg-paper-100"
            aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMobileOpen((open) => !open)}
          >
            <MenuGlyph open={mobileOpen} />
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div id="mobile-navigation" className="max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain border-t border-paper-200 bg-paper-50 px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))] shadow-soft xl:hidden">
          <nav aria-label="Navegação principal" className="grid gap-1">
            {publicLinks.map((link) => <NavLink key={link.href} link={link} pathname={pathname} onClick={() => setMobileOpen(false)} />)}
            {!profile && !loadingSession ? <NavLink link={{ href: "/login", label: "Entrar" }} pathname={pathname} onClick={() => setMobileOpen(false)} /> : null}
          </nav>

          {profile ? (
            <div className="mt-4 border-t border-paper-200 pt-3">
              <p className="px-3 pb-1 text-xs font-bold uppercase tracking-[0.08em] text-slate-500">Sua área</p>
              <nav aria-label="Minha área" className="grid gap-1">
                {producerLinks.map((link) => <NavLink key={link.href} link={link} pathname={pathname} onClick={() => setMobileOpen(false)} />)}
              </nav>
              {teamLinks.length ? (
                <>
                  <p className="px-3 pb-1 pt-3 text-xs font-bold uppercase tracking-[0.08em] text-slate-500">Equipe</p>
                  <nav aria-label="Ferramentas da equipe" className="grid gap-1">
                    {teamLinks.map((link) => <NavLink key={link.href} link={link} pathname={pathname} onClick={() => setMobileOpen(false)} />)}
                  </nav>
                </>
              ) : null}
              <button type="button" onClick={handleLogout} className="mt-3 min-h-11 w-full rounded-lg border border-paper-200 px-3 text-left text-sm font-semibold text-slate-700 hover:bg-paper-100">
                Sair da conta
              </button>
            </div>
          ) : null}

          {!profile ? <Link href={AI_NEW_CASE_HREF} onClick={() => setMobileOpen(false)} className="ps-button ps-button-primary mt-3 w-full">Começar análise</Link> : null}
        </div>
      ) : null}
    </header>
  );
}
