"use client";

import { useRef, useState, type FormEvent } from "react";

import { ProblemAlert } from "../../../../components/problem-alert";
import {
  ApiError,
  createIdempotencyKey,
  summarizeError,
  type ApiErrorSummary,
} from "../../../../lib/api-client";
import {
  MAX_EVIDENCE_LINE,
  MAX_EVIDENCE_TEXT_LENGTH,
  MAX_REASON_LENGTH,
  currentFindingRevision,
  firstDecisionErrorField,
  staleRevisionConflict,
  submitReviewDecision,
  validateDecisionDraft,
  type DecisionDraft,
  type DecisionErrorField,
  type DecisionErrors,
  type ReviewDecisionRequest,
  type ReviewFinding,
  type ReviewEvidence,
  type StaleRevisionConflict,
} from "../../../../lib/review";

type DraftField = "verdict" | "reason" | "evidenceLine" | "evidenceText";

const EMPTY_DRAFT: DecisionDraft = {
  verdict: "",
  reason: "",
  evidenceLine: "",
  evidenceText: "",
};

function fieldElementId(findingId: string, field: DecisionErrorField): string {
  if (field === "verdict") return `decision-${findingId}-pass`;
  if (field === "reason") return `decision-${findingId}-reason`;
  if (field === "evidenceLine") return `decision-${findingId}-evidence-line`;
  if (field === "evidenceText") return `decision-${findingId}-evidence-text`;
  return `decision-${findingId}-reason`;
}

function ErrorText({
  findingId,
  field,
  errors,
}: Readonly<{ findingId: string; field: DraftField; errors: DecisionErrors }>) {
  const message = errors[field];
  if (message === undefined) return null;
  return (
    <p className="field-error" id={`decision-${findingId}-${field}-error`}>
      {message}
    </p>
  );
}

