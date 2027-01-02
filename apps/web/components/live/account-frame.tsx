import type { ReactNode } from "react";

import styles from "./class-enrollment.module.css";

export function AccountFrame({
  children,
  variant,
}: Readonly<{ children: ReactNode; variant?: "verification" }>) {
  return (
    <div
      className={[styles["account"], variant === "verification" && styles["verificationAccount"]]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
}
