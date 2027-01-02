import type { Metadata } from "next";

import { OperationsDashboard } from "../../../components/live/operations-dashboard";
import styles from "../../../components/live/operations.module.css";

export const metadata: Metadata = {
  title: "Operations | LeeTKOB",
  description: "Read-only monitoring for LeeTKOB submissions, queues and model usage.",
  robots: { index: false, follow: false },
};

export default function OperationsPage() {
  return (
    <div className={`live-page ${styles["page"]}`}>
      <header className={`live-page-head ${styles["pageHeader"]}`}>
        <h1>Operations</h1>
        <span className={styles["accessLabel"]}>Read-only monitoring</span>
      </header>
      <OperationsDashboard />
    </div>
  );
}
