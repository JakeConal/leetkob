"use client";

import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useRef, useState } from "react";
import { ActionButton } from "../ui/actions";
import { Feedback } from "../ui/feedback";
import { InlineConfirmation } from "../ui/inline-confirmation";

import { ApiProblem, publishLab } from "../../lib/live/api";
import type { Publication } from "../../lib/live/api";
import { labAppealsKey } from "../../lib/live/appeals";
import { formatDateTime } from "../../lib/live/format";
import { livePublicationGate } from "../../lib/live/view-rules";
import type { PublicationGate } from "../../lib/live/view-rules";
import { LiveError } from "./live-status";
import { useLiveSession } from "./live-shell";
import { useLabAppeals } from "./use-lab-appeals";

void React;

const HEADING_ID = "publication-heading";
const EXPLANATION_ID = "publication-explanation";

function PublicationOutcomeNotice() {
  return (
    <Feedback tone="warning" announce="polite">
      <strong>Publication not confirmed.</strong> The publication outcome is unknown. Checking again
      or retrying the same publication request will not start a new attempt.
    </Feedback>
  );
}

export function PublishGate({
  gate,
  pending = false,
  confirming = false,
  published = null,
  alreadyPublished = false,
  error = null,
  outcomeUnknown = false,
  readinessUnavailable = false,
  loading = false,
  readOnly = false,
  onStart,
  onCancel,
  onConfirm,
}: {
  readonly gate?: PublicationGate;
  readonly pending?: boolean;
  readonly confirming?: boolean;
  readonly published?: Publication | null;
  readonly alreadyPublished?: boolean;
  readonly error?: unknown;
  readonly outcomeUnknown?: boolean;
  readonly readinessUnavailable?: boolean;
  readonly loading?: boolean;
  readonly readOnly?: boolean;
  readonly onStart?: () => void;
  readonly onCancel?: () => void;
  readonly onConfirm?: () => void;
}) {
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const completedStatusRef = useRef<HTMLParagraphElement>(null);
  const explanationRef = useRef<HTMLParagraphElement>(null);
  const opened = useRef(false);
  const completed = published !== null || alreadyPublished;
  const showConfirmation =
    !readOnly && !loading && !readinessUnavailable && !completed && confirming && gate?.publishable;

  useEffect(() => {
    if (showConfirmation) {
      opened.current = true;
    } else if (opened.current) {
      if (completed) {
        completedStatusRef.current?.focus();
        opened.current = false;
      } else if (loading || readinessUnavailable || pending || gate?.disabled || readOnly) {
        // Readiness can change while confirmation is open. Never attempt to
        // focus a disabled Publish button, or imply that the request succeeded.
        explanationRef.current?.focus();
        if (!pending && !loading) opened.current = false;
      } else {
        startButtonRef.current?.focus();
        opened.current = false;
      }
    }
  }, [
    showConfirmation,
    completed,
    loading,
    readinessUnavailable,
    pending,
    gate?.disabled,
    readOnly,
  ]);

  if (loading || readinessUnavailable) {
    return (
      <section
        className="live-gate live-publish"
        aria-labelledby={HEADING_ID}
        data-state={readinessUnavailable ? "error" : "loading"}
      >
        <div>
          <h2 id={HEADING_ID}>Publication blocked</h2>
          <p
            id={EXPLANATION_ID}
            ref={explanationRef}
            className="lk-confirmation-return"
            tabIndex={-1}
            role="status"
          >
            {readinessUnavailable
              ? "Publication blocked. The latest readiness checks could not be verified."
              : "Publication blocked. The review queue is still loading."}
          </p>
          {readinessUnavailable && error ? <LiveError error={error} /> : null}
          {outcomeUnknown && !completed ? <PublicationOutcomeNotice /> : null}
        </div>
        {readOnly || readinessUnavailable ? null : (
          <div className="live-publish-actions">
            <ActionButton disabled aria-describedby={EXPLANATION_ID}>
              Publish lab
            </ActionButton>
          </div>
        )}
      </section>
    );
  }
  if (gate === undefined) return null;

  const deadline =
    gate.deadlinePassed === null
      ? "Submission deadline has not been loaded."
      : gate.deadlinePassed
        ? "Submission deadline has passed."
        : "Submission deadline has not passed.";

  const state =
    published !== null || alreadyPublished
      ? "published"
      : error || outcomeUnknown
        ? "error"
        : gate.publishable
          ? "ready"
          : "blocked";
  return (
    <section className="live-gate live-publish" aria-labelledby={HEADING_ID} data-state={state}>
      <div>
        <h2 id={HEADING_ID}>
          {alreadyPublished
            ? "Already published"
            : published !== null
              ? "Published"
              : error || outcomeUnknown
                ? "Publication not completed"
                : readOnly && gate.publishable
                  ? "Readiness checks complete"
                  : gate.title}
        </h2>
        <p
          id={EXPLANATION_ID}
          ref={explanationRef}
          className="lk-confirmation-return"
          tabIndex={-1}
        >
          {alreadyPublished
            ? "The server confirms this lab already has a final publication snapshot. It cannot be published again."
            : published !== null
              ? `Published ${formatDateTime(published.publishedAt)}. Final grades and confirmed deductions are now visible to students in this class.`
              : readOnly && gate.publishable
                ? "The deadline, processing and required-review checks are complete. This does not indicate whether results have already been published; only the assigned TA can publish."
                : gate.explanation}
        </p>
        <ul className="live-gate-facts" aria-label="Publication checks">
          <li data-ok={gate.deadlinePassed === null ? undefined : String(gate.deadlinePassed)}>
            <strong>Deadline</strong>
            <span>{deadline}</span>
          </li>
          <li data-ok={String(!gate.processingPending)}>
            <strong>Processing</strong>
            <span>
              {gate.processingPending ? "Processing incomplete." : "Processing complete."}
            </span>
          </li>
          <li data-ok={String(gate.reviewPending === 0)}>
            <strong>Required reviews</strong>
            <span>Pending reviews: {gate.reviewPending}</span>
          </li>
        </ul>
        {error ? <LiveError error={error} /> : null}
        {outcomeUnknown && !completed ? <PublicationOutcomeNotice /> : null}
      </div>
      {readOnly ? null : (
        <div className="live-publish-actions">
          {published !== null || alreadyPublished ? (
            <Feedback ref={completedStatusRef} tone="success" announce="polite" tabIndex={-1}>
              {alreadyPublished ? "Results have already been released." : "Publication complete"}
            </Feedback>
          ) : showConfirmation ? (
            <InlineConfirmation
              title="Confirm publication"
              pending={pending}
              confirmLabel="Publish final grades"
              pendingLabel="Publishing…"
              onCancel={onCancel}
              onConfirm={onConfirm}
            >
              Publishing releases final grades and confirmed deductions to every student in this
              class. It cannot be undone.
            </InlineConfirmation>
          ) : (
            <ActionButton
              ref={startButtonRef}
              disabled={gate.disabled}
              pending={pending}
              onClick={onStart}
              aria-describedby={EXPLANATION_ID}
            >
              {pending ? "Publishing…" : "Publish lab"}
            </ActionButton>
          )}
        </div>
      )}
    </section>
  );
}

