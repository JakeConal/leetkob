import React from "react";
import type { ReactNode } from "react";
import Link from "next/link";

import { Icon } from "./icon";
import { AccountNavigation, WorkspaceNavigation } from "./workspace-navigation";

void React;

/** The frame owns layout only. The supplied chrome owns session navigation. */
export function WorkspaceFrame({
  children,
  rail,
  navigation,
  account,
  wide = false,
}: Readonly<{
  children: ReactNode;
  rail?: ReactNode;
  navigation: ReactNode;
  account: ReactNode;
  wide?: boolean;
}>) {
  return (
    <div className={`page-shell${wide ? " page-shell--wide" : ""}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="masthead workspace-masthead sticky-masthead">
        <Link className="wordmark" href="/" aria-label="LeeTKOB home">
          <span className="brand-mark">
            <Icon name="code" size={22} />
          </span>
          LeeTKOB<span className="brand-period">.</span>
        </Link>
        {account}
      </header>
      <div className="app-frame">
        <div className="workspace-rail">{navigation}</div>
        <main
          className={`workspace${rail === undefined ? " workspace--full" : ""}`}
          id="main-content"
          tabIndex={-1}
        >
          <div className="primary-column">{children}</div>
          {rail === undefined ? null : <aside className="status-rail">{rail}</aside>}
        </main>
      </div>
      <footer className="footer">
        <p className="footer-brand">LeeTKOB</p>
        <p>
          C++17 <span>·</span> Model-assisted. TA-reviewed.
        </p>
      </footer>
    </div>
  );
}

/** Keep the existing session boundary and route content unchanged. */
export function AppShell({
  children,
  rail,
  wide,
}: Readonly<{
  children: ReactNode;
  rail?: ReactNode;
  wide?: boolean | undefined;
}>) {
  return (
    <WorkspaceFrame
      rail={rail}
      wide={wide ?? false}
      navigation={<WorkspaceNavigation />}
      account={<AccountNavigation />}
    >
      {children}
    </WorkspaceFrame>
  );
}
