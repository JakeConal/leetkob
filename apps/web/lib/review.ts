/**
 * Assigned-TA review queue client for the proxied PA#3 API.
 *
 * Source of truth: `docs/contract/pa3-openapi.json` for
 * `GET /v2/labs/{labId}/reviews` and
 * `POST /v2/labs/{labId}/reviews/{findingId}/decision`.
 *
 * This module is deliberately separate from `student-submission.ts`: the
 * queue parser is a positive allowlist of the private TA projection, and no
 * student screen imports it. Every parser refuses values outside the
 * documented enums and bounds instead of rendering unverified data.
 */

import { ApiError, apiRequest, shouldClearProtectedSession } from "./api-client";
import type { ClassSummary, Role } from "./api-types";
import { endSession } from "./protected-state";

export const CHECKER_VERDICTS = ["pass", "violation", "unsure"] as const;
export type CheckerVerdict = (typeof CHECKER_VERDICTS)[number];

export const DECISION_VERDICTS = ["pass", "violation"] as const;
export type DecisionVerdict = (typeof DECISION_VERDICTS)[number];

export const UNSURE_CAUSES = [
  "timeout",
  "provider-failure",
  "schema-invalid",
  "evidence-invalid",
  "sanitization-unsafe",
  "sanitize-unsafe",
  "model-off",
  "model-off-selected",
  "model-not-configured",
  "budget-unavailable",
  "budget-unknown-price",
  "budget-cap-exceeded",
  "budget-reservation-failed",
  "semantic-check-failed",
  "semantic-result-incomplete",
  "hard-rule-unavailable",
  "ban-list-without-names",
  "hard-rule-evidence-invalid",
] as const;
export type UnsureCause = (typeof UNSURE_CAUSES)[number];

const UNSURE_CAUSE_LABELS: Readonly<Record<UnsureCause, string>> = {
  timeout: "The model check timed out.",
  "provider-failure": "The model provider returned an error.",
  "schema-invalid": "The model response did not match the required format.",
  "evidence-invalid": "The model evidence did not match the original source.",
  "sanitization-unsafe": "The source could not be safely prepared for the model.",
  "sanitize-unsafe": "The source could not be safely prepared for the model.",
  "model-off": "Model checks are disabled in this environment; a TA must review this finding.",
  "model-off-selected": "Model checks were disabled before this finding was produced.",
  "model-not-configured": "No model provider is configured for semantic checks.",
  "budget-unavailable": "The model budget service is not available.",
  "budget-unknown-price": "Model pricing is unknown, so the check was not dispatched.",
  "budget-cap-exceeded": "The lab model budget has been reached.",
  "budget-reservation-failed": "The model budget could not reserve spend for this check.",
  "semantic-check-failed": "The semantic check failed and requires TA review.",
  "semantic-result-incomplete": "The semantic check did not return a result for this constraint.",
  "hard-rule-unavailable": "The hard-rule analyzer was unavailable.",
  "ban-list-without-names": "The ban-list constraint does not name a symbol to check.",
  "hard-rule-evidence-invalid": "Hard-rule evidence did not match the original source.",
};

/** Human-readable explanation for a persisted diagnostic cause. */
export function unsureCauseLabel(cause: UnsureCause): string {
  return UNSURE_CAUSE_LABELS[cause];
}

export const MAX_REASON_LENGTH = 2000;
export const MAX_EVIDENCE_TEXT_LENGTH = 4096;
export const MAX_EVIDENCE_LINE = 1 << 30;
export const REVIEW_QUEUE_PAGE_SIZE = 50;

export interface ReviewEvidence {
  /** One-based line in the submitted source. */
  readonly line: number;
  /** Exact original line content. */
  readonly text: string;
}

export interface ReviewDecision {
  readonly verdict: DecisionVerdict;
  readonly reason: string;
  readonly evidence?: ReviewEvidence;
  readonly revision: number;
  readonly decidedBy: string;
  readonly decidedAt: string;
}

/** Private TA projection; never serialized into a student response. */
export interface ReviewFinding {
  readonly id: string;
  readonly submissionId: string;
  readonly labId: string;
  readonly constraintId: string;
  readonly constraintRevision: number;
  readonly source: string;
  readonly checkerVerdict: CheckerVerdict;
  readonly unsureCause?: UnsureCause;
  readonly evidence: readonly ReviewEvidence[];
  /** TA-configured deduction for the constraint, never model-chosen. */
  readonly deduction: number;
  readonly requiredReview: boolean;
  readonly decision?: ReviewDecision;
}

