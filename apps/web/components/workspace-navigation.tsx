"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

import { getSession, subscribeProtectedState } from "../lib/protected-state";
import { Icon } from "./icon";

const destinations = [
  { href: "/", label: "Labs", icon: "labs", number: "01" },
  { href: "/classes", label: "Classes", icon: "classes", number: "02" },
  { href: "/publication", label: "Mark assignments", icon: "review", number: "03" },
] as const;

export function WorkspaceNavigation() {
  const pathname = usePathname();
  const session = useSyncExternalStore(subscribeProtectedState, getSession, () => null);
  const visibleDestinations = destinations.filter(
    (item) => item.href !== "/publication" || session?.user.role === "ta",
  );
  return (
    <nav className="workspace-nav" aria-label="Workspace">
      <p className="nav-label">Workspace</p>
      {visibleDestinations.map((item) => {
        const active =
          item.href === "/"
            ? pathname === "/" || pathname.startsWith("/labs/")
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`workspace-nav-item${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
            <small>{item.number}</small>
          </Link>
        );
      })}
      <div className="nav-note">
        <span className="accent-rule" />
        <p>
          Think it through.
          <br />
          <strong>Build your solution.</strong>
        </p>
        <small>C++17 assessment workspace</small>
      </div>
    </nav>
  );
}

export function AccountNavigation() {
  const session = useSyncExternalStore(subscribeProtectedState, getSession, () => null);
  const pathname = usePathname();
  const signInHref = pathname.startsWith("/sign-in")
    ? "/sign-in"
    : `/sign-in?next=${encodeURIComponent(pathname)}`;
  return session === null ? (
    <Link className="header-sign-in" href={signInHref}>
      Sign in <Icon name="arrow" size={16} />
    </Link>
  ) : (
    <Link className="account-navigation" href="/classes">
      <span className="account-avatar" aria-hidden="true">
        {session.user.displayName.slice(0, 1).toUpperCase()}
      </span>
      <span>
        {session.user.displayName}
        <small>{session.user.role}</small>
      </span>
    </Link>
  );
}
