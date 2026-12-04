/**
 * Server-only assigned-TA access check for the lab page link.
 *
 * The lab page is a Server Component, so it can read the HttpOnly session
 * cookie and ask the Go API for the current user (server-owned role and
 * memberships) and the lab's class before rendering any review link. Failure
 * of any step fails closed: no link is shown and no protected data is fetched
 * for the browser.
 */

import { cookies } from "next/headers";

import { parseCurrentUser, parseLabDetail } from "./api-types";
import { DEFAULT_GO_API_URL } from "./proxy";
import { canOpenReviewQueue } from "./review";

function goApiBaseUrl(): string {
  const configured = process.env["GO_API_URL"];
  return configured === undefined || configured === "" ? DEFAULT_GO_API_URL : configured;
}

function apiUrl(path: string): URL {
  return new URL(path, goApiBaseUrl());
}

/**
 * Returns true only for a signed-in TA whose authorized classes include the
 * lab's class. Students, admins and other-class TAs never receive the link.
 */
export async function assignedTAccessToLab(labId: string): Promise<boolean> {
  let cookieHeader: string;
  try {
    cookieHeader = (await cookies()).toString();
  } catch {
    return false;
  }
  if (cookieHeader === "") return false;

  const headers = { accept: "application/json", cookie: cookieHeader };
  const signal = AbortSignal.timeout(4000);

  try {
    const meResponse = await fetch(apiUrl("/v2/auth/me"), {
      headers,
      cache: "no-store",
      signal,
    });
    if (!meResponse.ok) return false;
    const current = parseCurrentUser(await meResponse.json());
    if (current.user.role !== "ta" || current.classes.length === 0) return false;

    const labResponse = await fetch(apiUrl(`/v2/labs/${encodeURIComponent(labId)}`), {
      headers,
      cache: "no-store",
      signal,
    });
    if (!labResponse.ok) return false;
    const lab = parseLabDetail(await labResponse.json());
    return canOpenReviewQueue({
      role: current.user.role,
      classes: current.classes,
      labClassId: lab.classId,
    });
  } catch {
    return false;
  }
}