export interface ReviewQueue {
  readonly items: readonly ReviewFinding[];
  readonly nextCursor: string | null;
  readonly processingPending: boolean;
  readonly reviewPending: number;
}

export interface ReviewDecisionRequest {
  /** Current finding revision; a stale value returns 409 conflict. */
  readonly expectedRevision: number;
  readonly verdict: DecisionVerdict;
  readonly reason: string;
  readonly evidence?: ReviewEvidence;
}

export const reviewsPath = (labId: string): string =>
  `/v2/labs/${encodeURIComponent(labId)}/reviews`;

export const reviewDecisionPath = (labId: string, findingId: string): string =>
  `/v2/labs/${encodeURIComponent(labId)}/reviews/${encodeURIComponent(findingId)}/decision`;

type JsonRecord = Readonly<Record<string, unknown>>;

function asRecord(value: unknown, context: string): JsonRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${context}: expected an object`);
  }
  return value as JsonRecord;
}

function asString(record: JsonRecord, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== "string") {
    throw new Error(`${context}: "${key}" must be a string`);
  }
  return value;
}

function asInteger(record: JsonRecord, key: string, context: string, minimum: number): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum) {
    throw new Error(`${context}: "${key}" must be an integer >= ${minimum}`);
  }
  return value;
}

function asNumber(record: JsonRecord, key: string, context: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${context}: "${key}" must be a finite number`);
  }
  return value;
}

function asBoolean(record: JsonRecord, key: string, context: string): boolean {
  const value = record[key];
  if (typeof value !== "boolean") {
    throw new Error(`${context}: "${key}" must be a boolean`);
  }
  return value;
}

function asArray(record: JsonRecord, key: string, context: string): readonly unknown[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    throw new Error(`${context}: "${key}" must be an array`);
  }
  return value;
}

function asEnum<T extends string>(value: unknown, allowed: readonly T[], context: string): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new Error(`${context}: value must be one of ${allowed.join(", ")}`);
}

export function parseCheckerVerdict(value: unknown, context = "finding"): CheckerVerdict {
  return asEnum(value, CHECKER_VERDICTS, `${context}.checkerVerdict`);
}

export function parseUnsureCause(value: unknown, context = "finding"): UnsureCause {
  return asEnum(value, UNSURE_CAUSES, `${context}.unsureCause`);
}

export function parseDecisionVerdict(value: unknown, context = "decision"): DecisionVerdict {
  return asEnum(value, DECISION_VERDICTS, `${context}.verdict`);
}

export function parseEvidence(value: unknown, context = "evidence"): ReviewEvidence {
  const record = asRecord(value, context);
  const line = asInteger(record, "line", context, 1);
  if (line > MAX_EVIDENCE_LINE) {
    throw new Error(`${context}: "line" must be <= ${MAX_EVIDENCE_LINE}`);
  }
  const text = asString(record, "text", context);
  if (text === "" || Array.from(text).length > MAX_EVIDENCE_TEXT_LENGTH) {
    throw new Error(`${context}: "text" must be between 1 and ${MAX_EVIDENCE_TEXT_LENGTH}`);
  }
  return { line, text };
}

export function parseReviewDecision(value: unknown, context = "decision"): ReviewDecision {
  const record = asRecord(value, context);
  const evidence = record["evidence"];
  const base: ReviewDecision = {
    verdict: parseDecisionVerdict(record["verdict"], context),
    reason: asString(record, "reason", context),
    revision: asInteger(record, "revision", context, 1),
    decidedBy: asString(record, "decidedBy", context),
    decidedAt: asString(record, "decidedAt", context),
  };
  if (evidence === undefined || evidence === null) return base;
  return { ...base, evidence: parseEvidence(evidence, `${context}.evidence`) };
}

