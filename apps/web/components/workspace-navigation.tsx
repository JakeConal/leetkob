"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { getCurrentUser } from "../lib/live/api";
import { dashboardPath, roleLabel } from "../lib/live/roles";
import type { Role } from "../lib/live/roles";
import { useLiveSession } from "./live/live-shell";
import { Icon } from "./icon";

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: "overview" | "labs" | "classes" | "review" | "lock";
}

const dashboardNavigation = { href: dashboardPath, label: "Overview", icon: "overview" } as const;
const guestNavigation: readonly NavItem[] = [
  { href: "/labs", label: "Labs", icon: "labs" },
  { href: "/live/classes", label: "Classes", icon: "classes" },
];

const navigationByRole: Record<Role, readonly NavItem[]> = {
  admin: [
    dashboardNavigation,
    ...guestNavigation,
    { href: "/publication", label: "Release results", icon: "review" },
    { href: "/admin/classes", label: "TA administration", icon: "lock" },
  ],
  ta: [
    dashboardNavigation,
    { href: "/live/classes", label: "Classes", icon: "classes" },
    { href: "/publication", label: "Release results", icon: "review" },
  ],
  student: [dashboardNavigation, ...guestNavigation],
};

export function WorkspaceNavigation() {
  const pathname = usePathname();
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me"],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });
  const role = me.data?.user.role;
  const destinations = role === undefined ? guestNavigation : navigationByRole[role];
  return (
    <nav className="workspace-nav" aria-label="Workspace">
      <p className="nav-label">Workspace</p>
      {destinations.map((item) => {
        const active =
          item.href === "/labs"
            ? pathname === item.href ||
              pathname.startsWith("/live/labs/") ||
              pathname.startsWith("/live/submissions/")
            : pathname === item.href ||
              pathname.startsWith(`${item.href}/`) ||
              (role === "ta" &&
                item.href === "/live/classes" &&
                (pathname.startsWith("/live/labs/") || pathname.startsWith("/live/submissions/")));
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`workspace-nav-item${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AccountNavigation() {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me"],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });
  const user = me.data?.user;
  return user === undefined || session.closing ? (
    <Link className="header-sign-in" href="/live">
      Sign in <Icon name="arrow" size={16} />
    </Link>
  ) : (
    <div className="account-controls">
      <Link className="account-navigation" href={dashboardPath}>
        <span className="account-avatar" aria-hidden="true">
          {user.displayName.slice(0, 1).toUpperCase()}
        </span>
        <span>
          <span className="account-name">{user.displayName}</span>
          <small>{roleLabel(user.role)}</small>
        </span>
      </Link>
      {session.csrfToken === null ? (
        <Link className="header-sign-in" href="/live">
          Sign in again
        </Link>
      ) : (
        <button
          className="header-sign-out"
          type="button"
          disabled={session.closing}
          onClick={() => void session.logout()}
        >
          Sign out
        </button>
      )}
    </div>
  );
}
