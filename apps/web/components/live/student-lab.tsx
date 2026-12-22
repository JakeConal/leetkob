"use client";

import Link from "next/link";
import { labBudgetLabel } from "../../lib/live/guardrails";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";

import {
  ApiConnectionError,
  ApiProblem,
  getCurrentUser,
  readLab,
  submitSource,
} from "../../lib/live/api";
import type { User } from "../../lib/live/api";
import { readDraft, writeDraft } from "../../lib/live/drafts";
import { submissionStatusKey } from "../../lib/live/submission-polling";
import { projectStudentLab } from "../../lib/live/view-rules";
import type { StudentLabView } from "../../lib/live/view-rules";
import { useReplaceNotFound } from "./live-feedback";
import { LiveError, LiveNotFound } from "./live-status";
import { formatDateTime } from "../../lib/live/format";
import { useLiveSession } from "./live-shell";
import { Icon } from "../icon";
import { CodeEditor, MAX_SOURCE_BYTES } from "./code-editor";
import { SubmissionScreen } from "./submission-screen";
import { SubmissionHistory, submissionHistoryKey } from "./submission-history";

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;
const problemSections = [
  { id: "description", label: "Description" },
  { id: "constraints", label: "Constraints" },
  { id: "samples", label: "Sample tests" },
] as const;
const historySection = { id: "submissions", label: "Submissions" } as const;
const sourceEncoder = new TextEncoder();

const draftStatus = {
  loading: "Checking for a draft…",
  empty: "",
  restored: "Draft restored on this browser",
  saved: "Draft saved on this browser",
  unavailable: "Draft storage unavailable",
  failed: "Draft could not be saved on this browser",
  conflict: "The saved draft changed in another tab. Choose which version to keep.",
} as const;

export function StudentLab({ labId }: { readonly labId: string }) {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });
  const lab = useQuery({
    queryKey: ["live", "lab", labId, session.cacheScope, me.data?.user.id],
    queryFn: async () => {
      const payload = await readLab(labId);
      return {
        ...projectStudentLab(payload),
        budgetLabel: labBudgetLabel(payload, me.data?.user.role),
      };
    },
    enabled: session.ready && !session.closing && me.isSuccess,
    ...queryOptions,
  });
  const notFound = useReplaceNotFound(lab.error);
  if (!session.ready || session.closing) return <p className="live-loading">Loading…</p>;
  if (me.isPending) return <p className="live-loading">Checking your role…</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (notFound) return <LiveNotFound />;
  if (lab.isPending) return <p className="live-loading">Loading lab…</p>;
  if (lab.isError) return <LiveError error={lab.error} />;
  if (!lab.data) return null;
  return (
    <LabBody
      key={`${session.cacheScope}:${me.data.user.id}:${lab.data.id}`}
      lab={lab.data}
      user={me.data.user}
    />
  );
}