export function parseReviewFinding(value: unknown, context = "finding"): ReviewFinding {
  const record = asRecord(value, context);
  const deduction = asNumber(record, "deduction", context);
  if (deduction < 0 || deduction > 10) {
    throw new Error(`${context}: "deduction" must be between 0 and 10`);
  }

  const base: ReviewFinding = {
    id: asString(record, "id", context),
    submissionId: asString(record, "submissionId", context),
    labId: asString(record, "labId", context),
    constraintId: asString(record, "constraintId", context),
    constraintRevision: asInteger(record, "constraintRevision", context, 1),
    source: asString(record, "source", context),
    checkerVerdict: parseCheckerVerdict(record["checkerVerdict"], context),
    evidence: asArray(record, "evidence", context).map((item) =>
      parseEvidence(item, `${context}.evidence[]`),
    ),
    deduction,
    requiredReview: asBoolean(record, "requiredReview", context),
  };

  const unsureCause = record["unsureCause"];
  const decision = record["decision"];
  return {
    ...base,
    ...(unsureCause === undefined || unsureCause === null
      ? {}
      : { unsureCause: parseUnsureCause(unsureCause, context) }),
    ...(decision === undefined || decision === null
      ? {}
      : { decision: parseReviewDecision(decision, `${context}.decision`) }),
  };
}

export function parseReviewQueue(value: unknown): ReviewQueue {
  const record = asRecord(value, "review-queue");
  const reviewPending = asInteger(record, "reviewPending", "review-queue", 0);
  const nextCursor = record["nextCursor"];
  if (nextCursor !== null && typeof nextCursor !== "string") {
    throw new Error('review-queue: "nextCursor" must be a string or null');
  }
  return {
    items: asArray(record, "items", "review-queue").map((item) =>
      parseReviewFinding(item, "review-queue.items[]"),
    ),
    nextCursor,
    processingPending: asBoolean(record, "processingPending", "review-queue"),
    reviewPending,
  };
}

export interface FetchReviewQueueOptions {
  readonly cursor?: string;
  readonly fetcher?: typeof fetch;
  readonly signal?: AbortSignal;
}

