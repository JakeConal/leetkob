"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { ProblemAlert } from "../../../../components/problem-alert";
import { ApiError, summarizeError, type ApiErrorSummary } from "../../../../lib/api-client";
import { formatLocalTimestamp } from "../../../../lib/format";
import {
  cacheProtected,
  getLastEndReason,
  getSession,
  readProtected,
  subscribeProtectedState,
  type SessionEndReason,
} from "../../../../lib/protected-state";
import {
  currentFindingRevision,
  fetchReviewQueue,
  publicationCheck,
  staleRevisionMessage,
  submissionMarks,
  unsureCauseLabel,
  type ReviewFinding,
  type ReviewQueue,
  type StaleRevisionConflict,
  type SubmissionMark,
} from "../../../../lib/review";
import { AccountChangedError, fetchCurrentUser } from "../../../../lib/session-client";
import { DecisionForm } from "./decision-form";

type ViewState =
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly ownerId: string;
      readonly queue: ReviewQueue;
      readonly notice: string | null;
    }
  | { readonly status: "error"; readonly problem: ApiErrorSummary };

function signedOutMessage(reason: SessionEndReason | null): string {
  if (reason === "account-change") {
    return "The account signed in on this browser changed. Protected review data was cleared.";
  }
  if (reason === "authentication-required") {
    return "The session expired or was revoked. Sign in again to read the review queue.";
  }
  if (reason === "logout") {
    return "You signed out. Protected review data was cleared.";
  }
  return "The CSRF proof is kept in memory only. Sign in again to load the review queue.";
}

function mergeFinding(queue: ReviewQueue, updated: ReviewFinding): ReviewQueue {
  return {
    ...queue,
    items: queue.items.map((finding) => (finding.id === updated.id ? updated : finding)),
  };
}

