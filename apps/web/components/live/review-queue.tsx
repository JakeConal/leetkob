"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

import { unsureReason } from "../../lib/live/guardrails";
import { highlightCpp } from "../../lib/cpp-highlight";
import {
  ApiProblem,
  deadlineHasPassed,
  decideFinding,
  expectedFindingRevision,
  extractSourceEvidenceOptions,
  getCurrentUser,
  listReviews,
  readLab,
} from "../../lib/live/api";
import type { Evidence, Finding } from "../../lib/live/api";
import { projectStudentLab } from "../../lib/live/view-rules";
import { splitSyntaxLines } from "../../lib/syntax-tokens";
import { SyntaxSpans } from "../syntax-spans";
import { useReplaceNotFound } from "./live-feedback";
import { LiveError, LiveNotFound } from "./live-status";
import { RolePanel } from "./role-gate";
import { useLiveSession } from "./live-shell";
import { PublishControl } from "./publish-control";
import { SavedTaDecision } from "./saved-ta-decision";
import { TaAppeals } from "./ta-appeals";

const queryOptions = { retry: false, gcTime: 0, staleTime: 0 } as const;

export function ReviewQueue({ labId }: { readonly labId: string }) {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });
  const reviews = useQuery({
    queryKey: ["live", "reviews", labId, session.cacheScope],
    queryFn: () => listReviews(labId, null),
    enabled: me.data?.user.role === "ta" || me.data?.user.role === "admin",
    ...queryOptions,
  });
  const lab = useQuery({
    queryKey: ["live", "lab", labId, session.cacheScope],
    queryFn: async () => projectStudentLab(await readLab(labId)),
    enabled: (me.data?.user.role === "ta" || me.data?.user.role === "admin") && reviews.isSuccess,
    ...queryOptions,
  });
  const notFound = useReplaceNotFound(reviews.error ?? lab.error);
  const [extra, setExtra] = useState<readonly Finding[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [paging, setPaging] = useState(false);
  const [pageError, setPageError] = useState<unknown>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    setExtra([]);
    setCursor(undefined);
    setPageError(null);
  }, [labId, session.cacheScope]);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!session.ready || session.closing) return <p className="live-loading">Loading…</p>;
  if (me.isPending) return <p className="live-loading">Checking your role…</p>;
  if (me.isError) return <LiveError error={me.error} />;
  if (me.data.user.role !== "ta" && me.data.user.role !== "admin") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="Review queue"
        detail="The private review queue is limited to the assigned teaching assistant and read-only administrators."
      />
    );
  }
  const readOnly = me.data.user.role === "admin";
  if (notFound) return <LiveNotFound />;
  if (reviews.isPending) {
    return (
      <div className="live-page">
        {readOnly ? null : <PublishControl loading />}
        <p className="live-loading">Loading review queue…</p>
      </div>
    );
  }
  if (reviews.isError) return <LiveError error={reviews.error} />;
  if (!reviews.data) return null;

  const items = [...reviews.data.items, ...extra];
  const nextCursor = cursor === undefined ? reviews.data.nextCursor : cursor;
  const deadlinePassed = lab.data && now > 0 ? deadlineHasPassed(lab.data.deadline, now) : null;

  async function loadMore() {
    if (nextCursor === null) return;
    setPaging(true);
    setPageError(null);
    try {
      const page = await listReviews(labId, nextCursor);
      setExtra((current) => [...current, ...page.items]);
      setCursor(page.nextCursor);
    } catch (error) {
      setPageError(error);
    } finally {
      setPaging(false);
    }
  }

  const groups = new Map<string, Finding[]>();
  for (const finding of items) {
    const group = groups.get(finding.submissionId) ?? [];
    group.push(finding);
    groups.set(finding.submissionId, group);
  }

  return (
    <div className="live-page">
      {lab.data ? (
        <nav className="live-crumbs" aria-label="Breadcrumb">
          <a href="/live/classes">Classes</a>
          <span aria-hidden="true">/</span>
          <a href={`/live/labs/${labId}`}>{lab.data.title}</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Review</span>
        </nav>
      ) : null}
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className="live-role-badge">
            {readOnly ? "Administrator view · read-only" : "Teaching assistant view"}
          </p>
          <h1>Review queue</h1>
          <p className="live-muted">
            {readOnly
              ? "Inspect checker evidence and saved decisions for this lab."
              : "Compare checker findings with the submitted source before recording a decision."}
          </p>
        </div>
        {items.length > 0 ? (
          <a className="live-button live-button-secondary" href="#loaded-findings">
            Jump to findings
          </a>
        ) : null}
      </header>
      {readOnly ? (
        <dl className="live-review-summary" aria-label="Whole-lab review readiness">
          <div data-pending={reviews.data.reviewPending > 0}>
            <dt>Required reviews pending</dt>
            <dd>{reviews.data.reviewPending}</dd>
          </div>
          <div data-pending={reviews.data.processingPending}>
            <dt>Counted work processing</dt>
            <dd>{reviews.data.processingPending ? "In progress" : "Complete"}</dd>
          </div>
        </dl>
      ) : (
        <PublishControl
          labId={labId}
          reviewPending={reviews.data.reviewPending}
          processingPending={reviews.data.processingPending}
          deadlinePassed={deadlinePassed}
        />
      )}
      {readOnly ? null : <TaAppeals key={`${session.cacheScope}:${labId}`} labId={labId} />}
      {items.length === 0 ? (
        <p className="live-empty">
          No findings are in this queue. Check the lab’s processing and required review status
          above.
        </p>
      ) : (
        <section className="live-loaded-findings" aria-labelledby="loaded-findings">
          <header>
            <h2 id="loaded-findings" tabIndex={-1}>
              Submission findings
            </h2>
            <p className="live-muted">
              {items.length} {items.length === 1 ? "finding" : "findings"} loaded · {groups.size}{" "}
              {groups.size === 1 ? "submission" : "submissions"}
            </p>
          </header>
          {[...groups.entries()].map(([submissionId, findings]) => (
            <section
              key={submissionId}
              className="live-submission-group"
              aria-label={`Submission ${submissionId}`}
            >
              <h3 className="live-group-title">
                <span>
                  Submission <code>{submissionId}</code>
                </span>
                <span className="live-muted">
                  {findings.length} {findings.length === 1 ? "constraint" : "constraints"}
                </span>
              </h3>
              {findings.map((finding) => (
                <FindingReview
                  key={finding.id}
                  labId={labId}
                  finding={finding}
                  readOnly={readOnly}
                  onUpdated={(updated) =>
                    setExtra((current) =>
                      current.map((item) => (item.id === updated.id ? updated : item)),
                    )
                  }
                  onConflict={() => {
                    setExtra([]);
                    setCursor(undefined);
                  }}
                />
              ))}
            </section>
          ))}
        </section>
      )}
      {pageError ? <LiveError error={pageError} /> : null}
      {nextCursor !== null ? (
        <button
          className="live-button live-button-secondary"
          type="button"
          disabled={paging}
          onClick={() => void loadMore()}
        >
          {paging ? "Loading…" : "Load more"}
        </button>
      ) : null}
    </div>
  );
}

