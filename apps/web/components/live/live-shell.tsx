"use client";

import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import { ApiProblem, logout as logoutRequest } from "../../lib/live/api";
import type { UserSession } from "../../lib/live/api";
import { AppShell } from "../app-shell";
import {
  availableSessionStorage,
  clearProtectedSession,
  readCsrfToken,
  writeCsrfToken,
} from "../../lib/live/session";

interface LiveSessionValue {
  readonly ready: boolean;
  readonly closing: boolean;
  readonly csrfToken: string | null;
  readonly cacheScope: number;
  readonly banner: unknown;
  readonly acceptSession: (session: UserSession) => void;
  readonly logout: () => Promise<void>;
  readonly clearBanner: () => void;
}

const LiveSessionContext = createContext<LiveSessionValue | null>(null);
const SESSION_CHANGE_KEY = "leetkob.live.session-change";

function readSessionChange(): string | null {
  try {
    return window.localStorage.getItem(SESSION_CHANGE_KEY);
  } catch {
    return null;
  }
}

export function useLiveSession(): LiveSessionValue {
  const value = useContext(LiveSessionContext);
  if (value === null) throw new Error("Live session is unavailable.");
  return value;
}

export function LiveShell({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [closing, setClosing] = useState(false);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [cacheScope, setCacheScope] = useState(0);
  const [banner, setBanner] = useState<unknown>(null);
  const lastSessionChange = useRef<string | null>(null);

  const resetSessionCache = useCallback(() => {
    clearProtectedSession(
      availableSessionStorage(() => window.sessionStorage),
      queryClient,
    );
    setCsrfToken(null);
    setCacheScope((scope) => scope + 1);
  }, [queryClient]);

  const notifySessionChange = useCallback(() => {
    // The cookie is shared across tabs. Signal only that it changed.
    try {
      const change = crypto.randomUUID();
      window.localStorage.setItem(SESSION_CHANGE_KEY, change);
      lastSessionChange.current = change;
    } catch {
      // Same-tab cache clearing still works when local storage is unavailable.
    }
  }, []);

  useEffect(() => {
    lastSessionChange.current = readSessionChange();
    setCsrfToken(readCsrfToken(availableSessionStorage(() => window.sessionStorage)));
    setReady(true);
    function syncSessionChange() {
      const latest = readSessionChange();
      if (latest === lastSessionChange.current) return;
      lastSessionChange.current = latest;
      resetSessionCache();
    }

    function onStorage(event: StorageEvent) {
      if (event.key === SESSION_CHANGE_KEY || event.key === null) syncSessionChange();
    }

    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", syncSessionChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", syncSessionChange);
    };
  }, [resetSessionCache]);

  const acceptSession = useCallback(
    (session: UserSession) => {
      queryClient.clear();
      setCacheScope((scope) => scope + 1);
      writeCsrfToken(
        availableSessionStorage(() => window.sessionStorage),
        session.csrfToken,
      );
      setCsrfToken(session.csrfToken);
      setBanner(null);
      setClosing(false);
      notifySessionChange();
    },
    [notifySessionChange, queryClient],
  );

  const logout = useCallback(async () => {
    const token = csrfToken ?? readCsrfToken(availableSessionStorage(() => window.sessionStorage));
    setClosing(true);
    resetSessionCache();
    router.replace("/live");
    try {
      if (token !== null) {
        await logoutRequest(token);
        notifySessionChange();
      }
      setBanner(null);
    } catch (error) {
      if (error instanceof ApiProblem && error.status === 401) {
        notifySessionChange();
        setBanner(null);
      } else {
        setBanner(error);
      }
    } finally {
      setClosing(false);
    }
  }, [csrfToken, notifySessionChange, resetSessionCache, router]);

  const clearBanner = useCallback(() => setBanner(null), []);

  const value = useMemo(
    () => ({ ready, closing, csrfToken, cacheScope, banner, acceptSession, logout, clearBanner }),
    [ready, closing, csrfToken, cacheScope, banner, acceptSession, logout, clearBanner],
  );

  // Reset local form state as well as cached queries on account changes.
  // Invitation and verification pages keep a one-use fragment through sign-in.
  const entering = pathname === "/invitations/accept" || pathname === "/onboarding/verify";
  return (
    <LiveSessionContext.Provider value={value}>
      {pathname === "/" || pathname === "/live" || pathname === "/onboarding/register" ? (
        children
      ) : (
        <AppShell
          key={entering ? "entry" : cacheScope}
          wide={/^\/live\/labs\/[^/]+$/.test(pathname)}
        >
          {children}
        </AppShell>
      )}
    </LiveSessionContext.Provider>
  );
}