export function DecisionForm({
  labId,
  finding,
  csrfToken,
  onDecided,
  onStale,
  mode = "new",
}: Readonly<{
  labId: string;
  finding: ReviewFinding;
  csrfToken: string;
  onDecided: (finding: ReviewFinding) => void;
  onStale: (conflict: StaleRevisionConflict) => void;
  mode?: "new" | "revision";
}>) {
  const [draft, setDraft] = useState<DecisionDraft>({ ...EMPTY_DRAFT });
  const [errors, setErrors] = useState<DecisionErrors>({});
  const [problem, setProblem] = useState<ApiErrorSummary | null>(null);
  const [pending, setPending] = useState(false);
  const pendingKey = useRef<{ readonly key: string; readonly signature: string } | null>(null);

  const prefix = `decision-${finding.id}`;
  const expectedRevision = currentFindingRevision(finding);

  function update(field: DraftField, value: string): void {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function useEvidence(evidence: ReviewEvidence): void {
    setDraft((current) => ({
      ...current,
      evidenceLine: String(evidence.line),
      evidenceText: evidence.text,
    }));
    setErrors((current) => {
      const next = { ...current };
      delete next["evidenceLine"];
      delete next["evidenceText"];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending) return;
    setProblem(null);

    const validation = validateDecisionDraft(draft);
    if (!validation.ok) {
      setErrors(validation.errors);
      const first = firstDecisionErrorField(validation.errors);
      if (first !== null) document.getElementById(fieldElementId(finding.id, first))?.focus();
      return;
    }

    const request: ReviewDecisionRequest = {
      expectedRevision,
      ...validation.value,
    };
    const signature = JSON.stringify(request);
    const previous = pendingKey.current;
    const key =
      previous !== null && previous.signature === signature ? previous.key : createIdempotencyKey();
    pendingKey.current = { key, signature };
    setErrors({});
    setPending(true);

    try {
      const updated = await submitReviewDecision(labId, finding.id, request, {
        csrfToken,
        idempotencyKey: key,
      });
      pendingKey.current = null;
      onDecided(updated);
    } catch (error) {
      const conflict = staleRevisionConflict(error);
      if (conflict !== null) {
        pendingKey.current = null;
        onStale(conflict);
        return;
      }
      if (error instanceof ApiError && error.status === 401) return;
      setProblem(summarizeError(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form-stack" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <p className="panel-label">{mode === "revision" ? "Revised decision" : "New decision"}</p>

      <fieldset
        className="fieldset"
        aria-describedby={
          errors.verdict === undefined ? `${prefix}-verdict-hint` : `${prefix}-verdict-error`
        }
      >
        <legend>Decision (required)</legend>
        <div className="field-row">
          <label htmlFor={`${prefix}-pass`}>
            <input
              id={`${prefix}-pass`}
              name={`${prefix}-verdict`}
              type="radio"
              value="pass"
              checked={draft.verdict === "pass"}
              onChange={() => update("verdict", "pass")}
            />{" "}
            Pass
          </label>
          <label htmlFor={`${prefix}-violation`}>
            <input
              id={`${prefix}-violation`}
              name={`${prefix}-verdict`}
              type="radio"
              value="violation"
              checked={draft.verdict === "violation"}
              onChange={() => update("verdict", "violation")}
            />{" "}
            Violation
          </label>
        </div>
        <p className="field-hint" id={`${prefix}-verdict-hint`}>
          Choose explicitly. An unsure finding has no default decision.
        </p>
        <ErrorText findingId={finding.id} field="verdict" errors={errors} />
      </fieldset>

      <div className="field">
        <label htmlFor={`${prefix}-reason`}>Reason</label>
        <textarea
          id={`${prefix}-reason`}
          name={`${prefix}-reason`}
          rows={4}
          required
          maxLength={MAX_REASON_LENGTH}
          value={draft.reason}
          onChange={(event) => update("reason", event.target.value)}
          aria-invalid={errors.reason !== undefined}
          aria-describedby={
            errors.reason === undefined
              ? `${prefix}-reason-hint`
              : `${prefix}-reason-hint ${prefix}-reason-error`
          }
        />
        <p className="field-hint" id={`${prefix}-reason-hint`}>
          A non-blank reason of at most {MAX_REASON_LENGTH} characters. It is stored with the audit
          actor and time, separately from the immutable checker provenance.
        </p>
        <ErrorText findingId={finding.id} field="reason" errors={errors} />
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor={`${prefix}-evidence-line`}>Evidence line</label>
          <input
            id={`${prefix}-evidence-line`}
            name={`${prefix}-evidence-line`}
            type="number"
            min={1}
            max={MAX_EVIDENCE_LINE}
            step={1}
            value={draft.evidenceLine}
            onChange={(event) => update("evidenceLine", event.target.value)}
            aria-invalid={errors.evidenceLine !== undefined}
            aria-describedby={
              errors.evidenceLine === undefined
                ? `${prefix}-evidence-line-hint`
                : `${prefix}-evidence-line-hint ${prefix}-evidence-line-error`
            }
          />
          <p className="field-hint" id={`${prefix}-evidence-line-hint`}>
            One-based line in the original source. Required for a violation; optional for a pass.
          </p>
          <ErrorText findingId={finding.id} field="evidenceLine" errors={errors} />
        </div>

        <div className="field">
          <label htmlFor={`${prefix}-evidence-text`}>Evidence text</label>
          <input
            id={`${prefix}-evidence-text`}
            name={`${prefix}-evidence-text`}
            type="text"
            maxLength={MAX_EVIDENCE_TEXT_LENGTH}
            spellCheck={false}
            value={draft.evidenceText}
            onChange={(event) => update("evidenceText", event.target.value)}
            aria-invalid={errors.evidenceText !== undefined}
            aria-describedby={
              errors.evidenceText === undefined
                ? `${prefix}-evidence-text-hint`
                : `${prefix}-evidence-text-hint ${prefix}-evidence-text-error`
            }
          />
          <p className="field-hint" id={`${prefix}-evidence-text-hint`}>
            The exact cited line; it must match the original source byte-for-byte.
          </p>
          <ErrorText findingId={finding.id} field="evidenceText" errors={errors} />
        </div>
      </div>

      {finding.evidence.length === 0 ? null : (
        <div className="actions">
          <span className="inline-note">Cite a checker evidence line:</span>
          {finding.evidence.map((evidence) => (
            <button
              className="secondary-action"
              type="button"
              key={`${evidence.line}-${evidence.text}`}
              onClick={() => useEvidence(evidence)}
              aria-label={`Use evidence line ${evidence.line} as the cited source line`}
            >
              Use line {evidence.line}
            </button>
          ))}
        </div>
      )}

      {problem === null ? null : <ProblemAlert problem={problem} />}

      <div className="actions">
        <button className="primary-action" type="submit" disabled={pending}>
          {pending ? "Saving decision…" : "Record decision"}
        </button>
        <span className="inline-note">
          Expected finding revision: <strong>{expectedRevision}</strong>
        </span>
      </div>
    </form>
  );
}