export function PublishControl(
  props:
    | { readonly loading: true }
    | {
        readonly labId: string;
        readonly reviewPending: number;
        readonly processingPending: boolean;
        readonly deadlinePassed: boolean | null;
        readonly refreshing?: boolean;
        readonly readinessError?: unknown;
      },
) {
  if ("loading" in props) return <PublishGate loading />;
  return <PublishAction {...props} />;
}

function PublishAction({
  labId,
  reviewPending,
  processingPending,
  deadlinePassed,
  refreshing = false,
  readinessError = null,
}: {
  readonly labId: string;
  readonly reviewPending: number;
  readonly processingPending: boolean;
  readonly deadlinePassed: boolean | null;
  readonly refreshing?: boolean;
  readonly readinessError?: unknown;
}) {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const publicationCheck = useLabAppeals(labId);
  const knownPublished = publicationCheck.data !== undefined;
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [outcomeUnknown, setOutcomeUnknown] = useState(false);
  const [published, setPublished] = useState<Publication | null>(null);
  const [alreadyPublished, setAlreadyPublished] = useState(false);
  // A connection/5xx/invalid-response failure is ambiguous: retry that same
  // attempt rather than creating a second irreversible operation.
  const attemptKey = useRef<string | null>(null);
  const inFlight = useRef(false);
  const gate = livePublicationGate({
    reviewPending,
    processingPending: processingPending || refreshing || readinessError !== null,
    deadlinePassed,
  });

  useEffect(() => {
    if (!gate.publishable) setConfirming(false);
  }, [gate.publishable]);

  async function confirmPublish() {
    if (
      !confirming ||
      !gate.publishable ||
      inFlight.current ||
      pending ||
      published !== null ||
      alreadyPublished ||
      knownPublished
    ) {
      return;
    }
    if (session.csrfToken === null) {
      setConfirming(false);
      setError(new Error("Sign in again before publishing."));
      return;
    }
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      attemptKey.current ??= crypto.randomUUID();
      const result = await publishLab(labId, session.csrfToken, attemptKey.current);
      setPublished(result);
      setOutcomeUnknown(false);
      setConfirming(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["live", "reviews", labId] }),
        queryClient.invalidateQueries({ queryKey: ["live", "lab", labId] }),
        queryClient.invalidateQueries({ queryKey: labAppealsKey(labId, session.cacheScope) }),
      ]);
    } catch (failure) {
      if (
        failure instanceof ApiProblem &&
        failure.status === 409 &&
        failure.problem.type.endsWith("/lab-already-published")
      ) {
        setAlreadyPublished(true);
        setOutcomeUnknown(false);
        setConfirming(false);
        await queryClient.invalidateQueries({ queryKey: labAppealsKey(labId, session.cacheScope) });
      } else {
        setError(failure);
        setOutcomeUnknown(!(failure instanceof ApiProblem && failure.status < 500));
      }
      if (failure instanceof ApiProblem && failure.status < 500) {
        attemptKey.current = null;
        setConfirming(false);
        await queryClient.invalidateQueries({ queryKey: ["live", "reviews", labId] });
      }
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  // Keep the action mounted during refetch failures so a confirmed successful
  // POST cannot be forgotten, but never offer an action from stale readiness.
  return (
    <PublishGate
      gate={gate}
      pending={pending}
      confirming={confirming}
      published={published}
      alreadyPublished={published === null && (alreadyPublished || knownPublished)}
      loading={
        (refreshing || publicationCheck.isPending) &&
        published === null &&
        !alreadyPublished &&
        !knownPublished
      }
      outcomeUnknown={outcomeUnknown && !knownPublished}
      readinessUnavailable={
        readinessError !== null && published === null && !alreadyPublished && !knownPublished
      }
      error={
        knownPublished || published !== null || alreadyPublished ? null : (readinessError ?? error)
      }
      onStart={() => {
        setError(null);
        setConfirming(true);
      }}
      onCancel={() => {
        if (!pending) setConfirming(false);
      }}
      onConfirm={() => void confirmPublish()}
    />
  );
}
