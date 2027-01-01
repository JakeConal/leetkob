"use client";

import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getCurrentUser } from "../lib/live/api";
import { currentUserKey, visibleSessionUser } from "../lib/live/session";
import { useLiveSession } from "./live/live-shell";
import { AccountControls, WorkspaceNavView } from "./ui/workspace-chrome";

/** Both chrome surfaces observe the same current-user query. Never present
 * a previously cached role while the session is closing or a read has failed. */
function useWorkspaceIdentity() {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: currentUserKey(session.cacheScope),
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });
  const user = visibleSessionUser(session, me);
  return { user, session };
}

export function WorkspaceNavigation() {
  const pathname = usePathname();
  const { user } = useWorkspaceIdentity();
  return <WorkspaceNavView role={user?.role} pathname={pathname} />;
}

export function AccountNavigation() {
  const { user, session } = useWorkspaceIdentity();
  return (
    <AccountControls
      user={user}
      canSignOut={session.csrfToken !== null && !session.closing}
      onSignOut={() => void session.logout()}
    />
  );
}
