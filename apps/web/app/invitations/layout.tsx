import type { ReactNode } from "react";
import { AccountFrame } from "../../components/live/account-frame";

import "../live/live.css";
import "../live/practice.css";

export default function InvitationsLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="live-workspace practice-tools">
      <AccountFrame variant="invitation">{children}</AccountFrame>
    </div>
  );
}
