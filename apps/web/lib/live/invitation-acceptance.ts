import { ApiProblem } from "./api";
import type { AcceptedInvitation, User } from "./api";
import { visibleSessionUser } from "./session";

export type InvitationFailure = Readonly<{
  kind: "unavailable-link" | "capacity" | "session" | "rate-limit" | "ambiguous" | "refused";
  message: string;
}>;

/** Never surface server detail, email matching information, or token text. */
export function invitationFailure(error: unknown): InvitationFailure {
  if (error instanceof ApiProblem) {
    if (error.status === 409 && error.problem.type.endsWith("/invitation-unavailable")) {
      return {
        kind: "unavailable-link",
        message:
          "This invitation cannot be used. Check that you're using the invited account, or ask your TA for a new link.",
      };
    }
    if (error.status === 409 && error.problem.type.endsWith("/class-capacity-reached")) {
      return {
        kind: "capacity",
        message: "This class is full. Contact your TA before trying again.",
      };
    }
    if (error.status === 401 || error.status === 403) {
      return {
        kind: "session",
        message:
          "Joining was not authorized. Sign in with the invited student account and reopen the invitation.",
      };
    }
    if (error.status === 429) {
      const seconds = error.problem.retryAfter;
      return {
        kind: "rate-limit",
        message:
          typeof seconds === "number" && Number.isSafeInteger(seconds) && seconds > 0
            ? `Too many requests. Try again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`
            : "Too many requests. Wait before trying again.",
      };
    }
    if (error.status >= 400 && error.status < 500) {
      return {
        kind: "refused",
        message: "The class could not be joined. Reopen the invitation or ask your TA for help.",
      };
    }
  }
  // Transport, malformed receipts and server failures do not prove that nothing committed.
  return {
    kind: "ambiguous",
    message: "Joining could not be confirmed. Retry the same request to check the outcome.",
  };
}

export type InvitationAttempt =
  | { readonly kind: "idle" }
  | { readonly kind: "pending" }
  | { readonly kind: "failed"; readonly failure: InvitationFailure }
  | {
      readonly kind: "confirmed";
      readonly receipt: Pick<AcceptedInvitation, "className" | "alreadyEnrolled">;
    };

export type OwnedInvitationAttempt = {
  readonly ownerId: string;
  readonly attempt: InvitationAttempt;
};

export function attemptForUser(
  attempt: OwnedInvitationAttempt | null,
  userId: string,
): InvitationAttempt {
  return attempt?.ownerId === userId ? attempt.attempt : { kind: "idle" };
}

export function canJoin(attempt: InvitationAttempt): boolean {
  return (
    attempt.kind === "idle" ||
    (attempt.kind === "failed" &&
      ["ambiguous", "capacity", "rate-limit"].includes(attempt.failure.kind))
  );
}

export type InvitationSessionState =
  | { readonly kind: "checking" }
  | { readonly kind: "closing" }
  | { readonly kind: "sign-in" }
  | { readonly kind: "read-error" }
  | { readonly kind: "account"; readonly user: User };

export function invitationSessionState(
  session: { readonly ready: boolean; readonly closing: boolean; readonly hasCsrf: boolean },
  read: {
    readonly isPending: boolean;
    readonly isSuccess: boolean;
    readonly error: unknown;
    readonly data?: { readonly user: User } | undefined;
  },
): InvitationSessionState {
  if (session.closing) return { kind: "closing" };
  if (!session.ready) return { kind: "checking" };
  if (!session.hasCsrf) return { kind: "sign-in" };
  if (read.isPending) return { kind: "checking" };
  const user = visibleSessionUser(session, read);
  if (user) return { kind: "account", user };
  if (read.error instanceof ApiProblem && read.error.status === 401) return { kind: "sign-in" };
  return { kind: "read-error" };
}
