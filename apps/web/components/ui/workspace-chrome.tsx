import React from "react";
import Link from "next/link";
import type { User } from "../../lib/live/api";
import { dashboardPath, roleLabel } from "../../lib/live/roles";
import type { Role } from "../../lib/live/roles";
import {
  currentWorkspaceDestination,
  workspaceDestinations,
} from "../../lib/live/workspace-navigation";
import { Icon } from "../icon";
import { ActionButton, ActionLink } from "./actions";

void React;

/** Pure presentation of the existing destination set, safe to render in a
 * component fixture without creating a session or issuing any request. */
export function WorkspaceNavView({
  role,
  pathname,
}: {
  readonly role?: Role | undefined;
  readonly pathname: string;
}) {
  const current = currentWorkspaceDestination(pathname, role);
  return (
    <nav className="workspace-nav" aria-label="Workspace">
      <p className="nav-label">Workspace</p>
      <ul className="workspace-nav-list" role="list">
        {workspaceDestinations(role).map((item) => {
          const active = current?.href === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`workspace-nav-item${active ? " is-active" : ""}`}
                aria-current={active ? current.current : undefined}
              >
                <Icon name={item.icon} size={20} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Keep identity, dashboard and sign-out discoverable without a popup or a
 * hidden destructive action. The session owner supplies the actual callback. */
export function AccountControls({
  user,
  canSignOut,
  onSignOut,
}: {
  readonly user: Pick<User, "displayName" | "role"> | undefined;
  readonly canSignOut: boolean;
  readonly onSignOut?: (() => void) | undefined;
}) {
  if (user === undefined) {
    return (
      <ActionLink href="/live" className="header-sign-in">
        Sign in <Icon name="arrow" size={16} />
      </ActionLink>
    );
  }
  const initial = Array.from(user.displayName.trim())[0]?.toUpperCase() ?? "?";
  const role = roleLabel(user.role);
  return (
    <div className="account-controls" role="group" aria-label="Account">
      <Link className="account-navigation" href={dashboardPath} title={user.displayName}>
        <span className="account-avatar" aria-hidden="true">
          {initial}
        </span>
        <span className="account-identity">
          <span className="account-name">{user.displayName}</span>
          <small>{role}</small>
        </span>
      </Link>
      {canSignOut ? (
        <ActionButton className="header-sign-out" variant="secondary" onClick={onSignOut}>
          Sign out
        </ActionButton>
      ) : (
        <ActionLink className="header-sign-in" variant="secondary" href="/live">
          Sign in again
        </ActionLink>
      )}
    </div>
  );
}
