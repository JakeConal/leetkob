"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";

import { ApiProblem } from "../../lib/live/api";
import {
  APPEAL_REASON_LIMIT,
  createAppeal,
  myGradeDetailKey,
  readPublishedSource,
} from "../../lib/live/appeals";
import type { GradeDetail, PublishedDeduction } from "../../lib/live/appeals";
import { formatDateTime } from "../../lib/live/format";
import { AppealHistory, AppealStatus } from "./appeal-details";
import styles from "./appeals.module.css";
import { useLiveSession } from "./live-shell";
import { LiveError } from "./live-status";

export function StudentAppeals({
  grade,
  studentId,
}: {
  readonly grade: GradeDetail;
  readonly studentId: string;
}) {
  const session = useLiveSession();
  const deadline = Date.parse(grade.appealDeadline);
  const [closed, setClosed] = useState(() => Date.now() >= deadline);

  useEffect(() => {
    setClosed(Date.now() >= deadline);
    const interval = window.setInterval(() => setClosed(Date.now() >= deadline), 1000);
    return () => window.clearInterval(interval);
  }, [deadline]);

  const submissionId = grade.countedSubmissionId;
  const needsEvidence = grade.deductions.some((deduction) => deduction.evidenceLines.length > 0);
  const source = useQuery({
    queryKey: ["live", "appeal-source", session.cacheScope, studentId, submissionId],
    queryFn: ({ signal }) => readPublishedSource(submissionId ?? "", signal),
    enabled: session.ready && !session.closing && submissionId !== null && needsEvidence,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });
  if (grade.deductions.length === 0) return null;

  return (
    <section className={`live-panel ${styles["list"]}`} aria-labelledby="deduction-appeals">
      <h2 id="deduction-appeals">Deduction appeals</h2>
      <p className="live-muted">
        Appeal each deduction once before{" "}
        <time dateTime={grade.appealDeadline}>{formatDateTime(grade.appealDeadline, true)}</time>.
      </p>
      {closed ? <p role="status">The appeal window has closed.</p> : null}
      {source.isLoading ? <p role="status">Loading original evidence lines…</p> : null}
      {source.isError ? (
        <div className={styles["controls"]}>
          <LiveError error={source.error} />
          <button
            type="button"
            className="live-button live-button-secondary"
            onClick={() => void source.refetch()}
          >
            Retry evidence
          </button>
        </div>
      ) : null}
      {grade.deductions.map((deduction) => (
        <article key={deduction.id} className={styles["item"]}>
          <header className={styles["itemHeader"]}>
            <h3>Constraint {deduction.constraintId}</h3>
            {deduction.appeal ? <AppealStatus appeal={deduction.appeal} /> : null}
          </header>
          <p>
            <strong>
              {deduction.status === "removed" ? "Removed" : "Applied"} · {deduction.amount} points
            </strong>{" "}
            <span className={styles["reason"]}>{deduction.reason || "No reason recorded."}</span>
          </p>
          {deduction.evidenceLines.length > 0 ? (
            <>
              <strong>Evidence from your counted submission</strong>
              <ul className={styles["evidence"]}>
                {deduction.evidenceLines.map((line) => (
                  <li key={line}>
                    <span>Line {line}</span>
                    {source.data?.[line - 1] !== undefined ? (
                      <code>{source.data[line - 1]}</code>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="live-muted">
              No original evidence lines are recorded for this deduction.
            </p>
          )}
          {deduction.appeal ? (
            <AppealHistory appeal={deduction.appeal} />
          ) : deduction.status === "confirmed" ? (
            <AppealForm
              deduction={deduction}
              labId={grade.labId}
              studentId={studentId}
              closed={closed}
            />
          ) : null}
        </article>
      ))}
    </section>
  );
}

function AppealForm({
  deduction,
  labId,
  studentId,
  closed,
}: {
  readonly deduction: PublishedDeduction;
  readonly labId: string;
  readonly studentId: string;
  readonly closed: boolean;
}) {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [explanation, setExplanation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const attempt = useRef<{ key: string; explanation: string } | null>(null);
  const locked = useRef(false);
  const reason = explanation.trim();
  const matchingAttempt = attempt.current?.explanation === reason;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason || (closed && !matchingAttempt) || locked.current) return;
    if (session.csrfToken === null) {
      setError(new Error("Sign in again before sending an appeal."));
      return;
    }
    const key = matchingAttempt && attempt.current ? attempt.current.key : crypto.randomUUID();
    attempt.current = { explanation: reason, key };
    locked.current = true;
    setBusy(true);
    setError(null);
    const queryKey = myGradeDetailKey(labId, session.cacheScope, studentId);
    try {
      const appeal = await createAppeal(deduction.id, reason, session.csrfToken, key, {
        labId,
        studentId,
      });
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<GradeDetail>(
        queryKey,
        (current) =>
          current && {
            ...current,
            deductions: current.deductions.map((item) =>
              item.id === deduction.id ? { ...item, appeal } : item,
            ),
          },
      );
      void queryClient.invalidateQueries({ queryKey });
    } catch (failure) {
      setError(failure);
      if (failure instanceof ApiProblem && failure.status < 500 && failure.status !== 429) {
        attempt.current = null;
        void queryClient.invalidateQueries({ queryKey });
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  if (closed && attempt.current === null) return null;
  return (
    <details>
      <summary className={styles["openForm"]}>Appeal this deduction</summary>
      <form className={styles["form"]} onSubmit={(event) => void submit(event)}>
        <label className="live-field" htmlFor={fieldId}>
          Explain why this deduction should be removed
          <textarea
            id={fieldId}
            value={explanation}
            onChange={(event) => setExplanation(event.target.value)}
            required
            maxLength={APPEAL_REASON_LIMIT}
            disabled={busy || closed}
            rows={3}
          />
        </label>
        {error ? <LiveError error={error} /> : null}
        <button
          type="submit"
          className="live-button"
          disabled={busy || !reason || (closed && !matchingAttempt)}
        >
          {busy ? "Sending appeal…" : error && matchingAttempt ? "Retry appeal" : "Send appeal"}
        </button>
      </form>
    </details>
  );
}
