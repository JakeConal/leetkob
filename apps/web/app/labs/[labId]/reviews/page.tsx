import type { Metadata } from "next";
import Link from "next/link";

import { AppShell } from "../../../../components/app-shell";
import { ReviewQueuePanel } from "./review-queue";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Review queue | LeeTKOB",
  description: "Assigned-TA evidence review with deliberate revision-bound decisions.",
  robots: { index: false, follow: false },
};

export default async function LabReviewsPage({
  params,
}: Readonly<{ params: Promise<{ labId: string }> }>) {
  const { labId } = await params;

  return (
    <AppShell
      rail={
        <section className="rail-block" aria-labelledby="review-rules-heading">
          <p className="rail-index" aria-hidden="true">
            02
          </p>
          <h2 id="review-rules-heading">Review rules</h2>
          <div className="check-list">
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Assigned TA only</strong>
                <small>
                  The API re-checks current membership; another class&apos;s queue is a concealed
                  404.
                </small>
              </span>
            </div>
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Evidence stays private</strong>
                <small>
                  Source, checker verdicts and deductions never enter a student response or screen.
                </small>
              </span>
            </div>
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Explicit decisions</strong>
                <small>
                  Unsure has no default. A violation cites an original source line and the current
                  finding revision.
                </small>
              </span>
            </div>
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>No automatic publication</strong>
                <small>
                  Decisions never publish marks in this checkpoint, even after every review
                  resolves.
                </small>
              </span>
            </div>
          </div>
        </section>
      }
    >
      <section className="intro" aria-labelledby="page-heading">
        <div className="section-index" aria-hidden="true">
          01
        </div>
        <div>
          <h1 id="page-heading">Review queue</h1>
          <p>
            Inspect each current finding&apos;s source, constraint and evidence, then record a
            deliberate pass or violation decision against the revision you reviewed.
          </p>
        </div>
      </section>

      <ReviewQueuePanel labId={labId} />

      <section className="panel" aria-labelledby="back-heading">
        <div className="panel-heading">
          <h2 id="back-heading">Lab</h2>
          <p>The queue is private to the assigned TA; the lab view stays student-safe.</p>
        </div>
        <div className="actions">
          <Link className="inline-action" href={`/labs/${encodeURIComponent(labId)}`}>
            Back to lab
          </Link>
          <Link className="inline-action" href="/classes">
            Back to classes
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