export function ReviewQueuePanel({ labId }: Readonly<{ labId: string }>) {
  const session = useSyncExternalStore(subscribeProtectedState, getSession, () => null);
  const sessionUserId = session?.user.id ?? null;
  const sessionCsrfToken = session?.csrfToken ?? null;
  const sessionRole = session?.user.role ?? null;
  const [view, setView] = useState<ViewState>({ status: "loading" });
  const [signedOutReason, setSignedOutReason] = useState<SessionEndReason | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [conflict, setConflict] = useState<StaleRevisionConflict | null>(null);
  const [morePending, setMorePending] = useState(false);

  const cacheKey = `review-queue:${labId}`;

  useEffect(() => {
    if (sessionUserId === null || sessionCsrfToken === null || sessionRole === null) {
      setSignedOutReason(getLastEndReason());
      return;
    }
    if (sessionRole !== "ta") {
      return;
    }

    const cached = readProtected<ReviewQueue>(cacheKey);
    if (cached !== null) {
      setView({
        status: "ready",
        ownerId: sessionUserId,
        queue: cached,
        notice: "Showing cached review data while refreshing.",
      });
    } else {
      setView({ status: "loading" });
    }

    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        // Reconcile the in-memory account with the cookie's server identity
        // before reading protected data, so a different sign-in in another
        // tab cannot paint this account's queue for the previous owner.
        const current = await fetchCurrentUser();
        if (!active || current.user.id !== sessionUserId) return;
        const queue = await fetchReviewQueue(labId, { signal: controller.signal });
        if (!active) return;
        cacheProtected(cacheKey, queue);
        setView({ status: "ready", ownerId: sessionUserId, queue, notice: null });
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        if (error instanceof AccountChangedError) {
          setSignedOutReason("account-change");
          return;
        }
        if (error instanceof ApiError && error.status === 401) return;
        const problem = summarizeError(error);
        if (cached !== null) {
          setView({
            status: "ready",
            ownerId: sessionUserId,
            queue: cached,
            notice: `Refresh failed: ${problem.detail}`,
          });
        } else {
          setView({ status: "error", problem });
        }
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [cacheKey, labId, sessionCsrfToken, sessionUserId, sessionRole, reloadKey]);

  function handleDecided(updated: ReviewFinding): void {
    setConflict(null);
    const cached = readProtected<ReviewQueue>(cacheKey);
    if (cached !== null) {
      cacheProtected(cacheKey, mergeFinding(cached, updated));
    }
    setView((current) =>
      current.status === "ready"
        ? {
            ...current,
            queue: mergeFinding(current.queue, updated),
            notice: `Decision saved at revision ${currentFindingRevision(updated)}. Refreshing obligations.`,
          }
        : current,
    );
    setReloadKey((key) => key + 1);
  }

  function handleStale(next: StaleRevisionConflict): void {
    setConflict(next);
    setReloadKey((key) => key + 1);
  }

  async function handleLoadMore(): Promise<void> {
    if (view.status !== "ready" || view.queue.nextCursor === null) return;
    setMorePending(true);
    try {
      const page = await fetchReviewQueue(labId, { cursor: view.queue.nextCursor });
      const merged: ReviewQueue = {
        ...view.queue,
        items: [...view.queue.items, ...page.items],
        nextCursor: page.nextCursor,
        processingPending: page.processingPending,
        reviewPending: page.reviewPending,
      };
      cacheProtected(cacheKey, merged);
      setView({ status: "ready", ownerId: view.ownerId, queue: merged, notice: null });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      setView({
        status: "ready",
        ownerId: view.ownerId,
        queue: view.queue,
        notice: `Could not load more findings: ${summarizeError(error).detail}`,
      });
    } finally {
      setMorePending(false);
    }
  }

  if (session === null) {
    return (
      <section className="panel" aria-labelledby="signed-out-heading">
        <div className="panel-heading">
          <h2 id="signed-out-heading">Signed out</h2>
          <p>{signedOutMessage(signedOutReason)}</p>
        </div>
        <div className="actions">
          <Link className="primary-action" href="/sign-in">
            Sign in
          </Link>
        </div>
      </section>
    );
  }

  if (session.user.role !== "ta") {
    return (
      <section className="panel" aria-labelledby="role-heading">
        <div className="panel-heading">
          <h2 id="role-heading">Assigned-TA access required</h2>
          <p>
            Signed in as {session.user.displayName} ({session.user.role}). Students never receive
            source, checker evidence, deductions or review decisions, and the API conceals another
            class&apos;s queue as a not-found response.
          </p>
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
    );
  }

  if (view.status === "loading" || (view.status === "ready" && view.ownerId !== session.user.id)) {
    return (
      <section className="panel" aria-labelledby="loading-heading">
        <div className="panel-heading">
          <h2 id="loading-heading">Loading review queue</h2>
          <p role="status">Reading the assigned-TA queue and its processing state…</p>
        </div>
      </section>
    );
  }

  if (view.status === "error") {
    return (
      <section className="panel" aria-labelledby="error-heading">
        <div className="panel-heading">
          <h2 id="error-heading">Review queue unavailable</h2>
        </div>
        <ProblemAlert problem={view.problem} />
        <div className="actions">
          <button
            className="secondary-action"
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Retry
          </button>
          <Link className="inline-action" href={`/labs/${encodeURIComponent(labId)}`}>
            Back to lab
          </Link>
        </div>
      </section>
    );
  }

  const queue = view.queue;
  const publication = publicationCheck(queue);

  return (
    <>
      {conflict === null ? null : (
        <section className="panel" aria-labelledby="conflict-heading">
          <div className="panel-heading">
            <p className="panel-label panel-label--accent">Revision conflict</p>
            <h2 id="conflict-heading">This finding changed</h2>
            <p role="alert">{staleRevisionMessage(conflict)}</p>
          </div>
          <p className="problem-meta">
            <span>Expected revision {conflict.expectedRevision}</span>
            <span>Current revision {conflict.currentRevision}</span>
          </p>
          <div className="actions">
            <button className="secondary-action" type="button" onClick={() => setConflict(null)}>
              Dismiss conflict
            </button>
          </div>
        </section>
      )}

      <section className="panel" aria-labelledby="queue-status-heading">
        <div className="panel-heading">
          <p className="panel-label">Live queue</p>
          <h2 id="queue-status-heading">Review obligations</h2>
          <p role="status">{publication.summary}</p>
        </div>

        <dl className="lab-facts">
          <div>
            <dt>Processing</dt>
            <dd>{queue.processingPending ? "Incomplete" : "Complete"}</dd>
          </div>
          <div>
            <dt>Pending reviews</dt>
            <dd>{queue.reviewPending}</dd>
          </div>
          <div>
            <dt>Findings on this page</dt>
            <dd>{queue.items.length}</dd>
          </div>
          <div>
            <dt>Production publication</dt>
            <dd>Unavailable</dd>
          </div>
        </dl>

        <div className="actions">
          <button
            className="primary-action"
            type="button"
            disabled={!publication.publishEnabled}
            aria-describedby="publish-hint"
          >
            Publish marks (unavailable)
          </button>
        </div>
        <p className="field-hint" id="publish-hint">
          PA#3 leaves production mark publication unavailable, even when processing completes and
          every review resolves. This screen never enables it.
        </p>

        {view.notice === null ? null : (
          <p className="status-line" role="status">
            {view.notice}
          </p>
        )}
      </section>

      <MarkingSummary marks={submissionMarks(queue.items)} />

      {queue.items.length === 0 ? (
        <section className="panel" aria-labelledby="empty-heading">
          <div className="panel-heading">
            <h2 id="empty-heading">No findings on this page</h2>
            <p>
              {queue.processingPending
                ? "Processing is still incomplete, so the final queue is not available yet. Refresh after judging and checking finish."
                : "No current finding requires review in this queue."}
            </p>
          </div>
          <div className="actions">
            <button
              className="secondary-action"
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Refresh queue
            </button>
          </div>
        </section>
      ) : (
        <div className="sample-list">
          {queue.items.map((finding, index) => (
            <FindingCard
              key={finding.id}
              labId={labId}
              finding={finding}
              index={index}
              csrfToken={session.csrfToken}
              onDecided={handleDecided}
              onStale={handleStale}
            />
          ))}
        </div>
      )}

      {queue.nextCursor === null ? null : (
        <section className="panel" aria-labelledby="more-heading">
          <div className="panel-heading">
            <h2 id="more-heading">More findings</h2>
            <p>The queue is paginated; this page keeps the documented order.</p>
          </div>
          <div className="actions">
            <button
              className="secondary-action"
              type="button"
              onClick={() => void handleLoadMore()}
              disabled={morePending}
            >
              {morePending ? "Loading…" : "Load more findings"}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

function MarkingSummary({ marks }: Readonly<{ marks: readonly SubmissionMark[] }>) {
  if (marks.length === 0) return null;
  return (
    <section className="panel marking-summary" aria-labelledby="marking-summary-heading">
      <div className="panel-heading">
        <p className="panel-label">Calculated marks</p>
        <h2 id="marking-summary-heading">Assignment marks</h2>
        <p>
          Calculated as 10.00 minus the deductions confirmed by your review decisions. A mark with
          pending reviews is provisional. Nothing here is published.
        </p>
      </div>
      <div
        className="table-region"
        role="region"
        aria-labelledby="marking-summary-heading"
        tabIndex={0}
      >
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Submission</th>
              <th scope="col">Findings</th>
              <th scope="col">Confirmed violations</th>
              <th scope="col">Pending review</th>
              <th scope="col">Deduction</th>
              <th scope="col">Mark</th>
            </tr>
          </thead>
          <tbody>
            {marks.map((mark) => (
              <tr key={mark.submissionId}>
                <td>
                  <a className="inline-action" href={`#finding-${mark.firstFindingId}-heading`}>
                    {mark.submissionId}
                  </a>
                </td>
                <td>{mark.findings}</td>
                <td>{mark.confirmedViolations}</td>
                <td>{mark.pending === 0 ? "None" : `${mark.pending} required`}</td>
                <td>{mark.deduction.toFixed(2)}</td>
                <td>
                  <strong>{mark.mark}</strong>
                  {mark.pending === 0 ? null : <small className="field-hint"> provisional</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="field-hint marking-summary-note">
        Mark calculation: 10.00 − confirmed deductions, clamped at 0.00. Publication is unavailable
        in this version.
      </p>
    </section>
  );
}

function FindingCard({
  labId,
  finding,
  index,
  csrfToken,
  onDecided,
  onStale,
}: Readonly<{
  labId: string;
  finding: ReviewFinding;
  index: number;
  csrfToken: string;
  onDecided: (finding: ReviewFinding) => void;
  onStale: (conflict: StaleRevisionConflict) => void;
}>) {
  const headingId = `finding-${finding.id}-heading`;
  const evidenceId = `finding-${finding.id}-evidence`;
  const revision = currentFindingRevision(finding);
  const status = finding.decision
    ? "Resolved"
    : finding.requiredReview
      ? "Required review"
      : "Sampled pass";

  return (
    <article className="sample-test" aria-labelledby={headingId}>
      <p className="panel-label">
        Finding {index + 1} · {status}
      </p>
      <h2 id={headingId}>
        Submission {finding.submissionId} · Constraint {finding.constraintId}
      </h2>

      <dl className="lab-facts">
        <div>
          <dt>Constraint revision</dt>
          <dd>{finding.constraintRevision}</dd>
        </div>
        <div>
          <dt>Checker verdict</dt>
          <dd>{finding.checkerVerdict}</dd>
        </div>
        {finding.checkerVerdict === "unsure" ? (
          <div>
            <dt>Unsure cause</dt>
            <dd>
              {finding.unsureCause === undefined
                ? "Not recorded"
                : `${unsureCauseLabel(finding.unsureCause)} (${finding.unsureCause})`}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>TA deduction</dt>
          <dd>{finding.deduction}</dd>
        </div>
        <div>
          <dt>Review status</dt>
          <dd>{finding.decision ? "Resolved" : finding.requiredReview ? "Required" : "Sampled"}</dd>
        </div>
        <div>
          <dt>Finding revision</dt>
          <dd>{revision}</dd>
        </div>
      </dl>

      {finding.checkerVerdict !== "unsure" ? null : (
        <p className="status-line">
          The checker was unsure. No deduction is confirmed without an explicit decision.
        </p>
      )}

      <section className="prose-block" aria-labelledby={evidenceId}>
        <h3 id={evidenceId}>Checker evidence</h3>
        {finding.evidence.length === 0 ? (
          <p>No evidence lines were recorded. Inspect the original source below.</p>
        ) : (
          <ol className="check-list">
            {finding.evidence.map((evidence) => (
              <li className="check-row" key={`${evidence.line}-${evidence.text}`}>
                <span className="status-mark" aria-hidden="true" />
                <span>
                  <strong>Line {evidence.line}</strong>
                  <small className="field-hint">
                    <code>{evidence.text}</code>
                  </small>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <details>
        <summary>Original source (assigned TA only)</summary>
        <pre
          className="code-block"
          tabIndex={0}
          role="region"
          aria-label={`Original source for submission ${finding.submissionId}, constraint ${finding.constraintId}`}
        >
          {finding.source}
        </pre>
      </details>

      {finding.decision === undefined ? null : (
        <section className="prose-block" aria-labelledby={`finding-${finding.id}-decision`}>
          <h3 id={`finding-${finding.id}-decision`}>Recorded decision</h3>
          <p>
            <strong>{finding.decision.verdict}</strong> · revision {finding.decision.revision} ·
            decided by {finding.decision.decidedBy} at{" "}
            {formatLocalTimestamp(finding.decision.decidedAt)}
          </p>
          <p>Reason: {finding.decision.reason}</p>
          {finding.decision.evidence === undefined ? null : (
            <p>
              Evidence line {finding.decision.evidence.line}:{" "}
              <code>{finding.decision.evidence.text}</code>
            </p>
          )}
        </section>
      )}

      {finding.decision === undefined ? (
        <DecisionForm
          key={`${finding.id}:${revision}`}
          labId={labId}
          finding={finding}
          csrfToken={csrfToken}
          onDecided={onDecided}
          onStale={onStale}
        />
      ) : (
        <details className="decision-revision">
          <summary>Change decision</summary>
          <DecisionForm
            key={`${finding.id}:${revision}`}
            labId={labId}
            finding={finding}
            csrfToken={csrfToken}
            onDecided={onDecided}
            onStale={onStale}
            mode="revision"
          />
        </details>
      )}
    </article>
  );
}
