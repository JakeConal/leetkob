"use client";

import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, Ref } from "react";

import { publishLab } from "../../lib/live/api";
import type { Publication } from "../../lib/live/api";
import { formatDateTime } from "../../lib/live/format";
import { livePublicationGate } from "../../lib/live/view-rules";
import type { PublicationGate } from "../../lib/live/view-rules";
import { LiveError } from "./live-status";
import { useLiveSession } from "./live-shell";

void React;

const HEADING_ID = "publication-heading";
const EXPLANATION_ID = "publication-explanation";

export function PublishGate({
  gate,
  pending = false,
  confirming = false,
  published = null,
  error = null,
  loading = false,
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
  readonly error?: unknown;
  readonly loading?: boolean;
  readonly onStart?: () => void;
  readonly onCancel?: () => void;
  readonly onConfirm?: () => void;
  readonly startButtonRef?: Ref<HTMLButtonElement>;
  readonly cancelButtonRef?: Ref<HTMLButtonElement>;
  readonly completedStatusRef?: Ref<HTMLParagraphElement>;
}) {
  if (loading) {
    return (
      <section className="live-gate live-publish" aria-labelledby={HEADING_ID}>
        <div>
          <h2 id={HEADING_ID}>Publication blocked</h2>
          <p id={EXPLANATION_ID}>Publication blocked. The review queue is still loading.</p>
        </div>
        <div className="live-publish-actions">
          <button className="live-button" type="button" disabled aria-describedby={EXPLANATION_ID}>
            Publish lab
          </button>
        </div>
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
    published !== null ? "published" : error ? "error" : gate.publishable ? "ready" : "blocked";
  return (
    <section className="live-gate live-publish" aria-labelledby={HEADING_ID} data-state={state}>
      <div>
        <h2 id={HEADING_ID}>
          {published !== null ? "Published" : error ? "Publication not completed" : gate.title}
        </h2>
        <p id={EXPLANATION_ID}>
          {published !== null
            ? `Published ${formatDateTime(published.publishedAt)}. Final grades and confirmed deductions are now visible to students in this class.`
            : gate.explanation}
        </p>
        <ul className="live-gate-facts">
          <li data-ok={gate.deadlinePassed === null ? undefined : String(gate.deadlinePassed)}>
            {deadline}
          </li>
          <li data-ok={String(!gate.processingPending)}>
            {gate.processingPending ? "Processing incomplete." : "Processing complete."}
          </li>
          <li data-ok={String(gate.reviewPending === 0)}>Pending reviews: {gate.reviewPending}</li>
        </ul>
        {error ? <LiveError error={error} /> : null}
      </div>
      <div className="live-publish-actions">
        {published !== null ? (
          <p
            ref={completedStatusRef}
            className="live-status live-status--ok"
            role="status"
            tabIndex={-1}
          >
            Publication complete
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
              <button className="live-button" type="button" disabled={pending} onClick={onConfirm}>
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
}: {
  readonly labId: string;
  readonly reviewPending: number;
  readonly processingPending: boolean;
  readonly deadlinePassed: boolean | null;
}) {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [published, setPublished] = useState<Publication | null>(null);
  const startButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const completedStatusRef = useRef<HTMLParagraphElement>(null);
  const hasOpenedConfirmation = useRef(false);
  const gate = livePublicationGate({ reviewPending, processingPending, deadlinePassed });

  useEffect(() => {
    if (published !== null) {
      completedStatusRef.current?.focus();
    } else if (confirming) {
      hasOpenedConfirmation.current = true;
      cancelButtonRef.current?.focus();
    } else if (hasOpenedConfirmation.current) {
      hasOpenedConfirmation.current = false;
      startButtonRef.current?.focus();
    }
  }, [confirming, published]);

  useEffect(() => {
    if (!gate.publishable) setConfirming(false);
  }, [gate.publishable]);

  async function confirmPublish() {
    if (!gate.publishable || pending || published !== null) return;
    if (session.csrfToken === null) {
      setConfirming(false);
      setError(new Error("Sign in again before publishing."));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await publishLab(labId, session.csrfToken, crypto.randomUUID());
      setPublished(result);
      setConfirming(false);
      await queryClient.invalidateQueries({ queryKey: ["live", "reviews", labId] });
      await queryClient.invalidateQueries({ queryKey: ["live", "lab", labId] });
    } catch (failure) {
      setError(failure);
      await queryClient.invalidateQueries({ queryKey: ["live", "reviews", labId] });
    } finally {
      setPending(false);
    }
  }

  return (
    <PublishGate
      gate={gate}
      pending={pending}
      confirming={confirming}
      published={published}
      error={error}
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
