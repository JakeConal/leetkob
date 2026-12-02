import type { ReactNode } from "react";

import "../live/live.css";
import "../live/practice.css";

export default function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="live-workspace practice-tools">{children}</div>;
}
