import { ApiConnectionError, ApiProblem, ContractError } from "./api";

export type SignInFailure = Readonly<{
  kind: "credentials" | "rate-limit" | "unavailable";
  message: string;
}>;

/** Entry errors must never reflect arbitrary response bodies or submitted credentials. */
export function signInFailure(error: unknown): SignInFailure {
  if (error instanceof ApiProblem && error.status === 401) {
    return {
      kind: "credentials",
      message: "The email or password is incorrect. Check both and try again.",
    };
  }
  if (error instanceof ApiProblem && error.status === 429) {
    const retryAfter = error.problem.retryAfter;
    const wait =
      typeof retryAfter === "number" && Number.isSafeInteger(retryAfter) && retryAfter > 0;
    return {
      kind: "rate-limit",
      message: wait
        ? `Too many sign-in attempts. Try again in ${retryAfter} ${retryAfter === 1 ? "second" : "seconds"}.`
        : "Too many sign-in attempts. Wait before trying again.",
    };
  }
  if (error instanceof ApiConnectionError) {
    return {
      kind: "unavailable",
      message: "Could not reach LeeTKOB. Check your connection and try again.",
    };
  }
  if (error instanceof ContractError) {
    return {
      kind: "unavailable",
      message: "Sign-in could not be confirmed. Please sign in again.",
    };
  }
  return { kind: "unavailable", message: "Sign-in could not be completed. Please try again." };
}
