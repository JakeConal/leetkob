import type { Metadata } from "next";

import { AppShell } from "../../components/app-shell";
import { MarkingOverview } from "./marking-overview";

export const metadata: Metadata = {
  title: "Mark assignments | LeeTKOB",
  description: "Review student work and calculate assignment marks from TA-confirmed deductions.",
};

export default function PublicationPage() {
  return (
    <AppShell
      rail={
        <section className="rail-block" aria-labelledby="marking-rules-heading">
          <p className="rail-index" aria-hidden="true">
            02
          </p>
          <h2 id="marking-rules-heading">How marks work</h2>
          <div className="check-list">
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Review the evidence</strong>
                <small>
                  Open the assigned lab and inspect each finding&apos;s source and evidence.
                </small>
              </span>
            </div>
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Decide every required review</strong>
                <small>
                  Each violation applies the TA-configured deduction. Unsure has no default.
                </small>
              </span>
            </div>
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>The mark follows the decisions</strong>
                <small>Marks are calculated from confirmed deductions, not typed by hand.</small>
              </span>
            </div>
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Publication stays separate</strong>
                <small>Recording reviews never publishes marks in this version.</small>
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
          <h1 id="page-heading">Mark assignments</h1>
          <p>
            Review each finding, record a deliberate TA decision, and see the mark calculated from
            the confirmed deductions. Result publication remains unavailable in this version.
          </p>
        </div>
      </section>

      <MarkingOverview />
    </AppShell>
  );
}
