import type { Metadata } from "next";
import Link from "next/link";

import { AppShell } from "../../../components/app-shell";
import { Icon } from "../../../components/icon";
import { assignedTAccessToLab } from "../../../lib/review-server";
import { LabWorkspace } from "./lab-workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Lab workspace | LeeTKOB",
  description: "Read the problem, write your C++17 solution, and review test verdicts.",
};

export default async function LabPage({
  params,
}: Readonly<{ params: Promise<{ labId: string }> }>) {
  const { labId } = await params;
  const canReview = await assignedTAccessToLab(labId);
  return (
    <AppShell wide>
      <h1 className="sr-only">Lab workspace</h1>
      <div className="lab-workspace-toolbar">
        <div>
          <Link href="/">
            <Icon name="labs" size={17} />
            Your labs
          </Link>
          <Icon name="chevron" size={14} />
          <span>Lab workspace</span>
        </div>
        {canReview ? (
          <Link className="secondary-action" href={`/labs/${encodeURIComponent(labId)}/reviews`}>
            Open review queue
            <Icon name="arrow" size={16} />
          </Link>
        ) : (
          <span className="workspace-language">C++17</span>
        )}
      </div>
      <LabWorkspace labId={labId} />
    </AppShell>
  );
}
