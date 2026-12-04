"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";

import { Icon } from "../../../components/icon";
import { ProblemAlert } from "../../../components/problem-alert";

import {
  createIdempotencyKey,
  shouldClearProtectedSession,
  summarizeError,
  type ApiErrorSummary,
} from "../../../lib/api-client";
import type { LabDetail } from "../../../lib/api-types";
import { formatLocalTimestamp, formatRelativeTime } from "../../../lib/format";
import { labAvailability } from "../../../lib/lab-catalog";
import { getSession, endSession, subscribeProtectedState } from "../../../lib/protected-state";
import {
  pollSubmissionUntilJudged,
  submitSource,
  type Submission,
} from "../../../lib/student-submission";

const MAX_SOURCE_BYTES = 65536;

type PanelState =
  | { readonly status: "idle" }
  | { readonly status: "submitting" }
  | { readonly status: "polling"; readonly submission: Submission }
  | { readonly status: "judged"; readonly submission: Submission }
  | { readonly status: "error"; readonly problem: ApiErrorSummary };

interface PendingKey {
  readonly key: string;
  readonly source: string;
}

export function SubmissionPanel({ lab, now }: Readonly<{ lab: LabDetail; now: number }>) {
  const session = useSyncExternalStore(subscribeProtectedState, getSession, () => null);
  const [source, setSource] = useState("");
  const [state, setState] = useState<PanelState>({ status: "idle" });
  const pendingKey = useRef<PendingKey | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const knownUserId = useRef<string | null>(session?.user.id ?? null);

  const availability = labAvailability(lab, now);
  const closed = availability === "Closed";
  const upcoming = availability === "Upcoming";
  const judgedId = state.status === "judged" ? state.submission.id : null;

  useEffect(() => {
    abortRef.current?.abort();
    pendingKey.current = null;
    setSource("");
    setState({ status: "idle" });
    return () => {
      abortRef.current?.abort();
    };
  }, [lab.id]);

  useEffect(() => {
    const currentUserId = session?.user.id ?? null;
    if (
      currentUserId !== null &&
      knownUserId.current !== null &&
      currentUserId !== knownUserId.current
    ) {
      setSource("");
      setState({ status: "idle" });
    }
    if (currentUserId !== null) knownUserId.current = currentUserId;
  }, [session?.user.id]);

  useEffect(() => {
    if (source === "" || state.status === "judged") return;
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [source, state.status]);

  useEffect(() => {
    if (judgedId === null) return;
    const node = resultRef.current;
    if (node === null) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    node.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
  }, [judgedId]);

  const busy = state.status === "submitting" || state.status === "polling";

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (session === null || session.user.role !== "student" || busy || availability !== "Open") {
      return;
    }

    const bytes = new TextEncoder().encode(source).length;
    if (bytes === 0 || bytes > MAX_SOURCE_BYTES) {
      setState({
        status: "error",
        problem: {
          title: "Check the source",
          detail:
            bytes === 0
              ? "Enter the C++17 source to submit."
              : `The source is ${bytes.toLocaleString("en-GB")} bytes; the maximum is ${MAX_SOURCE_BYTES.toLocaleString("en-GB")}.`,
          status: null,
          type: null,
          instance: null,
          retryAfterSeconds: null,
        },
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const previous = pendingKey.current;
    const key =
      previous !== null && previous.source === source ? previous.key : createIdempotencyKey();
    pendingKey.current = { key, source };
    setState({ status: "submitting" });

    try {
      const accepted = await submitSource(lab.id, source, {
        csrfToken: session.csrfToken,
        idempotencyKey: key,
        signal: controller.signal,
      });
      pendingKey.current = null;
      const queued: Submission = {
        id: accepted.id,
        labId: accepted.labId,
        state: accepted.state,
        receivedAt: accepted.receivedAt,
      };
      setState({ status: "polling", submission: queued });
      const judged = await pollSubmissionUntilJudged({
        submissionId: accepted.id,
        signal: controller.signal,
        intervalMs: 1000,
        maxAttempts: 1800,
        onUpdate: (submission) => {
          if (controller.signal.aborted) return;
          setState({
            status: submission.state === "judged" ? "judged" : "polling",
            submission,
          });
        },
      });
      if (!controller.signal.aborted) {
        setState({ status: "judged", submission: judged });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (shouldClearProtectedSession(error)) {
        setState({ status: "idle" });
        endSession("authentication-required");
        return;
      }
      setState({ status: "error", problem: summarizeError(error) });
    }
  }

  const submitLabel =
    state.status === "submitting"
      ? "Submitting…"
      : state.status === "polling"
        ? "Judging…"
        : closed
          ? "Submissions closed"
          : upcoming
            ? "Not open yet"
            : "Submit for judging";

  return (
    <section className="submission-editor" aria-labelledby="submission-heading">
      <div className="editor-heading">
        <h2 id="submission-heading">
          <Icon name="code" size={18} />
          Code
        </h2>
        <span>C++17</span>
        <button type="button" onClick={() => setSource("")} disabled={busy || source === ""}>
          Clear
        </button>
      </div>
      <form className="editor-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <label className="sr-only" htmlFor="submission-source">
          Source
        </label>
        <div className="code-editor">
          <div className="line-numbers" ref={gutterRef} aria-hidden="true">
            {Array.from({ length: Math.max(20, source.split("\n").length) }, (_, index) => (
              <span key={index}>{index + 1}</span>
            ))}
          </div>
          <textarea
            id="submission-source"
            name="source"
            required
            readOnly={closed}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            value={source}
            onChange={(event) => setSource(event.target.value)}
            onScroll={(event) => {
              if (gutterRef.current !== null)
                gutterRef.current.scrollTop = event.currentTarget.scrollTop;
            }}
            aria-describedby="submission-source-hint"
            placeholder={
              "// Write your C++17 solution here.\n// Read the statement and constraints before submitting.\n\n#include <iostream>\n\nint main() {\n    // Your solution\n    return 0;\n}"
            }
          />
        </div>
        <div className="editor-status">
          <span>UTF-8</span>
          <span>
            {new TextEncoder().encode(source).length.toLocaleString("en-GB")} /{" "}
            {MAX_SOURCE_BYTES.toLocaleString("en-GB")} bytes
          </span>
        </div>
        <div className="editor-submit-bar">
          <p className="field-hint" id="submission-source-hint">
            {closed
              ? "The submission window has closed. The editor is read-only."
              : upcoming
                ? "You can draft now; submissions open with the lab."
                : "Submit before the lab deadline. You can submit again while the lab is open."}
            <br />
            Refreshing this page signs you out and clears the editor.
          </p>
          <button
            className="primary-action"
            type="submit"
            disabled={
              busy || closed || upcoming || session === null || session.user.role !== "student"
            }
          >
            {submitLabel}
            <Icon name="arrow" size={16} />
          </button>
        </div>
        {session === null ? (
          <p className="editor-notice">
            <Icon name="lock" size={16} />
            <span>
              <Link href={`/sign-in?next=${encodeURIComponent(`/labs/${lab.id}`)}`}>Sign in</Link>{" "}
              to submit your solution. Keep a copy before leaving this page.
            </span>
          </p>
        ) : session.user.role !== "student" ? (
          <p className="editor-notice" role="status">
            Signed in as {session.user.displayName} ({session.user.role}). Only an enrolled student
            can submit.
          </p>
        ) : closed ? (
          <p className="editor-notice" role="status">
            <Icon name="lock" size={16} />
            <span>
              Submissions closed {formatLocalTimestamp(lab.deadline)} (
              {formatRelativeTime(lab.deadline, now)}).
            </span>
          </p>
        ) : upcoming ? (
          <p className="editor-notice" role="status">
            <Icon name="clock" size={16} />
            <span>
              Submissions open {formatLocalTimestamp(lab.opensAt)} (
              {formatRelativeTime(lab.opensAt, now)}).
            </span>
          </p>
        ) : null}
        {state.status === "error" ? <ProblemAlert problem={state.problem} /> : null}
      </form>
      <div className="result-heading" ref={resultRef}>
        <Icon name="review" size={17} />
        <h3>Submission result</h3>
      </div>
      {state.status === "idle" ? (
        <div className="result-empty">
          <Icon name="code" size={25} />
          <p>Your results will appear here.</p>
          <small>Submit a solution to see test verdicts and timings.</small>
        </div>
      ) : null}
      {state.status === "polling" ? (
        <div className="prose-block submission-result" role="status" aria-live="polite">
          <h3>Waiting for the judge</h3>
          <p>
            Submission {state.submission.id} is <strong>{state.submission.state}</strong>. This
            screen refetches the current status until it is judged.
          </p>
        </div>
      ) : null}

      {state.status === "judged" ? <JudgedResult submission={state.submission} /> : null}
    </section>
  );
}

function JudgedResult({ submission }: Readonly<{ submission: Submission }>) {
  const judge = submission.judge;
  if (judge === undefined) return null;
  return (
    <div className="prose-block" aria-labelledby="judge-result-heading" aria-live="polite">
      <p className="panel-label panel-label--accent">Judged</p>
      <h3 id="judge-result-heading">Verdict: {judge.verdict}</h3>
      <p>
        Received {formatLocalTimestamp(submission.receivedAt)}. Per-test verdicts and timings only;
        hidden test data is never included.
      </p>
      {judge.tests.length === 0 ? (
        <p>Compilation failed, so no test executed.</p>
      ) : (
        <div
          className="table-region"
          role="region"
          aria-labelledby="judge-result-heading"
          tabIndex={0}
        >
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Test</th>
                <th scope="col">Verdict</th>
                <th scope="col">Time (ms)</th>
              </tr>
            </thead>
            <tbody>
              {judge.tests.map((test) => (
                <tr key={test.id}>
                  <td>{test.id}</td>
                  <td>{test.verdict}</td>
                  <td>{test.timeMs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
