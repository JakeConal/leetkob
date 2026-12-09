import React from "react";

import type { Finding } from "../../lib/live/api";
import { formatDateTime } from "../../lib/live/format";

void React;

export function SavedTaDecision({
  decision,
  deduction,
}: {
  readonly decision: Finding["decision"];
  readonly deduction: number;
}) {
  if (decision === undefined) return null;
  return (
    <section className="live-callout live-saved-decision" aria-label="Saved TA decision">
      <p>
        <strong>{`Saved TA decision: ${decision.verdict}. Confirmed deduction: ${decision.verdict === "violation" ? deduction : 0}.`}</strong>
      </p>
      <p>Reason: {decision.reason}</p>
      {decision.evidence ? (
        <p className="live-muted">
          Cited line {decision.evidence.line}: <code>{decision.evidence.text.trim()}</code>
        </p>
      ) : null}
      {decision.decidedAt ? (
        <p className="live-muted">
          Recorded <time dateTime={decision.decidedAt}>{formatDateTime(decision.decidedAt)}</time>
        </p>
      ) : null}
    </section>
  );
}
