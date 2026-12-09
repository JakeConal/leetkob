import { ViewTransition } from "react";
import type { ReactNode } from "react";

import { Icon } from "../icon";
import styles from "./auth.module.css";

export function AuthCard({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <main className={styles["screen"]} id="main-content">
      <ViewTransition
        name="account-card"
        share={{ "sign-in": "account-card", "create-account": "account-card", default: "none" }}
        default="none"
      >
        <div className={styles["card"]}>
          <span className={`wordmark ${styles["brand"]}`}>
            <span className="brand-mark">
              <Icon name="code" size={22} />
            </span>
            LeeTKOB<span className="brand-period">.</span>
          </span>
          {children}
        </div>
      </ViewTransition>
    </main>
  );
}
