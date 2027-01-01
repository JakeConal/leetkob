import React, { useId } from "react";
import type { ReactNode } from "react";

import { LoadingState } from "./surfaces";

void React;

interface RecoveryPanelProps {
  readonly title: string;
  readonly detail: ReactNode;
  readonly actions?: ReactNode;
  readonly context?: string | undefined;
  readonly headingId?: string | undefined;
  readonly headingLevel?: 1 | 2 | 3;
  readonly variant?: "page" | "inline";
  readonly announce?: boolean;
}

/** A real recovery region, not an overlay or an authorization boundary. */
export function RecoveryPanel({
  title,
  detail,
  actions,
  context,
  headingId,
  headingLevel = 1,
  variant = "page",
  announce = false,
}: RecoveryPanelProps) {
  const generatedId = useId();
  const id = headingId ?? generatedId;
  const Heading = headingLevel === 1 ? "h1" : headingLevel === 2 ? "h2" : "h3";
  return (
    <section className={`lk-recovery lk-recovery--${variant}`} aria-labelledby={id}>
      <div className="lk-recovery-copy">
        <Heading id={id}>{title}</Heading>
        {context ? <p className="lk-recovery-context">{context}</p> : null}
        <div className="lk-recovery-detail" role={announce ? "alert" : undefined}>
          {detail}
        </div>
      </div>
      {actions ? <div className="lk-recovery-actions">{actions}</div> : null}
    </section>
  );
}

/** Initial route wait: no placeholder record, grade, identity or action is exposed. */
export function PageLoading({ children }: { readonly children: string }) {
  return (
    <div className="lk-page-loading">
      <LoadingState>{children}</LoadingState>
      <div className="lk-loading-skeleton" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}
