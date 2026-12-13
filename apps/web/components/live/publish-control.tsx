"use client";

import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, Ref } from "react";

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

export function PublishGate({
  gate,
  pending = false,
  confirming = false,
  published = null,
  alreadyPublished = false,
  error = null,
  loading = false,
  readOnly = false,
  onStart,
  onCancel,
  onConfirm,
  startButtonRef,
  cancelButtonRef,
  completedStatusRef,
}: {
  readonly gate?: PublicationGate;
  readonly pending?: boolean;
  readonly confirming?: boolean;
  readonly published?: Publication | null;
  readonly alreadyPublished?: boolean;
  readonly error?: unknown;
  readonly loading?: boolean;
  readonly readOnly?: boolean;
  readonly onStart?: () => void;
  readonly onCancel?: () => void;
  readonly onConfirm?: () => void;
  readonly startButtonRef?: Ref<HTMLButtonElement>;
  readonly cancelButtonRef?: Ref<HTMLButtonElement>;
  readonly completedStatusRef?: Ref<HTMLParagraphElement>;
}) {
  if (loading) {
    return (
      <section className="live-gate live-publish" aria-labelledby={HEADING_ID} data-state="loading">
        <div>
          <h2 id={HEADING_ID}>Publication blocked</h2>
          <p id={EXPLANATION_ID} role="status">
            Publication blocked. The review queue is still loading.
          </p>
        </div>
        {readOnly ? null : (
          <div className="live-publish-actions">
            <button
              className="live-button"
              type="button"
              disabled
              aria-describedby={EXPLANATION_ID}
            >
              Publish lab
            </button>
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

  const cancelOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!pending) onCancel?.();
    }
  };

  const state =
    published !== null || alreadyPublished
      ? "published"
      : error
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
              : error
                ? "Publication not completed"
                : readOnly && gate.publishable
                  ? "Readiness checks complete"
                  : gate.title}
        </h2>
        <p id={EXPLANATION_ID}>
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
      </div>
      {readOnly ? null : (
        <div className="live-publish-actions">
          {published !== null || alreadyPublished ? (
            <p
              ref={completedStatusRef}
              className="live-status live-status--ok"
              role="status"
              tabIndex={-1}
            >
              {alreadyPublished ? "Results have already been released." : "Publication complete"}
            </p>
          ) : confirming && gate.publishable ? (
            <div
              className="live-publish-confirm"
              role="group"
              aria-labelledby="publication-confirm-heading"
              onKeyDown={cancelOnEscape}
            >
              <h3 id="publication-confirm-heading">Confirm publication</h3>
              <p>
                Publishing releases final grades and confirmed deductions to every student in this
                class. It cannot be undone.
              </p>
              <div className="live-publish-confirm-actions">
                <button
                  ref={cancelButtonRef}
                  className="live-button live-button-secondary"
                  type="button"
                  disabled={pending}
                  onClick={onCancel}
                >
                  Cancel
                </button>
                <button
                  className="live-button"
                  type="button"
                  disabled={pending}
                  onClick={onConfirm}
                >
                  {pending ? "Publishing…" : "Publish final grades"}
                </button>
              </div>
              <p className="live-muted">Press Escape to cancel.</p>
            </div>
          ) : (
            <button
              ref={startButtonRef}
              className="live-button"
              type="button"
              disabled={gate.disabled || pending}
              onClick={onStart}
              aria-describedby={EXPLANATION_ID}
            >
              {pending ? "Publishing…" : "Publish lab"}
            </button>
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
  const [published, setPublished] = useState<Publication | null>(null);
  const [alreadyPublished, setAlreadyPublished] = useState(false);
  // A connection/5xx/invalid-response failure is ambiguous: retry that same
  // attempt rather than creating a second irreversible operation.
  const attemptKey = useRef<string | null>(null);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const completedStatusRef = useRef<HTMLParagraphElement>(null);
  const hasOpenedConfirmation = useRef(false);
  const gate = livePublicationGate({
    reviewPending,
    processingPending: processingPending || refreshing || readinessError !== null,
    deadlinePassed,
  });

  useEffect(() => {
    if (published !== null || alreadyPublished) {
      completedStatusRef.current?.focus();
    } else if (confirming) {
      hasOpenedConfirmation.current = true;
      cancelButtonRef.current?.focus();
    } else if (hasOpenedConfirmation.current) {
      hasOpenedConfirmation.current = false;
      startButtonRef.current?.focus();
    }
  }, [confirming, published, alreadyPublished]);

  useEffect(() => {
    if (!gate.publishable) setConfirming(false);
  }, [gate.publishable]);

  async function confirmPublish() {
    if (!gate.publishable || pending || published !== null || alreadyPublished || knownPublished) {
      return;
    }
    if (session.csrfToken === null) {
      setConfirming(false);
      setError(new Error("Sign in again before publishing."));
      return;
    }
    setPending(true);
    setError(null);
    try {
      attemptKey.current ??= crypto.randomUUID();
      const result = await publishLab(labId, session.csrfToken, attemptKey.current);
      setPublished(result);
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
        setConfirming(false);
        await queryClient.invalidateQueries({ queryKey: labAppealsKey(labId, session.cacheScope) });
      } else {
        setError(failure);
      }
      if (failure instanceof ApiProblem && failure.status < 500) {
        attemptKey.current = null;
        setConfirming(false);
        await queryClient.invalidateQueries({ queryKey: ["live", "reviews", labId] });
      }
    } finally {
      setPending(false);
    }
  }

  // Keep the action mounted during refetch failures so a confirmed successful
  // POST cannot be forgotten, but never offer an action from stale readiness.
  if (readinessError !== null && published === null && !alreadyPublished && !knownPublished) {
    return <LiveError error={readinessError} />;
  }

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
      error={knownPublished ? null : error}
      onStart={() => {
        setError(null);
        setConfirming(true);
      }}
      onCancel={() => {
        if (!pending) setConfirming(false);
      }}
      onConfirm={() => void confirmPublish()}
      startButtonRef={startButtonRef}
      cancelButtonRef={cancelButtonRef}
      completedStatusRef={completedStatusRef}
    />
  );
}