function FindingReview({
  labId,
  finding,
  readOnly,
  onUpdated,
  onConflict,
}: {
  readonly labId: string;
  readonly finding: Finding;
  readonly readOnly: boolean;
  readonly onUpdated: (finding: Finding) => void;
  readonly onConflict: () => void;
}) {
  const session = useLiveSession();
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<"pass" | "violation" | "unsure" | null>(null);
  const [reason, setReason] = useState("");
  const [evidenceKey, setEvidenceKey] = useState<string | null>(null);
  const [message, setMessage] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const sourceLines = useMemo(
    () => splitSyntaxLines(highlightCpp(finding.source)),
    [finding.source],
  );
  const sourceEvidenceOptions = useMemo(
    () => extractSourceEvidenceOptions(finding.source),
    [finding.source],
  );

  const configured = finding.deduction;
  const chosen =
    choice === null
      ? finding.decision
        ? "No new decision selected."
        : "No deduction chosen yet."
      : choice === "pass"
        ? "Chosen deduction: 0. The configured deduction is not applied."
        : choice === "violation"
          ? `Chosen deduction: ${configured}.`
          : "Chosen deduction: unsure. No deduction is confirmed.";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setSaved(false);
    if (choice === null) {
      setMessage(new Error("Choose pass, violation, or unsure."));
      return;
    }
    if (choice === "unsure") {
      setMessage(
        new Error("Unsure is explicit. No deduction is confirmed, and no decision was sent."),
      );
      return;
    }
    if (reason.trim() === "") {
      setMessage(new Error("Enter a reason."));
      return;
    }
    if (session.csrfToken === null) {
      setMessage(new Error("Sign in again before recording a decision."));
      return;
    }
    const evidence =
      [...finding.evidence, ...sourceEvidenceOptions].find(
        (item) => evidenceKey === `${item.line}:${item.text}`,
      ) ?? null;
    if (choice === "violation" && evidence === null) {
      setMessage(new Error("Choose the evidence line that supports the violation."));
      return;
    }
    const body: {
      expectedRevision: number;
      verdict: "pass" | "violation";
      reason: string;
      evidence?: Evidence;
    } = {
      expectedRevision: expectedFindingRevision(finding),
      verdict: choice,
      reason: reason.trim(),
    };
    if (choice === "violation" && evidence !== null) body.evidence = evidence;
    setPending(true);
    try {
      const updated = await decideFinding(
        labId,
        finding.id,
        body,
        session.csrfToken,
        crypto.randomUUID(),
      );
      onUpdated(updated);
      await queryClient.invalidateQueries({ queryKey: ["live", "reviews", labId] });
      setSaved(true);
    } catch (error) {
      setMessage(error);
      if (error instanceof ApiProblem && error.status === 409) {
        onConflict();
        await queryClient.invalidateQueries({ queryKey: ["live", "reviews", labId] });
      }
    } finally {
      setPending(false);
    }
  }

  const verdictTone =
    finding.checkerVerdict === "pass"
      ? "ok"
      : finding.checkerVerdict === "violation"
        ? "bad"
        : "warn";
  const evidenceLines = new Set(finding.evidence.map((item) => item.line));
  return (
    <article className="live-panel live-finding">
      <header>
        <h4>Constraint {finding.constraintId}</h4>
        <div className="live-finding-statuses">
          <span className={`live-status live-status--${verdictTone}`}>
            Checker {finding.checkerVerdict}
          </span>
          {finding.decision ? (
            <span
              className={`live-status ${finding.decision.verdict === "pass" ? "live-status--ok" : "live-status--bad"}`}
            >
              TA {finding.decision.verdict}
            </span>
          ) : null}
        </div>
        <span className="live-finding-meta">
          {finding.requiredReview ? "Review required." : "Review not required."} Configured
          deduction: <strong className="live-num">{configured}</strong>
        </span>
      </header>
      <div className="live-finding-body">
        <div className="live-finding-code">
          {finding.checkerVerdict === "unsure" ? (
            <p className="live-callout">
              {unsureReason(finding.unsureCause)}
              {finding.unsureCause ? (
                <>
                  {" "}
                  <code>{finding.unsureCause}</code>
                </>
              ) : null}
            </p>
          ) : null}
          <section aria-label="Evidence lines">
            <h5>Evidence</h5>
            {finding.evidence.length === 0 ? (
              <p className="live-muted">No evidence lines were returned.</p>
            ) : (
              <ol className="live-evidence">
                {finding.evidence.map((item) => (
                  <li key={`${item.line}:${item.text}`}>
                    <span>Line {item.line}:</span>{" "}
                    <code>
                      <SyntaxSpans tokens={highlightCpp(item.text)} />
                    </code>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <h5>Submitted source</h5>
          <pre className="live-source" tabIndex={0} aria-label="Submitted source">
            {sourceLines.map((line, index) => (
              <span
                key={index}
                className={evidenceLines.has(index + 1) ? "live-source-hit" : undefined}
              >
                <span className="live-source-num" aria-hidden="true">
                  {index + 1}
                </span>
                <SyntaxSpans tokens={line} />
                {"\n"}
              </span>
            ))}
          </pre>
        </div>
        {readOnly ? (
          <div>
            <SavedTaDecision decision={finding.decision} deduction={configured} />
            {finding.decision === undefined ? (
              <p className="live-hint">No TA decision has been saved for this finding.</p>
            ) : null}
          </div>
        ) : (
          <form onSubmit={(event) => void onSubmit(event)}>
            <SavedTaDecision decision={finding.decision} deduction={configured} />
            <fieldset className="live-fieldset">
              <legend>Decision</legend>
              <div className="live-segment">
                {(["pass", "violation", "unsure"] as const).map((option) => (
                  <label key={option} htmlFor={`${finding.id}-${option}`} data-option={option}>
                    <input
                      id={`${finding.id}-${option}`}
                      type="radio"
                      name={`decision-${finding.id}`}
                      value={option}
                      checked={choice === option}
                      onChange={() => setChoice(option)}
                    />
                    {option === "pass" ? "Pass" : option === "violation" ? "Violation" : "Unsure"}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="live-muted">{chosen}</p>
            {choice === "violation" ? (
              <fieldset className="live-fieldset">
                <legend>Violation evidence</legend>
                {finding.evidence.length > 0 ? (
                  <div className="live-evidence-pick">
                    {finding.evidence.map((item) => {
                      const key = `${item.line}:${item.text}`;
                      return (
                        <label key={key} htmlFor={`${finding.id}-evidence-${key}`}>
                          <input
                            id={`${finding.id}-evidence-${key}`}
                            type="radio"
                            name={`evidence-${finding.id}`}
                            checked={evidenceKey === key}
                            onChange={() => setEvidenceKey(key)}
                          />
                          Line {item.line}
                        </label>
                      );
                    })}
                  </div>
                ) : null}
                <label className="live-field" htmlFor={`${finding.id}-evidence-line`}>
                  {finding.evidence.length > 0
                    ? "Or cite any submitted source line"
                    : "Submitted source line"}
                  <select
                    id={`${finding.id}-evidence-line`}
                    value={evidenceKey ?? ""}
                    onChange={(event) =>
                      setEvidenceKey(event.target.value === "" ? null : event.target.value)
                    }
                  >
                    <option value="">Choose a source line…</option>
                    {sourceEvidenceOptions.map((item) => {
                      const key = `${item.line}:${item.text}`;
                      const preview = item.text.trim();
                      const label = preview.length > 64 ? `${preview.slice(0, 61)}…` : preview;
                      return (
                        <option key={key} value={key}>
                          Line {item.line}: {label}
                        </option>
                      );
                    })}
                  </select>
                </label>
              </fieldset>
            ) : null}
            <label className="live-field" htmlFor={`${finding.id}-reason`}>
              Reason
              <textarea
                id={`${finding.id}-reason`}
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {message ? <LiveError error={message} /> : null}
            {saved ? (
              <p className="live-callout" role="status">
                Decision saved.
              </p>
            ) : null}
            <button className="live-button" type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save decision"}
            </button>
          </form>
        )}
      </div>
    </article>
  );
}
