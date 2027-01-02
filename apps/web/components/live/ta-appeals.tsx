"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";

import { ApiProblem } from "../../lib/live/api";
import {
  APPEAL_REASON_LIMIT,
  isGradesNotPublished,
  labAppealsKey,
  labGradesKey,
  myGradeDetailKey,
  resolveAppeal,
} from "../../lib/live/appeals";
import type { AppealItem, AppealOutcome, listLabAppeals } from "../../lib/live/appeals";
import { AppealHistory, AppealStatus } from "./appeal-details";
import styles from "./appeals.module.css";
import { useLiveSession } from "./live-shell";
import { LiveError } from "./live-status";
import { TaGradeAdjustments } from "./ta-grade-adjustments";
import { useLabAppeals } from "./use-lab-appeals";

export function TaAppeals({ labId }: { readonly labId: string }) {
  const appeals = useLabAppeals(labId);
  if (isGradesNotPublished(appeals.error)) return null;
  const items = appeals.isSuccess ? appeals.data.pages.flatMap((page) => page.items) : [];

  return (
    <>
      <section className={`live-panel ${styles["list"]}`} aria-labelledby="lab-appeals-heading">
        <header className={styles["itemHeader"]}>
          <h2 id="lab-appeals-heading">Deduction appeals</h2>
          <button
            type="button"
            className="live-button live-button-secondary"
            disabled={appeals.isFetching}
            onClick={() => void appeals.refetch()}
          >
            {appeals.isFetching ? "Checking appeals…" : "Refresh appeals"}
          </button>
        </header>
        {appeals.isError ? <LiveError error={appeals.error} /> : null}
        {!appeals.isPending && !appeals.isError && items.length === 0 ? (
          <p className="live-muted">No deduction appeals have been submitted.</p>
        ) : null}
        {items.map((appeal) => (
          <article key={appeal.id} className={styles["item"]}>
            <header className={styles["itemHeader"]}>
              <h3>Constraint {appeal.deduction.constraintId}</h3>
              <AppealStatus appeal={appeal} />
            </header>
            <dl className={styles["history"]}>
              <div>
                <dt>Student ID</dt>
                <dd>{appeal.studentId}</dd>
              </div>
              <div>
                <dt>
                  {appeal.deduction.status === "removed"
                    ? "Removed deduction"
                    : "Applied deduction"}
                </dt>
                <dd>−{appeal.deduction.amount}</dd>
              </div>
              <div>
                <dt>Deduction reason</dt>
                <dd className={styles["reason"]}>
                  {appeal.deduction.reason || "No reason recorded."}
                </dd>
              </div>
              {appeal.deduction.evidenceLines.length > 0 ? (
                <div>
                  <dt>Original evidence lines</dt>
                  <dd>{appeal.deduction.evidenceLines.join(", ")}</dd>
                </div>
              ) : null}
            </dl>
            <AppealHistory appeal={appeal} />
            {appeal.status === "pending" ? <AppealDecision appeal={appeal} /> : null}
          </article>
        ))}
        {appeals.isSuccess && appeals.hasNextPage ? (
          <button
            type="button"
            className="live-button live-button-secondary"
            disabled={appeals.isFetching}
            onClick={() => void appeals.fetchNextPage()}
          >
            {appeals.isFetchingNextPage ? "Loading more…" : "Load more appeals"}
          </button>
        ) : null}
      </section>
      {appeals.isSuccess ? <TaGradeAdjustments labId={labId} /> : null}
    </>
  );
}

function AppealDecision({ appeal }: { readonly appeal: AppealItem }) {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [outcome, setOutcome] = useState<AppealOutcome | "">("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const locked = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || !outcome || !reason.trim()) return;
    if (session.csrfToken === null) {
      setError(new Error("Sign in again before recording an appeal decision."));
      return;
    }
    locked.current = true;
    setBusy(true);
    setError(null);
    const queryKey = labAppealsKey(appeal.labId, session.cacheScope);
    try {
      const resolved = await resolveAppeal(appeal, outcome, reason.trim(), session.csrfToken);
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<InfiniteData<Awaited<ReturnType<typeof listLabAppeals>>>>(
        queryKey,
        (current) =>
          current && {
            ...current,
            pages: current.pages.map((page) => ({
              ...page,
              items: page.items.map((item) =>
                item.id === resolved.id
                  ? {
                      ...resolved,
                      deduction: {
                        ...item.deduction,
                        status: resolved.status === "accepted" ? "removed" : "confirmed",
                      },
                    }
                  : item,
              ),
            })),
          },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: labGradesKey(appeal.labId, session.cacheScope) }),
        queryClient.invalidateQueries({
          queryKey: myGradeDetailKey(appeal.labId, session.cacheScope, appeal.studentId),
        }),
      ]);
    } catch (failure) {
      setError(failure);
      if (failure instanceof ApiProblem && failure.status === 409) {
        void queryClient.invalidateQueries({ queryKey });
        void queryClient.invalidateQueries({
          queryKey: labGradesKey(appeal.labId, session.cacheScope),
        });
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <form className={styles["form"]} onSubmit={(event) => void submit(event)}>
      <label className="live-field" htmlFor={`${fieldId}-outcome`}>
        Appeal decision
        <select
          id={`${fieldId}-outcome`}
          value={outcome}
          onChange={(event) => setOutcome(event.target.value as AppealOutcome | "")}
          required
          disabled={busy}
        >
          <option value="">Choose a decision</option>
          <option value="accepted">Accept and remove the deduction</option>
          <option value="rejected">Reject and keep the deduction</option>
        </select>
      </label>
      <label className="live-field" htmlFor={`${fieldId}-reason`}>
        Reason for this decision
        <textarea
          id={`${fieldId}-reason`}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          required
          rows={3}
          maxLength={APPEAL_REASON_LIMIT}
          disabled={busy}
        />
      </label>
      <p className="live-muted" role="status">
        {outcome === "accepted"
          ? "Accepting removes this deduction and recalculates the published grade. "
          : outcome === "rejected"
            ? "Rejecting keeps this deduction and the current grade. "
            : null}
        Your decision is final. The student will see your reason.
      </p>
      {error ? <LiveError error={error} /> : null}
      <button className="live-button" type="submit" disabled={busy || !outcome || !reason.trim()}>
        {busy ? "Recording…" : "Record final decision"}
      </button>
    </form>
  );
}