/** Reads one private queue page; a 401 clears the in-memory session first. */
export async function fetchReviewQueue(
  labId: string,
  options: FetchReviewQueueOptions = {},
): Promise<ReviewQueue> {
  const query = new URLSearchParams({ limit: String(REVIEW_QUEUE_PAGE_SIZE) });
  if (options.cursor !== undefined) query.set("cursor", options.cursor);
  try {
    return await apiRequest<ReviewQueue>(`${reviewsPath(labId)}?${query.toString()}`, {
      parse: parseReviewQueue,
      fetcher: options.fetcher ?? fetch,
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      endSession("authentication-required");
    }
    throw error;
  }
}

export interface SubmitReviewDecisionOptions {
  readonly csrfToken: string;
  readonly idempotencyKey: string;
  readonly fetcher?: typeof fetch;
  readonly signal?: AbortSignal;
}

/** Records one deliberate revision-bound decision with CSRF and idempotency. */
export async function submitReviewDecision(
  labId: string,
  findingId: string,
  request: ReviewDecisionRequest,
  options: SubmitReviewDecisionOptions,
): Promise<ReviewFinding> {
  if (!Number.isInteger(request.expectedRevision) || request.expectedRevision < 1) {
    throw new ReviewDecisionValidationError({
      expectedRevision: "Expected revision must be >= 1.",
    });
  }
  const validation = validateDecisionDraft({
    verdict: request.verdict,
    reason: request.reason,
    evidenceLine: request.evidence === undefined ? "" : String(request.evidence.line),
    evidenceText: request.evidence?.text ?? "",
  });
  if (!validation.ok) throw new ReviewDecisionValidationError(validation.errors);

  const value = validation.value;
  const body = {
    expectedRevision: request.expectedRevision,
    verdict: value.verdict,
    reason: value.reason,
    ...(value.evidence === undefined ? {} : { evidence: value.evidence }),
  };

  try {
    return await apiRequest<ReviewFinding>(reviewDecisionPath(labId, findingId), {
      method: "POST",
      body,
      csrfToken: options.csrfToken,
      idempotencyKey: options.idempotencyKey,
      parse: parseReviewFinding,
      fetcher: options.fetcher ?? fetch,
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
  } catch (error) {
    if (shouldClearProtectedSession(error)) {
      endSession("authentication-required");
    }
    throw error;
  }
}

export type DecisionErrorField =
  "expectedRevision" | "verdict" | "reason" | "evidenceLine" | "evidenceText";

export type DecisionErrors = Partial<Record<DecisionErrorField, string>>;

export interface DecisionDraft {
  /** Empty until the TA explicitly chooses; unsure has no default. */
  readonly verdict: string;
  readonly reason: string;
  /** Raw form value; parsed only after trimming. */
  readonly evidenceLine: string;
  /** Exact source text; never trimmed because the API compares it byte-for-byte. */
  readonly evidenceText: string;
}

export interface DecisionValue {
  readonly verdict: DecisionVerdict;
  readonly reason: string;
  readonly evidence?: ReviewEvidence;
}

export type DecisionValidation =
  | { readonly ok: true; readonly value: DecisionValue }
  | { readonly ok: false; readonly errors: DecisionErrors };

export const DECISION_FIELD_ORDER = ["verdict", "reason", "evidenceLine", "evidenceText"] as const;

/** Mirrors the documented request bounds before the server sees the body. */
export function validateDecisionDraft(draft: DecisionDraft): DecisionValidation {
  const errors: DecisionErrors = {};

  const verdict =
    draft.verdict === "pass" || draft.verdict === "violation"
      ? (draft.verdict as DecisionVerdict)
      : null;
  if (verdict === null) {
    errors.verdict = "Choose pass or violation. Unsure has no default decision.";
  }

  const reason = draft.reason.trim();
  if (reason === "") {
    errors.reason = "Enter a reason for the decision.";
  } else if (Array.from(reason).length > MAX_REASON_LENGTH) {
    errors.reason = `The reason must be at most ${MAX_REASON_LENGTH} characters.`;
  }

  const trimmedLine = draft.evidenceLine.trim();
  const hasLine = trimmedLine !== "";
  const hasText = draft.evidenceText !== "";
  let evidence: ReviewEvidence | null = null;
  if (hasLine || hasText) {
    const line = Number.parseInt(trimmedLine, 10);
    if (
      !/^[0-9]+$/.test(trimmedLine) ||
      !Number.isInteger(line) ||
      line < 1 ||
      line > MAX_EVIDENCE_LINE
    ) {
      errors.evidenceLine = `Enter a whole source line between 1 and ${MAX_EVIDENCE_LINE}.`;
    } else if (!hasText) {
      errors.evidenceText = "Enter the exact text of the cited source line.";
    } else if (Array.from(draft.evidenceText).length > MAX_EVIDENCE_TEXT_LENGTH) {
      errors.evidenceText = `The evidence text must be at most ${MAX_EVIDENCE_TEXT_LENGTH} characters.`;
    } else {
      evidence = { line, text: draft.evidenceText };
    }
  } else if (verdict === "violation") {
    errors.evidenceLine = "A violation decision needs the cited source line.";
    errors.evidenceText = "A violation decision needs the exact source line text.";
  }

  if (Object.keys(errors).length > 0 || verdict === null) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      verdict,
      reason,
      ...(evidence === null ? {} : { evidence }),
    },
  };
}

export function firstDecisionErrorField(errors: DecisionErrors): DecisionErrorField | null {
  for (const field of DECISION_FIELD_ORDER) {
    if (errors[field] !== undefined) return field;
  }
  return null;
}

export class ReviewDecisionValidationError extends Error {
  readonly errors: DecisionErrors;

  constructor(errors: DecisionErrors) {
    super("The review decision is not valid for this operation.");
    this.name = "ReviewDecisionValidationError";
    this.errors = errors;
  }
}

/**
 * The private Finding projection carries no top-level revision, so the current
 * finding revision is the stored decision's revision when one exists and the
 * initial revision (1) otherwise. The response to a decision always includes
 * that decision, so the next expected revision is never guessed twice.
 */
export function currentFindingRevision(finding: ReviewFinding): number {
  return finding.decision?.revision ?? 1;
}

export interface StaleRevisionConflict {
  readonly expectedRevision: number;
  readonly currentRevision: number;
}

/** Returns the documented 409 stale-revision extension, or null. */
export function staleRevisionConflict(error: unknown): StaleRevisionConflict | null {
  if (!(error instanceof ApiError) || error.status !== 409 || error.problem === null) {
    return null;
  }
  const extensions = error.problem.extensions;
  if (extensions["conflictKind"] !== "stale-revision") return null;
  const expected = extensions["expectedRevision"];
  const current = extensions["currentRevision"];
  if (
    typeof expected !== "number" ||
    typeof current !== "number" ||
    !Number.isInteger(expected) ||
    !Number.isInteger(current)
  ) {
    return null;
  }
  return { expectedRevision: expected, currentRevision: current };
}

export function staleRevisionMessage(conflict: StaleRevisionConflict): string {
  return `This finding changed before your decision was saved. You submitted revision ${conflict.expectedRevision}; the current revision is ${conflict.currentRevision}. The queue was refreshed: review the latest evidence and decide again.`;
}

export interface SubmissionMark {
  readonly submissionId: string;
  readonly findings: number;
  readonly confirmedViolations: number;
  readonly pending: number;
  readonly deduction: number;
  readonly mark: string;
  readonly firstFindingId: string;
}

/**
 * Calculates a submission mark from the TA's confirmed deductions:
 * 10.00 minus violation deductions, clamped at 0.00. Only an explicit
 * violation decision confirms a deduction; passes and unresolved findings do
 * not. Unresolved required findings make the mark provisional.
 */
export function submissionMarks(findings: readonly ReviewFinding[]): readonly SubmissionMark[] {
  const grouped = new Map<string, ReviewFinding[]>();
  for (const finding of findings) {
    const group = grouped.get(finding.submissionId) ?? [];
    group.push(finding);
    grouped.set(finding.submissionId, group);
  }
  return Array.from(grouped, ([submissionId, group]) => {
    const confirmedViolations = group.filter(
      (finding) => finding.decision?.verdict === "violation",
    );
    const pending = group.filter(
      (finding) => finding.requiredReview && finding.decision === undefined,
    ).length;
    const deduction = confirmedViolations.reduce((total, finding) => total + finding.deduction, 0);
    return {
      submissionId,
      findings: group.length,
      confirmedViolations: confirmedViolations.length,
      pending,
      deduction,
      mark: Math.max(0, 10 - deduction).toFixed(2),
      firstFindingId: group[0]?.id ?? "",
    };
  });
}

export interface PublicationCheck {
  readonly processingIncomplete: boolean;
  readonly pendingReviews: number;
  /**
   * PA#3 leaves production mark publication unavailable. Even a fully
   * processed, fully reviewed queue does not enable it.
   */
  readonly publishEnabled: boolean;
  readonly summary: string;
}

/** PA3-UI-01: processing or pending review always keeps publication blocked. */
export function publicationCheck(queue: {
  readonly processingPending: boolean;
  readonly reviewPending: number;
}): PublicationCheck {
  const reasons: string[] = [];
  if (queue.processingPending) {
    reasons.push("Processing is incomplete, so the queue is not final.");
  }
  if (queue.reviewPending > 0) {
    reasons.push(
      `${queue.reviewPending} ${queue.reviewPending === 1 ? "review remains" : "reviews remain"} unresolved.`,
    );
  }
  reasons.push("Production mark publication is unavailable in this checkpoint.");
  return {
    processingIncomplete: queue.processingPending,
    pendingReviews: queue.reviewPending,
    publishEnabled: false,
    summary: reasons.join(" "),
  };
}

export interface ReviewAccess {
  readonly role: Role;
  readonly classes: readonly ClassSummary[];
  readonly labClassId: string;
}

/**
 * Mirrors the server's assigned-TA rule so the lab page only renders the link
 * for a TA whose `/v2/auth/me` classes include the lab's class.
 */
export function canOpenReviewQueue(access: ReviewAccess): boolean {
  return access.role === "ta" && access.classes.some((entry) => entry.id === access.labClassId);
}

/**
 * Names that belong only to the private TA projection. Student renderers must
 * never receive them; `apps/web/test/review.test.ts` asserts the student
 * parsers drop them from responses that carry extra members.
 */
export const REVIEW_PRIVATE_MEMBERS = [
  "source",
  "checkerVerdict",
  "unsureCause",
  "evidence",
  "requiredReview",
  "decision",
  "processingPending",
  "reviewPending",
] as const;

/** Collects every object member name in a JSON-shaped value. */
export function collectMemberNames(value: unknown): string[] {
  const names = new Set<string>();
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    for (const [key, child] of Object.entries(node)) {
      names.add(key);
      visit(child);
    }
  };
  visit(value);
  return Array.from(names).sort((left, right) => left.localeCompare(right));
}
