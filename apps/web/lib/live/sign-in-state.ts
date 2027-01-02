import { ApiProblem } from "./api";
import type { User } from "./api";
import { visibleSessionUser } from "./session";

export type SignInState =
  | { readonly kind: "checking" | "closing" }
  | { readonly kind: "account"; readonly user: Pick<User, "displayName" | "role"> }
  | {
      readonly kind: "entry";
      readonly sessionCheckFailed: boolean;
      readonly retryPending: boolean;
      readonly logoutFailed: boolean;
    };

/** Project only display-safe identity and recovery flags from the current session. */
export function signInState(
  session: {
    readonly ready: boolean;
    readonly closing: boolean;
    readonly hasCsrf: boolean;
    readonly logoutFailed: boolean;
  },
  read: {
    readonly isPending: boolean;
    readonly isSuccess: boolean;
    readonly isError: boolean;
    readonly isFetching: boolean;
    readonly error: unknown;
    readonly data?: { readonly user: User } | undefined;
  },
): SignInState {
  if (session.closing) return { kind: "closing" };
  if (!session.ready || (session.hasCsrf && read.isPending)) return { kind: "checking" };
  const user = session.hasCsrf ? visibleSessionUser(session, read) : undefined;
  if (user) return { kind: "account", user: { displayName: user.displayName, role: user.role } };
  const signedOut = read.error instanceof ApiProblem && read.error.status === 401;
  return {
    kind: "entry",
    sessionCheckFailed: session.hasCsrf && read.isError && !signedOut,
    retryPending: session.hasCsrf && read.isFetching,
    logoutFailed: session.logoutFailed,
  };
}
