"use client";

import { Feedback } from "../ui/feedback";
import { LoadMore } from "../ui/pagination";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";

import { ActionButton } from "../ui/actions";
import { ApiProblem } from "../../lib/live/api";
import {
  APPEAL_REASON_LIMIT,
  adjustStudentGrade,
  labGradesKey,
  listLabGrades,
  myGradeDetailKey,
  readStudentGrade,
} from "../../lib/live/appeals";
import { formatDateTime } from "../../lib/live/format";
import { AdjustmentDetails } from "./appeal-details";
import styles from "./appeals.module.css";
import { useLiveSession } from "./live-shell";
import { LiveError } from "./live-status";

export function TaGradeAdjustments({ labId }: { readonly labId: string }) {
  const session = useLiveSession();
  const queryKey = labGradesKey(labId, session.cacheScope);
  const studentField = useId();
  const [studentId, setStudentId] = useState("");
  const [busy, setBusy] = useState(false);
  const roster = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => listLabGrades(labId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
    gcTime: 0,
  });
  const students = roster.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className={`live-panel ${styles["list"]}`} aria-labelledby="ta-adjustments-heading">
      <h2 id="ta-adjustments-heading">Published grade adjustments</h2>
      {roster.isPending ? <p role="status">Loading published grades…</p> : null}
      {roster.isError ? (
        <div className={styles["controls"]}>
          <LiveError error={roster.error} />
          <ActionButton type="button" variant="secondary" onClick={() => void roster.refetch()}>
            Retry published grades
          </ActionButton>
        </div>
      ) : null}
      {roster.isSuccess && students.length === 0 ? <p>No published student grades.</p> : null}
      {students.length > 0 ? (
        <div className={styles["controls"]}>
          <div className="live-field">
            <label htmlFor={studentField}>Student</label>
            <select
              id={studentField}
              value={studentId}
              disabled={busy}
              onChange={(event) => setStudentId(event.target.value)}
            >
              <option value="">Choose a student</option>
              {students.map((student) => (
                <option key={student.studentId} value={student.studentId}>
                  {student.displayName} · {student.studentId}
                </option>
              ))}
            </select>
          </div>
          {roster.hasNextPage ? (
            <LoadMore
              onClick={() => void roster.fetchNextPage()}
              disabled={roster.isFetching}
              pending={roster.isFetchingNextPage}
              label="Load more students"
              pendingLabel="Loading…"
            />
          ) : null}
        </div>
      ) : null}
      {studentId ? (
        <GradeAdjustmentForm
          key={studentId}
          labId={labId}
          studentId={studentId}
          busy={busy}
          setBusy={setBusy}
        />
      ) : null}
    </section>
  );
}

const causes = {
  publication: "Publication",
  "manual-adjustment": "Manual adjustment",
  "appeal-accepted": "Appeal accepted",
} as const;

function GradeAdjustmentForm({
  labId,
  studentId,
  busy,
  setBusy,
}: {
  readonly labId: string;
  readonly studentId: string;
  readonly busy: boolean;
  readonly setBusy: (busy: boolean) => void;
}) {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const queryKey = [...labGradesKey(labId, session.cacheScope), studentId] as const;
  const grade = useQuery({
    queryKey,
    queryFn: ({ signal }) => readStudentGrade(labId, studentId, signal),
    retry: false,
    gcTime: 0,
  });
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const locked = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const expected = grade.data;
    const points = Number(target);
    if (
      !expected ||
      grade.isError ||
      locked.current ||
      target.trim() === "" ||
      !Number.isFinite(points) ||
      points < 0 ||
      points > 10 ||
      !reason.trim()
    ) {
      return;
    }
    if (session.csrfToken === null) {
      setError(new Error("Sign in again before adjusting a grade."));
      return;
    }
    locked.current = true;
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const result = await adjustStudentGrade(
        expected,
        points.toFixed(2),
        reason.trim(),
        session.csrfToken,
      );
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, result);
      setSaved(true);
      setTarget("");
      setReason("");
      void queryClient.invalidateQueries({ queryKey: labGradesKey(labId, session.cacheScope) });
      void queryClient.invalidateQueries({
        queryKey: myGradeDetailKey(labId, session.cacheScope, studentId),
      });
    } catch (failure) {
      setError(failure);
      if (failure instanceof ApiProblem && failure.status === 409) void grade.refetch();
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={styles["item"]}>
      {grade.isPending ? <p role="status">Loading the student’s grade…</p> : null}
      {grade.isError ? (
        <div className={styles["controls"]}>
          <LiveError error={grade.error} />
          <ActionButton type="button" variant="secondary" onClick={() => void grade.refetch()}>
            Retry student grade
          </ActionButton>
        </div>
      ) : null}
      {grade.data ? (
        <>
          <dl className={styles["history"]}>
            <div>
              <dt>Final grade</dt>
              <dd>{grade.data.grade} / 10</dd>
            </div>
            <div>
              <dt>Formula grade</dt>
              <dd>{grade.data.formulaGrade} / 10</dd>
            </div>
            <div>
              <dt>Grade version</dt>
              <dd>{grade.data.gradeVersion}</dd>
            </div>
          </dl>
          {grade.data.manualAdjustment ? (
            <AdjustmentDetails adjustment={grade.data.manualAdjustment} />
          ) : null}
          <form className={styles["form"]} onSubmit={(event) => void submit(event)}>
            <label className="live-field">
              New final grade (0–10)
              <input
                type="number"
                min="0"
                max="10"
                step="0.01"
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                required
                disabled={busy}
              />
            </label>
            <label className="live-field">
              Reason for adjusting the grade
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
                maxLength={APPEAL_REASON_LIMIT}
                required
                disabled={busy}
              />
            </label>
            {error ? <LiveError error={error} /> : null}
            {saved ? (
              <Feedback tone="success" announce="polite">
                Grade adjustment saved.
              </Feedback>
            ) : null}
            <ActionButton
              type="submit"
              disabled={busy || grade.isError || !target.trim() || !reason.trim()}
            >
              {busy ? "Saving…" : "Save grade adjustment"}
            </ActionButton>
          </form>
          <details>
            <summary className={styles["openForm"]}>Grade version history</summary>
            <ol className={styles["historyList"]}>
              {grade.data.versions.map((version) => (
                <li key={version.gradeVersion}>
                  <strong>
                    Version {version.gradeVersion} · {causes[version.cause]} · {version.grade} / 10
                  </strong>
                  <p>
                    <time dateTime={version.createdAt}>
                      {formatDateTime(version.createdAt, true)}
                    </time>
                    {" · "}
                    {version.actorId}
                  </p>
                  {version.reason ? <p className={styles["reason"]}>{version.reason}</p> : null}
                </li>
              ))}
            </ol>
          </details>
        </>
      ) : null}
    </div>
  );
}
