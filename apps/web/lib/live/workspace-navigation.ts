import { dashboardPath } from "./roles";
import type { Role } from "./roles";

export interface WorkspaceDestination {
  readonly href: string;
  readonly label: string;
  readonly icon: "overview" | "labs" | "classes" | "review" | "lock";
}

const overview = { href: dashboardPath, label: "Overview", icon: "overview" } as const;
const labs = { href: "/labs", label: "Labs", icon: "labs" } as const;
const classes = { href: "/live/classes", label: "Classes", icon: "classes" } as const;
const release = { href: "/publication", label: "Release results", icon: "review" } as const;
const administration = {
  href: "/admin/classes",
  label: "TA administration",
  icon: "lock",
} as const;

const guestDestinations: readonly WorkspaceDestination[] = [labs, classes];
const destinationsByRole: Record<Role, readonly WorkspaceDestination[]> = {
  student: [overview, labs, classes],
  ta: [overview, classes, release],
  admin: [overview, labs, classes, release, administration],
};

/** Navigation is presentation, not authorization. The server still verifies
 * every protected class/lab/submission request, including direct URLs. */
export function workspaceDestinations(role?: Role): readonly WorkspaceDestination[] {
  return role === undefined ? guestDestinations : destinationsByRole[role];
}

export interface CurrentDestination {
  readonly href: string;
  readonly current: "page" | "location";
}

/** A detail page belongs to one existing section, without resulting in a
 * second active link or inventing a class identity from a URL segment. */
export function currentWorkspaceDestination(
  pathname: string,
  role?: Role,
): CurrentDestination | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  const destinations = workspaceDestinations(role);
  const exact = destinations.find(({ href }) => href === path);
  if (exact) return { href: exact.href, current: "page" };

  const nested = destinations.find(({ href }) => path.startsWith(`${href}/`));
  if (nested) return { href: nested.href, current: "location" };

  if (/^\/live\/(?:labs|submissions)\/[^/]+(?:\/|$)/.test(path)) {
    return { href: role === "ta" ? classes.href : labs.href, current: "location" };
  }
  return undefined;
}
