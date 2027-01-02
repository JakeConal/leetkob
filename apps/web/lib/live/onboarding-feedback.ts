import { ApiConnectionError, ApiProblem, ContractError } from "./api";

export type OnboardingFailure = Readonly<{
  kind: "validation" | "rate-limit" | "link-unavailable" | "unavailable";
  message: string;
}>;

/** Only controlled copy may cross the public account UI boundary. */
export function onboardingFailure(
  operation: "registration" | "verification",
  error: unknown,
): OnboardingFailure {
  const verification = operation === "verification";
  if (error instanceof ApiProblem) {
    if (error.status === 400) {
      return {
        kind: "validation",
        message: verification
          ? "Check your display name and password. Use a password of 12–128 characters."
          : "Check that your email address is entered correctly and try again.",
      };
    }
    if (
      verification &&
      error.status === 409 &&
      error.problem.type.endsWith("/verification-unavailable")
    ) {
      return {
        kind: "link-unavailable",
        message:
          "This verification link cannot be used. Request a new link or sign in if you already finished your account.",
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
  }
  if (error instanceof ApiConnectionError) {
    return {
      kind: "unavailable",
      message: verification
        ? "Could not reach LeeTKOB. Check your connection. Try again or sign in if you already completed your account."
        : "Could not reach LeeTKOB. Check your connection and try again.",
    };
  }
  if (error instanceof ContractError && verification) {
    return {
      kind: "unavailable",
      message:
        "Account creation could not be confirmed. Try signing in if you already completed your account.",
    };
  }
  return {
    kind: "unavailable",
    message: verification
      ? "Account creation could not be confirmed. Try again or sign in if you already completed your account."
      : "The verification request could not be confirmed. Please try again.",
  };
}
