"use client";

import { useParams } from "next/navigation";

import { ClassInvitations } from "../../../../../components/live/onboarding";
import styles from "../../../../../components/live/class-enrollment.module.css";

export default function ClassInvitationsPage() {
  const params = useParams<{ classId: string }>();
  const classId = typeof params.classId === "string" ? params.classId : "";
  if (classId.length === 0) return <p className="live-muted">This class address is not valid.</p>;
  return (
    <div className={styles["management"]}>
      <ClassInvitations classId={classId} />
    </div>
  );
}
