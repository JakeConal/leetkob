import type { Metadata } from "next";

import { Icon } from "../../components/icon";
import { SignInForm } from "../../components/live/sign-in-form";
import styles from "./sign-in.module.css";

export const metadata: Metadata = {
  title: "Sign in | LeeTKOB",
  description: "Sign in to your LeeTKOB account.",
};

export default function LiveSignInPage() {
  return (
    <main className={styles["screen"]} id="main-content">
      <div className={styles["card"]}>
        <span className={`wordmark ${styles["brand"]}`}>
          <span className="brand-mark">
            <Icon name="code" size={22} />
          </span>
          LeeTKOB<span className="brand-period">.</span>
        </span>
        <SignInForm />
      </div>
    </main>
  );
}
