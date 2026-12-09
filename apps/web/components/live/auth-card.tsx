import Link from "next/link";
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
          <div className={styles["masthead"]}>
            <Link className={`wordmark ${styles["brand"]}`} href="/" aria-label="LeeTKOB home">
              <span className="brand-mark">
                <Icon name="code" size={22} />
              </span>
              LeeTKOB<span className="brand-period">.</span>
            </Link>
          </div>
          {children}
        </div>
      </ViewTransition>
    </main>
  );
}