function LabBody({
  lab,
  user,
}: {
  readonly lab: StudentLabView & { readonly budgetLabel: string | null };
  readonly user: User;
}) {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const { id: labId } = lab;
  const { id: userId, role } = user;
  const isStudent = role === "student";
  const isStaff = role === "ta" || role === "admin";
  const sections = isStudent ? [...problemSections, historySection] : problemSections;
  const [{ source, status }, setDraft] = useState<{
    source: string;
    status: keyof typeof draftStatus;
  }>({
    source: "",
    status: "loading",
  });
  const [clearedSource, setClearedSource] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState(0);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const savedDraft = useRef<ReturnType<typeof readDraft>>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const problemTabs = useRef<HTMLDivElement>(null);
  const [formError, setFormError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  // This component is keyed by session, student and lab. Keep an uncertain
  // receipt private to that scope and never persist its key with the draft.
  const [unconfirmed, setUnconfirmed] = useState<{ source: string; key: string } | null>(null);
  const retry = unconfirmed?.source === source ? unconfirmed : null;
  useEffect(() => {
    if (!isStudent) return;
    try {
      const draft = readDraft(window.localStorage, userId, labId);
      savedDraft.current = draft;
      setDraft(
        draft ? { source: draft.source, status: "restored" } : { source: "", status: "empty" },
      );
    } catch {
      setDraft({ source: "", status: "unavailable" });
    }
  }, [isStudent, labId, userId]);
  useEffect(() => {
    if (submissionId !== null) resultHeading.current?.focus();
  }, [submissionId]);

  const sourceBytes = sourceEncoder.encode(source).length;
  const tooLarge = sourceBytes > MAX_SOURCE_BYTES;
  const draftLoading = status === "loading";

  function updateSource(value: string, replaceSaved = false) {
    try {
      const storage = window.localStorage;
      const current = readDraft(storage, userId, labId);
      const previous = savedDraft.current;
      if (
        !replaceSaved &&
        (current?.source !== previous?.source || current?.savedAt !== previous?.savedAt)
      ) {
        setDraft({ source: value, status: "conflict" });
        return;
      }
      savedDraft.current = writeDraft(storage, userId, labId, value);
      setDraft({ source: value, status: value === "" ? "empty" : "saved" });
    } catch {
      setDraft({ source: value, status: "failed" });
    }
  }

  function openSavedDraft() {
    try {
      const draft = readDraft(window.localStorage, userId, labId);
      savedDraft.current = draft;
      setDraft(
        draft ? { source: draft.source, status: "restored" } : { source: "", status: "empty" },
      );
      setClearedSource(null);
    } catch {
      setDraft({ source, status: "failed" });
    }
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
        next = (activeTab + sections.length - 1) % sections.length;
        break;
      case "ArrowRight":
        next = (activeTab + 1) % sections.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = sections.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setActiveTab(next);
    problemTabs.current?.querySelectorAll("button")[next]?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (session.csrfToken === null) {
      setFormError(new Error("Sign in again before submitting."));
      return;
    }
    if (source.trim() === "") {
      setFormError(new Error("Enter the C++ source to submit."));
      return;
    }
    if (submitting.current || draftLoading || !isStudent || tooLarge) return;
    const attempt = retry ?? { source, key: crypto.randomUUID() };
    submitting.current = true;
    setPending(true);
    try {
      const accepted = await submitSource(lab.id, source, session.csrfToken, attempt.key);
      setUnconfirmed(null);
      queryClient.setQueryData(submissionStatusKey(accepted.id, session.cacheScope), accepted);
      setSubmissionId(accepted.id);
      void queryClient.invalidateQueries({
        queryKey: submissionHistoryKey(labId, userId, session.cacheScope),
      });
    } catch (error) {
      const refused =
        error instanceof ApiProblem &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408 &&
        error.status !== 429;
      setUnconfirmed(refused ? null : attempt);
      setFormError(error instanceof ApiConnectionError ? null : error);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <div className="practice-lab">
      <header className="lab-workspace-header">
        <div className="lab-workspace-toolbar">
          <Link href={isStaff ? "/live/classes" : "/labs"}>
            <Icon name={isStaff ? "classes" : "labs"} size={18} />
            {isStaff ? "Classes" : "All labs"}
          </Link>
        </div>
        <div className="lab-workspace-summary">
          <h1>{lab.title}</h1>
          <div className="lab-workspace-meta">
            <p>
              <strong>Deadline</strong>{" "}
              <time dateTime={lab.deadline}>{formatDateTime(lab.deadline)}</time>
            </p>
            {isStudent ? (
              <div className="lab-header-actions">
                <Link className="secondary-action" href={`/live/labs/${lab.id}/result`}>
                  Published grade
                  <Icon name="arrow" size={16} />
                </Link>
                <a className="secondary-action lab-jump-to-code" href="#submission-source">
                  <Icon name="code" size={16} />
                  Go to editor
                </a>
              </div>
            ) : null}
          </div>
        </div>
      </header>
      <div className="coding-workspace" data-staff={isStaff}>
        <div className="problem-pane">
          <div className="lab-problem-heading">
            <h2>Problem</h2>
          </div>
          <div
            className="problem-tabs"
            data-history={isStudent}
            ref={problemTabs}
            role="tablist"
            aria-label="Problem sections"
          >
            {sections.map(({ id, label }, index) => (
              <button
                type="button"
                key={id}
                role="tab"
                id={`problem-tab-${id}`}
                aria-controls={`problem-panel-${id}`}
                aria-selected={activeTab === index}
                tabIndex={activeTab === index ? 0 : -1}
                onClick={() => setActiveTab(index)}
                onKeyDown={moveTab}
              >
                {label}
              </button>
            ))}
          </div>
          <section
            className="panel"
            role="tabpanel"
            id="problem-panel-description"
            aria-labelledby="problem-tab-description"
            hidden={activeTab !== 0}
            tabIndex={0}
          >
            <div className="panel-heading">
              <h3>Statement</h3>
              <p className="statement">{lab.statement}</p>
            </div>
            <dl className="lab-facts">
              <div>
                <dt>Opens</dt>
                <dd>
                  <time dateTime={lab.opensAt}>{formatDateTime(lab.opensAt)}</time>
                </dd>
              </div>
              <div>
                <dt>Time limit</dt>
                <dd>{lab.limits.cpuSeconds} s</dd>
              </div>
              <div>
                <dt>Memory limit</dt>
                <dd>{lab.limits.memoryMiB} MiB</dd>
              </div>
              <div>
                <dt>Revision</dt>
                <dd>{lab.revision}</dd>
              </div>
              {role === "ta" && lab.budgetLabel ? (
                <div>
                  <dt>Lab model budget</dt>
                  <dd>{lab.budgetLabel}</dd>
                </div>
              ) : null}
            </dl>
            <aside className="model-notice">
              <h3>How constraints are reviewed</h3>
              <p>{lab.modelNotice}</p>
              <p>Model output never publishes a deduction or a mark.</p>
            </aside>
          </section>
          <section
            className="panel"
            role="tabpanel"
            id="problem-panel-constraints"
            aria-labelledby="problem-tab-constraints"
            hidden={activeTab !== 1}
            tabIndex={0}
          >
            <div className="panel-heading">
              <h3>Constraints & deductions</h3>
              <p>Review each rule and its possible deduction.</p>
            </div>
            <ul className="live-constraints">
              {lab.constraints.map((constraint) => (
                <li key={constraint.id}>
                  <code>{constraint.id}</code>
                  <p>{constraint.text}</p>
                  <span className="live-num">−{constraint.deduction}</span>
                </li>
              ))}
            </ul>
          </section>
          <section
            className="panel"
            role="tabpanel"
            id="problem-panel-samples"
            aria-labelledby="problem-tab-samples"
            hidden={activeTab !== 2}
            tabIndex={0}
          >
            <div className="panel-heading">
              <h3>Sample tests</h3>
              <p>Hidden inputs and expected outputs stay on the server.</p>
            </div>
            {lab.sampleTests.length === 0 ? (
              <p>No sample tests were published.</p>
            ) : (
              lab.sampleTests.map((test) => (
                <article className="sample-test" key={test.id}>
                  <h3>Test {test.id}</h3>
                  <div className="sample-comparison">
                    <div>
                      <p className="panel-label">Input</p>
                      <pre className="code-block" tabIndex={0} aria-label={`${test.id} input`}>
                        {test.input}
                      </pre>
                    </div>
                    <div>
                      <p className="panel-label">Expected output</p>
                      <pre
                        className="code-block"
                        tabIndex={0}
                        aria-label={`${test.id} expected output`}
                      >
                        {test.expectedOutput}
                      </pre>
                    </div>
                  </div>
                </article>
              ))
            )}
          </section>
          {isStudent ? (
            <section
              className="panel"
              role="tabpanel"
              id="problem-panel-submissions"
              aria-labelledby="problem-tab-submissions"
              hidden={activeTab !== 3}
              tabIndex={0}
            >
              {activeTab === 3 ? (
                <SubmissionHistory labId={labId} userId={userId} scope={session.cacheScope} />
              ) : null}
            </section>
          ) : null}
        </div>
        <div className="solution-pane">
          {isStaff ? (
            <section className="live-panel live-role-panel" aria-labelledby="ta-lab-heading">
              <p className="live-role-badge">
                {role === "admin" ? "Administrator view" : "Teaching assistant view"}
              </p>
              <h2 id="ta-lab-heading">Review this lab</h2>
              <p className="live-muted">
                {role === "admin"
                  ? "Inspect the problem as students see it. Review decisions stay with the assigned teaching assistant."
                  : "Preview the student problem and resolve findings in the private review queue."}
              </p>
              <div className="live-release-actions">
                <Link className="live-button" href={`/live/labs/${lab.id}/reviews`}>
                  Open review queue
                </Link>
                <Link
                  className="live-button live-button-secondary"
                  href={`/live/classes/${lab.classId}`}
                >
                  Back to class
                </Link>
              </div>
            </section>
          ) : (
            <>
              <section className="submission-editor" aria-labelledby="code-heading">
                <div className="editor-heading">
                  <h2 id="code-heading">
                    <Icon name="code" size={19} />
                    C++17 solution
                  </h2>
                  {isStudent ? (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        updateSource(clearedSource ?? "");
                        setClearedSource(clearedSource === null ? source : null);
                        sourceRef.current?.focus();
                      }}
                      disabled={
                        pending || draftLoading || (source === "" && clearedSource === null)
                      }
                    >
                      {clearedSource === null ? "Clear code" : "Undo clear"}
                    </button>
                  ) : null}
                </div>
                {isStudent ? (
                  <form className="editor-form" onSubmit={(event) => void onSubmit(event)}>
                    <label className="sr-only" htmlFor="submission-source">
                      C++17 source
                    </label>
                    <CodeEditor
                      source={source}
                      sourceRef={sourceRef}
                      onChange={(value) => {
                        updateSource(value);
                        setClearedSource(null);
                      }}
                      tooLarge={tooLarge}
                      readOnly={pending || draftLoading}
                    />
                    <div
                      className="editor-status"
                      id="submission-source-size"
                      data-over-limit={tooLarge}
                    >
                      <span aria-live="polite">
                        {tooLarge ? "Source exceeds the submission limit" : "UTF-8"}
                      </span>
                      <span>
                        {sourceBytes.toLocaleString("en-GB")} /{" "}
                        {MAX_SOURCE_BYTES.toLocaleString("en-GB")} bytes
                      </span>
                    </div>
                    <p className="draft-feedback" role="status" data-status={status}>
                      {draftStatus[status]}
                    </p>
                    {status === "conflict" ? (
                      <div className="editor-submit-bar">
                        <button
                          type="button"
                          className="live-button live-button-secondary"
                          disabled={pending}
                          onClick={openSavedDraft}
                        >
                          Open saved draft
                        </button>
                        <button
                          type="button"
                          className="live-button live-button-secondary"
                          disabled={pending}
                          onClick={() => updateSource(source, true)}
                        >
                          Save my version
                        </button>
                      </div>
                    ) : null}
                    {formError ? <LiveError error={formError} /> : null}
                    {unconfirmed && !pending ? (
                      <p className="live-alert" role="alert">
                        We could not confirm your submission. Check Submissions for a receipt.{" "}
                        {retry
                          ? "Retrying this code uses the same request ID."
                          : "Submitting edited code creates a new attempt."}
                      </p>
                    ) : null}
                    <div className="editor-submit-bar">
                      <p className="field-hint" id="submission-source-hint">
                        You can resubmit while the lab is open.
                      </p>
                      <button
                        className="primary-action"
                        type="submit"
                        disabled={
                          pending ||
                          draftLoading ||
                          session.csrfToken === null ||
                          source.trim() === "" ||
                          tooLarge
                        }
                      >
                        {pending
                          ? "Submitting…"
                          : retry
                            ? "Retry submission"
                            : "Submit for judging"}
                        <Icon name="arrow" size={16} />
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="editor-notice">Only enrolled students can submit.</p>
                )}
              </section>
              {isStudent ? (
                <section className="lab-result" aria-labelledby="lab-result-heading">
                  <div className="result-heading">
                    <Icon name="review" size={18} />
                    <h2 id="lab-result-heading" ref={resultHeading} tabIndex={-1}>
                      Submission result
                    </h2>
                  </div>
                  {submissionId === null ? (
                    <p className="result-empty">
                      Submit a solution to see test verdicts and timings.
                    </p>
                  ) : (
                    <div className="submission-result" aria-live="polite">
                      <SubmissionScreen submissionId={submissionId} labId={labId} embedded />
                      <Link className="inline-action" href={`/live/submissions/${submissionId}`}>
                        Open submission details
                      </Link>
                    </div>
                  )}
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
