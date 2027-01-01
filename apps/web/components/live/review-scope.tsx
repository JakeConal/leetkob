import { Feedback } from "../ui/feedback";
import React from "react";

import type { Finding } from "../../lib/live/api";

void React;

// The server owns the sample. A page can contain any number of selected passes.
export function reviewScope(items: readonly Finding[], includeOptional: boolean) {
  const required = items.filter((item) => item.requiredReview);
  return {
    visible: includeOptional ? items : required,
    required: required.length,
    pending: required.filter((item) => !item.decision).length,
    passes: items.filter((item) => item.checkerVerdict === "pass").length,
    sampled: required.filter((item) => item.checkerVerdict === "pass").length,
  };
}

export function ReviewSummary({
  scope,
  hasMore,
  reviewPending,
}: {
  readonly scope: ReturnType<typeof reviewScope>;
  readonly hasMore: boolean;
  readonly reviewPending: number;
}) {
  return (
    <>
      <dl className="live-review-summary" aria-label="Review counts for loaded findings">
        <div>
          <dt>Required reviews loaded</dt>
          <dd>{scope.required}</dd>
        </div>
        <div>
          <dt>Awaiting decision on loaded pages</dt>
          <dd>{scope.pending}</dd>
        </div>
        <div>
          <dt>Sampled passes on loaded pages</dt>
          <dd>
            {scope.sampled} of {scope.passes}
          </dd>
        </div>
      </dl>
      <p className="live-muted">
        The server selects 10% of passes across the lab at random, rounded up. Every violation and
        unsure verdict requires review.
      </p>
      {reviewPending > scope.pending ? (
        <Feedback tone="info" announce="polite">
          {hasMore
            ? "More reviews are pending. Load more to find them."
            : "The queue changed. Refresh reviews to see the remaining items."}
        </Feedback>
      ) : null}
    </>
  );
}
