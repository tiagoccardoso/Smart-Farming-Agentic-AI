"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Profile } from "../../lib/auth";
import { getCurrentAuthSession } from "../../lib/supabaseAuth";
import type { NotificationItem } from "../../lib/server/notifications";

type NotificationSummary = {
  unreadCount: number;
  pendingCount: number;
  resolvedCount: number;
  categories: { newQuotes: number; newAppointments: number; technicalOpinions: number; clientMessages: number; overdue: number; upcoming: number };
  items: NotificationItem[];
};

type NotificationContextValue = {
  profile: Profile | null;
  summary: NotificationSummary | null;
  loading: boolean;
  dismissed: boolean;
  refresh: () => Promise<void>;
  dismissSummary: () => void;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [summary, setSummary] = useState<NotificationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState(false);

  const refresh = useCallback(async () => {
    const session = await getCurrentAuthSession().catch(() => null);
    const currentProfile = session?.profile ?? null;
    setProfile(currentProfile);
    if (!currentProfile || !["admin", "specialist", "client"].includes(currentProfile.role)) {
      setSummary(null);
      setLoading(false);
      return;
    }
    try {
      const response = await fetch("/api/notifications/summary", { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error("summary_unavailable");
      const payload = await response.json() as NotificationSummary;
      setSummary(payload);
    } catch {
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => { if (active) await refresh(); };
    void load();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 60_000);
    const onAuthChanged = () => { setDismissed(false); void refresh(); };
    const onVisibilityChanged = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("auth:changed", onAuthChanged);
    document.addEventListener("visibilitychange", onVisibilityChanged);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("auth:changed", onAuthChanged);
      document.removeEventListener("visibilitychange", onVisibilityChanged);
    };
  }, [refresh]);

  const markRead = useCallback(async (id: string) => {
    const response = await fetch(`/api/notifications/${encodeURIComponent(id)}`, {
      method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "read" })
    });
    if (!response.ok) throw new Error("Não foi possível marcar a notificação como lida.");
    await refresh();
  }, [refresh]);

  const markAllRead = useCallback(async () => {
    const response = await fetch("/api/notifications/read-all", { method: "POST", credentials: "same-origin" });
    if (!response.ok) throw new Error("Não foi possível atualizar as notificações.");
    await refresh();
  }, [refresh]);

  const value = useMemo<NotificationContextValue>(() => ({
    profile, summary, loading, dismissed, refresh,
    dismissSummary: () => setDismissed(true), markRead, markAllRead
  }), [profile, summary, loading, dismissed, refresh, markRead, markAllRead]);

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const value = useContext(NotificationContext);
  if (!value) throw new Error("useNotifications precisa estar dentro de NotificationProvider.");
  return value;
}
