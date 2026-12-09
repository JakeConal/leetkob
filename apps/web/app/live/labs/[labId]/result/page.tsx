"use client";

import { useParams } from "next/navigation";

import { PublishedResult } from "../../../../../components/live/published-result";
import styles from "../../../../labs/lab-routes.module.css";

export default function LivePublishedResultPage() {
  const params = useParams<{ labId: string }>();
  const labId = typeof params.labId === "string" ? params.labId : "";
  if (labId.length === 0) return <p className="live-muted">This lab address is not valid.</p>;
  return (
    <div className={styles["labRoute"]}>
      <PublishedResult labId={labId} />
    </div>
  );
}
