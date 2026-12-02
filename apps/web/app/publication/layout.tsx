import type { ReactNode } from "react";

import "../live/live.css";
import "../live/practice.css";

// Live release readiness, selectors and status use the shared assessment theme.
export default function PublicationLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <>{children}</>;
}
