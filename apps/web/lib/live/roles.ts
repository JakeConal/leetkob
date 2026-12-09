export type Role = "admin" | "ta" | "student";

export interface RoleDestination {
  readonly href: string;
  readonly action: string;
  readonly summary: string;
}

/**
 * One landing destination per role. Keep this in a plain module so both the
 * client UI and route wrappers agree on where each account belongs.
 */
export const roleDestinations: Record<Role, RoleDestination> = {
  admin: {
    href: "/admin/classes",
    action: "Open TA administration",
    summary: "Inspect labs and review evidence read-only. Manage teaching access deliberately.",
  },
  ta: {
    href: "/live/classes",
    action: "Open your classes",
    summary: "Invite students, create labs, review findings, and prepare released results.",
  },
  student: {
    href: "/labs",
    action: "Open your labs",
    summary: "Choose a class lab, submit your C++17 solution, and read verified feedback.",
  },
};

export function roleLabel(role: Role): string {
  switch (role) {
    case "admin":
      return "Administrator";
    case "ta":
      return "Teaching assistant";
    case "student":
      return "Student";
  }
}
