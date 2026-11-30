"use client";

import { useParams } from "next/navigation";

import { PublishedResult } from "../../../../../components/live/published-result";

export default function LivePublishedResultPage() {
  const params = useParams<{ labId: string }>();
  const labId = typeof params.labId === "string" ? params.labId : "";
  if (labId.length === 0) return <p className="live-muted">This lab address is not valid.</p>;
  return <PublishedResult labId={labId} />;
}
