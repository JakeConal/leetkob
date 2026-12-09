"use client";

import { useParams } from "next/navigation";

import { SubmissionScreen } from "../../../../components/live/submission-screen";
import styles from "../../../labs/lab-routes.module.css";

export default function LiveSubmissionPage() {
  const params = useParams<{ submissionId: string }>();
  const submissionId = typeof params.submissionId === "string" ? params.submissionId : "";
  if (submissionId.length === 0) {
    return <p className="live-muted">This submission address is not valid.</p>;
  }
  return (
    <div className={styles["labRoute"]}>
      <SubmissionScreen submissionId={submissionId} />
    </div>
  );
}
