import type { ReactNode } from "react";

import styles from "./class-enrollment.module.css";

export function AccountFrame({ children }: Readonly<{ children: ReactNode }>) {
  return <div className={styles["account"]}>{children}</div>;
}
