import type { ReactNode } from "react";

import "../live/live.css";
import "../live/practice.css";

// The release page keeps its own editorial layout; the shared styles are loaded
// so role-gate panels and errors match the rest of the workspace.
export default function PublicationLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <>{children}</>;
}
