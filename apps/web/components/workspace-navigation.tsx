"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { getCurrentUser } from "../lib/live/api";
import { roleDestinations, roleLabel } from "../lib/live/roles";
import type { Role } from "../lib/live/roles";
import { useLiveSession } from "./live/live-shell";
import { Icon } from "./icon";

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: "labs" | "classes" | "review";
  readonly number: string;
}

const guestNavigation: readonly NavItem[] = [
  { href: roleDestinations.student.href, label: "Labs", icon: "labs", number: "01" },
  { href: "/live/classes", label: "Classes", icon: "classes", number: "02" },
];

const navigationByRole: Record<Role, readonly NavItem[]> = {
  admin: [
    { href: roleDestinations.student.href, label: "Labs", icon: "labs", number: "01" },
    { href: "/live/classes", label: "Classes", icon: "classes", number: "02" },
    { href: "/publication", label: "Release results", icon: "review", number: "03" },
    { href: "/admin/classes", label: "TA administration", icon: "review", number: "04" },
  ],
  ta: [
    { href: "/live/classes", label: "Classes", icon: "classes", number: "01" },
    { href: "/publication", label: "Release results", icon: "review", number: "02" },
  ],
  student: guestNavigation,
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
          item.href === roleDestinations.student.href
            ? pathname === item.href ||
              pathname.startsWith("/live/labs/") ||
              pathname.startsWith("/live/submissions/")
            : pathname.startsWith(item.href) ||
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
            <small aria-hidden="true">{item.number}</small>
          </Link>
        );
      })}
      <div className="nav-note">
        <span className="accent-rule" />
        <p>
          {role === "admin" ? (
            <>
              Observe every class.
              <br />
              <strong>Protect teaching access.</strong>
            </>
          ) : role === "ta" ? (
            <>
              Review the evidence.
              <br />
              <strong>Confirm every deduction.</strong>
            </>
          ) : (
            <>
              Think it through.
              <br />
              <strong>Build your solution.</strong>
            </>
          )}
        </p>
        <small>
          {role === "admin"
            ? "Read-only observer"
            : role === "ta"
              ? "Verified teaching access"
              : "C++17 assessment workspace"}
        </small>
      </div>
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
      <Link className="account-navigation" href={roleDestinations[user.role].href}>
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
