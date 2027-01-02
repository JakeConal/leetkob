import type { ReactNode } from "react";

import styles from "./class-enrollment.module.css";

export function AccountFrame({
  children,
  variant,
}: Readonly<{ children: ReactNode; variant?: "verification" | "invitation" }>) {
  return (
    <div
      className={[styles["account"], variant && styles["accountTask"]].filter(Boolean).join(" ")}
    >
      {children}
    </div>
  );
}
