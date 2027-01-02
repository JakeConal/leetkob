"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { getCurrentUser, login } from "../../lib/live/api";
import { dashboardPath } from "../../lib/live/roles";
import { currentUserKey } from "../../lib/live/session";
import { signInState } from "../../lib/live/sign-in-state";
import { useLiveSession } from "./live-shell";
import { SignInView } from "./sign-in-view";

export function SignInForm() {
  const session = useLiveSession();
  const router = useRouter();
  const [focusEntry, setFocusEntry] = useState(false);
  const hasCsrf = session.csrfToken !== null;
  const me = useQuery({
    queryKey: currentUserKey(session.cacheScope),
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing && hasCsrf,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });

  const state = signInState(
    { ready: session.ready, closing: session.closing, hasCsrf, logoutFailed: !!session.banner },
    me,
  );

  return (
    <SignInView
      key={session.cacheScope}
      state={state}
      onAuthenticate={async (email, password) => {
        const signedIn = await login(email, password);
        session.acceptSession(signedIn);
        router.push(dashboardPath);
      }}
      onRetrySession={() => void me.refetch()}
      focusEntry={focusEntry}
      onEntryFocused={() => setFocusEntry(false)}
      onSwitchAccount={async () => {
        setFocusEntry(true);
        await session.logout();
      }}
    />
  );
}
