import { liveApi, liveOnboardingApi, withCursor } from "./paths";
import { projectStudentStatus } from "./view-rules";
import type { JudgeVerdict, SubmissionState } from "./view-rules";

export interface Problem {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance: string;
  readonly reason?: string;
  readonly deadline?: string;
  readonly capacity?: number;
  readonly conflictKind?: string;
  readonly expectedRevision?: number;
  readonly currentRevision?: number;
  readonly retryAfter?: number;
}

export class ApiProblem extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail);
    this.name = "ApiProblem";
    this.problem = problem;
  }

  get status(): number {
    return this.problem.status;
  }
}

export class ApiConnectionError extends Error {
  constructor() {
    super("Could not reach the API. The request was not completed.");
    this.name = "ApiConnectionError";
  }
}

export class ContractError extends Error {
  constructor() {
    super("The API response did not match the contract.");
    this.name = "ContractError";
  }
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiProblem && error.status === 404;
}

/** A 404 that means "no published grade", not "resource does not exist". */
export function isGradeNotFound(error: unknown): boolean {
  return (
    error instanceof ApiProblem &&
    error.status === 404 &&
    error.problem.type.endsWith("/grade-not-found")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseProblem(value: unknown, status: number, retryAfter?: number): Problem {
  if (isRecord(value) && typeof value["detail"] === "string" && value["detail"].length > 0) {
    const reason =
      typeof value["reason"] === "string" && value["reason"].length > 0
        ? value["reason"]
        : undefined;
    const deadline =
      typeof value["deadline"] === "string" && value["deadline"].length > 0
        ? value["deadline"]
        : undefined;
    const capacity = typeof value["capacity"] === "number" ? value["capacity"] : undefined;
    const conflictKind =
      typeof value["conflictKind"] === "string" && value["conflictKind"].length > 0
        ? value["conflictKind"]
        : undefined;
    const expectedRevision =
      typeof value["expectedRevision"] === "number" ? value["expectedRevision"] : undefined;
    const currentRevision =
      typeof value["currentRevision"] === "number" ? value["currentRevision"] : undefined;
    return {
      type: typeof value["type"] === "string" ? value["type"] : "about:blank",
      title: typeof value["title"] === "string" ? value["title"] : "Request failed",
      status: typeof value["status"] === "number" ? value["status"] : status,
      detail: value["detail"],
      instance: typeof value["instance"] === "string" ? value["instance"] : "",
      ...(reason !== undefined ? { reason } : {}),
      ...(deadline !== undefined ? { deadline } : {}),
      ...(capacity !== undefined ? { capacity } : {}),
      ...(conflictKind !== undefined ? { conflictKind } : {}),
      ...(expectedRevision !== undefined ? { expectedRevision } : {}),
      ...(currentRevision !== undefined ? { currentRevision } : {}),
      ...(retryAfter !== undefined ? { retryAfter } : {}),
    };
  }
  return {
    type: "about:blank",
    title: "Request failed",
    status,
    detail: `The request failed with status ${status}.`,
    instance: "",
    ...(retryAfter !== undefined ? { retryAfter } : {}),
  };
}

export interface LiveRequest {
  readonly method: "GET" | "POST" | "PUT";
  readonly path: string;
  readonly body?: unknown;
  readonly csrfToken?: string;
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
  readonly expect: number | readonly number[];
  readonly responseType?: "text";
}

export async function liveFetch(request: LiveRequest): Promise<unknown> {
  const headers: Record<string, string> = {
    accept: `${request.responseType === "text" ? "text/plain" : "application/json"}, application/problem+json`,
  };
  if (request.body !== undefined) headers["content-type"] = "application/json";
  if (request.csrfToken !== undefined) headers["X-CSRF-Token"] = request.csrfToken;
  if (request.idempotencyKey !== undefined) headers["Idempotency-Key"] = request.idempotencyKey;

  let response: Response;
  try {
    response = await fetch(request.path, {
      method: request.method,
      credentials: "include",
      cache: "no-store",
      headers,
      ...(request.signal === undefined ? {} : { signal: request.signal }),
      ...(request.body !== undefined ? { body: JSON.stringify(request.body) } : {}),
    });
  } catch {
    throw new ApiConnectionError();
  }

  if (response.status === 204 && request.expect === 204) return null;

  let text: string;
  try {
    text = await response.text();
  } catch {
    throw new ApiConnectionError();
  }
  const accepted = Array.isArray(request.expect) ? request.expect : [request.expect];
  if (request.responseType === "text" && accepted.includes(response.status)) {
    if (response.headers.get("content-type")?.split(";")[0]?.trim() !== "text/plain") {
      throw new ContractError();
    }
    return text;
  }
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      if (!accepted.includes(response.status)) {
        throw new ApiProblem(parseProblem(null, response.status, parseRetryAfter(response)));
      }
      throw new ContractError();
    }
  }
  if (!accepted.includes(response.status)) {
    throw new ApiProblem(parseProblem(parsed, response.status, parseRetryAfter(response)));
  }
  return parsed;
}

function parseRetryAfter(response: Response): number | undefined {
  const raw = response.headers.get("retry-after");
  if (raw === null) return undefined;
  const seconds = Number(raw);
  return Number.isInteger(seconds) && seconds > 0 ? seconds : undefined;
}

export interface User {
  readonly id: string;
  readonly displayName: string;
  readonly role: "admin" | "ta" | "student";
}

export interface UserSession {
  readonly user: User;
  readonly csrfToken: string;
  readonly expiresAt: string;
}

export interface ClassSummary {
  readonly id: string;
  readonly name: string;
}

export interface LabSummary {
  readonly id: string;
  readonly classId: string;
  readonly title: string;
  readonly opensAt: string;
  readonly deadline: string;
  readonly revision: number;
}

export interface Evidence {
  readonly line: number;
  readonly text: string;
}

export interface Finding {
  readonly id: string;
  readonly submissionId: string;
  readonly labId: string;
  readonly constraintId: string;
  readonly constraintRevision: number;
  readonly revision?: number;
  readonly sourceKind?: string;
  readonly source: string;
  readonly checkerVerdict: "pass" | "violation" | "unsure";
  readonly unsureCause?: string;
  readonly evidence: readonly Evidence[];
  readonly deduction: number;
  readonly requiredReview: boolean;
  readonly decision?: {
    readonly verdict: "pass" | "violation";
    readonly reason: string;
    readonly evidence?: Evidence;
    readonly revision?: number;
    readonly decidedBy?: string;
    readonly decidedAt?: string;
  };
}

export interface ReviewQueue {
  readonly items: readonly Finding[];
  readonly nextCursor: string | null;
  readonly processingPending: boolean;
  readonly reviewPending: number;
}

export interface Publication {
  readonly labId: string;
  readonly status: "published";
  readonly publishedAt: string;
  readonly publishedBy: string;
}

export interface ConfirmedDeduction {
  readonly constraintId: string;
  readonly amount: string;
  readonly reason: string;
}

/** The owner-only published grade projection. Nothing else may be rendered. */
export interface MyGrade {
  readonly labId: string;
  readonly grade: string;
  readonly formulaGrade: string;
  readonly deductions: readonly ConfirmedDeduction[];
}

export interface SubmissionAccept {
  readonly id: string;
  readonly labId: string;
  readonly state: "queued";
  readonly receivedAt: string;
}

export interface CreatedLab {
  readonly id: string;
  readonly classId: string;
  readonly title: string;
}

export function expectString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.length === 0) throw new ContractError();
  return value;
}

export function expectRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new ContractError();
  return value;
}

const ROLES = new Set(["admin", "ta", "student"]);

export function parseUser(value: unknown): User {
  const record = expectRecord(value);
  const role = record["role"];
  if (typeof role !== "string" || !ROLES.has(role)) throw new ContractError();
  return {
    id: expectString(record, "id"),
    displayName: expectString(record, "displayName"),
    role: role as User["role"],
  };
}

export function parseUserSession(value: unknown): UserSession {
  const record = expectRecord(value);
  return {
    user: parseUser(record["user"]),
    csrfToken: expectString(record, "csrfToken"),
    expiresAt: expectString(record, "expiresAt"),
  };
}

export function parseCursor(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value === "string") return value;
  throw new ContractError();
}

export function parseClassList(value: unknown): {
  items: ClassSummary[];
  nextCursor: string | null;
} {
  const record = expectRecord(value);
  if (!Array.isArray(record["items"])) throw new ContractError();
  const items = record["items"].map((item) => {
    const row = expectRecord(item);
    return { id: expectString(row, "id"), name: expectString(row, "name") };
  });
  return { items, nextCursor: parseCursor(record["nextCursor"]) };
}

export function parseLabList(value: unknown): { items: LabSummary[]; nextCursor: string | null } {
  const record = expectRecord(value);
  if (!Array.isArray(record["items"])) throw new ContractError();
  const items = record["items"].map((item) => {
    const row = expectRecord(item);
    const revision = row["revision"];
    if (typeof revision !== "number") throw new ContractError();
    return {
      id: expectString(row, "id"),
      classId: expectString(row, "classId"),
      title: expectString(row, "title"),
      opensAt: expectString(row, "opensAt"),
      deadline: expectString(row, "deadline"),
      revision,
    };
  });
  return { items, nextCursor: parseCursor(record["nextCursor"]) };
}

export function parseCreatedLab(value: unknown): CreatedLab {
  const record = expectRecord(value);
  if (typeof record["modelNotice"] !== "string" || record["modelNotice"].length === 0) {
    throw new ContractError();
  }
  return {
    id: expectString(record, "id"),
    classId: expectString(record, "classId"),
    title: expectString(record, "title"),
  };
}

export function parseSubmissionAccept(value: unknown): SubmissionAccept {
  const record = expectRecord(value);
  if (record["state"] !== "queued") throw new ContractError();
  return {
    id: expectString(record, "id"),
    labId: expectString(record, "labId"),
    state: "queued",
    receivedAt: expectString(record, "receivedAt"),
  };
}

const CHECKER_VERDICTS = new Set(["pass", "violation", "unsure"]);

function parseEvidence(value: unknown): Evidence {
  const record = expectRecord(value);
  const line = record["line"];
  if (typeof line !== "number" || !Number.isInteger(line) || line < 1) throw new ContractError();
  return { line, text: expectString(record, "text") };
}

function parseFinding(value: unknown): Finding {
  const record = expectRecord(value);
  const checkerVerdict = record["checkerVerdict"];
  if (typeof checkerVerdict !== "string" || !CHECKER_VERDICTS.has(checkerVerdict)) {
    throw new ContractError();
  }
  const constraintRevision = record["constraintRevision"];
  const deduction = record["deduction"];
  if (typeof constraintRevision !== "number" || typeof deduction !== "number")
    throw new ContractError();
  if (typeof record["source"] !== "string" || !Array.isArray(record["evidence"]))
    throw new ContractError();
  if (typeof record["requiredReview"] !== "boolean") throw new ContractError();
  const revision = record["revision"];
  const sourceKind = record["sourceKind"];
  const unsureCause = record["unsureCause"];
  const decision = record["decision"];
  let parsedDecision: Finding["decision"];
  if (decision !== undefined && decision !== null) {
    const row = expectRecord(decision);
    const verdict = row["verdict"];
    if (verdict !== "pass" && verdict !== "violation") throw new ContractError();
    const decisionEvidence =
      row["evidence"] !== undefined && row["evidence"] !== null
        ? parseEvidence(row["evidence"])
        : undefined;
    const decisionRevision =
      typeof row["revision"] === "number" &&
      Number.isInteger(row["revision"]) &&
      row["revision"] >= 1
        ? row["revision"]
        : undefined;
    const decidedBy =
      typeof row["decidedBy"] === "string" && row["decidedBy"].length > 0
        ? row["decidedBy"]
        : undefined;
    const decidedAt =
      typeof row["decidedAt"] === "string" && row["decidedAt"].length > 0
        ? row["decidedAt"]
        : undefined;
    parsedDecision = {
      verdict,
      reason: expectString(row, "reason"),
      ...(decisionEvidence !== undefined ? { evidence: decisionEvidence } : {}),
      ...(decisionRevision !== undefined ? { revision: decisionRevision } : {}),
      ...(decidedBy !== undefined ? { decidedBy } : {}),
      ...(decidedAt !== undefined ? { decidedAt } : {}),
    };
  }
  return {
    id: expectString(record, "id"),
    submissionId: expectString(record, "submissionId"),
    labId: expectString(record, "labId"),
    constraintId: expectString(record, "constraintId"),
    constraintRevision,
    ...(typeof revision === "number" && Number.isInteger(revision) && revision >= 1
      ? { revision }
      : {}),
    ...(typeof sourceKind === "string" && sourceKind.length > 0 ? { sourceKind } : {}),
    source: record["source"],
    checkerVerdict: checkerVerdict as Finding["checkerVerdict"],
    ...(typeof unsureCause === "string" && unsureCause.length > 0 ? { unsureCause } : {}),
    evidence: record["evidence"].map((item) => parseEvidence(item)),
    deduction,
    requiredReview: record["requiredReview"],
    ...(parsedDecision !== undefined ? { decision: parsedDecision } : {}),
  };
}

function parseReviewReadiness(record: Record<string, unknown>) {
  const reviewPending = record["reviewPending"];
  if (typeof reviewPending !== "number" || !Number.isInteger(reviewPending) || reviewPending < 0) {
    throw new ContractError();
  }
  if (typeof record["processingPending"] !== "boolean") throw new ContractError();
  return { reviewPending, processingPending: record["processingPending"] };
}

export function parseReviewQueue(value: unknown): ReviewQueue {
  const record = expectRecord(value);
  if (!Array.isArray(record["items"])) throw new ContractError();
  return {
    items: record["items"].map((item) => parseFinding(item)),
    nextCursor: parseCursor(record["nextCursor"]),
    ...parseReviewReadiness(record),
  };
}

export function parsePublication(value: unknown): Publication {
  const record = expectRecord(value);
  if (record["status"] !== "published") throw new ContractError();
  return {
    labId: expectString(record, "labId"),
    status: "published",
    publishedAt: expectString(record, "publishedAt"),
    publishedBy: expectString(record, "publishedBy"),
  };
}

const POINTS = /^(?:10\.00|[0-9]\.\d{2})$/;

export function parsePoints(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || !POINTS.test(value)) throw new ContractError();
  return value;
}

// These fields belong to TA review or provisional grading. A published
// student projection must never carry them, even as ignored extras.
const PRIVATE_GRADE_KEYS = new Set([
  "checkerVerdict",
  "evidence",
  "source",
  "unsureCause",
  "decision",
  "findings",
  "finding",
  "requiredReview",
  "sample",
  "sampleMembership",
  "sampleTests",
  "reviewHistory",
  "provenance",
  "modelCall",
  "modelVerdict",
  "provisionalDeduction",
  "deduction",
]);

function assertNoPrivateGradeKeys(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) assertNoPrivateGradeKeys(item);
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, item] of Object.entries(value)) {
    if (PRIVATE_GRADE_KEYS.has(key)) throw new ContractError();
    assertNoPrivateGradeKeys(item);
  }
}

export function parseMyGrade(value: unknown): MyGrade {
  const record = expectRecord(value);
  assertNoPrivateGradeKeys(record);
  if (!Array.isArray(record["deductions"])) throw new ContractError();
  const deductions: ConfirmedDeduction[] = record["deductions"].map((item) => {
    const row = expectRecord(item);
    const reason = row["reason"];
    if (typeof reason !== "string") throw new ContractError();
    return {
      constraintId: expectString(row, "constraintId"),
      amount: parsePoints(row, "amount"),
      reason,
    };
  });
  return {
    labId: expectString(record, "labId"),
    grade: parsePoints(record, "grade"),
    formulaGrade: parsePoints(record, "formulaGrade"),
    deductions,
  };
}

export function expectedFindingRevision(
  finding: Pick<Finding, "revision" | "constraintRevision">,
): number {
  return finding.revision ?? finding.constraintRevision;
}

/** Extracts selectable non-empty original source lines matching the backend evidence rule. */
export function extractSourceEvidenceOptions(source: string): Evidence[] {
  const rawLines = source.replaceAll("\r\n", "\n").split("\n");
  const encoder = new TextEncoder();
  const options: Evidence[] = [];
  for (let index = 0; index < rawLines.length; index++) {
    const text = (rawLines[index] ?? "").replace(/\r+$/, "");
    if (text.length > 0 && encoder.encode(text).byteLength <= 4096) {
      options.push({ line: index + 1, text });
    }
  }
  return options;
}

export async function login(email: string, password: string): Promise<UserSession> {
  const body = await liveFetch({
    method: "POST",
    path: liveApi.login,
    body: { email, password },
    expect: 200,
  });
  return parseUserSession(body);
}

export async function logout(csrfToken: string): Promise<void> {
  await liveFetch({ method: "POST", path: liveApi.logout, csrfToken, expect: 204 });
}

export async function getCurrentUser(): Promise<{ user: User; classes: ClassSummary[] }> {
  const body = await liveFetch({ method: "GET", path: liveApi.me, expect: 200 });
  const record = expectRecord(body);
  if (!Array.isArray(record["classes"])) throw new ContractError();
  return {
    user: parseUser(record["user"]),
    classes: record["classes"].map((item) => {
      const row = expectRecord(item);
      return { id: expectString(row, "id"), name: expectString(row, "name") };
    }),
  };
}

export async function listClasses(
  cursor: string | null = null,
): Promise<{ items: ClassSummary[]; nextCursor: string | null }> {
  return parseClassList(
    await liveFetch({ method: "GET", path: withCursor(liveApi.classes, cursor), expect: 200 }),
  );
}

export async function listLabs(
  classId: string,
  cursor: string | null = null,
  signal?: AbortSignal,
): Promise<{ items: LabSummary[]; nextCursor: string | null }> {
  return parseLabList(
    await liveFetch({
      method: "GET",
      path: withCursor(liveApi.classLabs(classId), cursor),
      ...(signal === undefined ? {} : { signal }),
      expect: 200,
    }),
  );
}

export async function readLab(labId: string): Promise<unknown> {
  return liveFetch({ method: "GET", path: liveApi.lab(labId), expect: 200 });
}

export async function createLab(
  classId: string,
  body: unknown,
  csrfToken: string,
  idempotencyKey: string,
): Promise<CreatedLab> {
  return parseCreatedLab(
    await liveFetch({
      method: "POST",
      path: liveApi.classLabs(classId),
      body,
      csrfToken,
      idempotencyKey,
      expect: 201,
    }),
  );
}

export async function submitSource(
  labId: string,
  source: string,
  csrfToken: string,
  idempotencyKey: string,
): Promise<SubmissionAccept> {
  const accepted = parseSubmissionAccept(
    await liveFetch({
      method: "POST",
      path: liveApi.submissions(labId),
      body: { source },
      csrfToken,
      idempotencyKey,
      expect: 202,
    }),
  );
  if (accepted.labId !== labId) throw new ContractError();
  return accepted;
}

export async function readSubmission(submissionId: string, signal?: AbortSignal): Promise<unknown> {
  return liveFetch({
    method: "GET",
    path: liveApi.submission(submissionId),
    expect: 200,
    ...(signal === undefined ? {} : { signal }),
  });
}

export interface SubmissionSummary {
  readonly id: string;
  readonly receivedAt: string;
  readonly state: SubmissionState;
  readonly verdict?: JudgeVerdict;
}

export async function listSubmissions(labId: string, cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: "20" });
  if (cursor !== null) params.set("cursor", cursor);
  const page = expectRecord(
    await liveFetch({
      method: "GET",
      path: `${liveApi.submissions(labId)}?${params.toString()}`,
      ...(signal === undefined ? {} : { signal }),
      expect: 200,
    }),
  );
  if (!Array.isArray(page["items"])) throw new ContractError();
  const items = page["items"].map((item): SubmissionSummary => {
    try {
      const { id, labId: actualLabId, receivedAt, state, judge } = projectStudentStatus(item);
      if (actualLabId !== labId) {
        throw new ContractError();
      }
      return { id, receivedAt, state, ...(judge && { verdict: judge.verdict }) };
    } catch {
      throw new ContractError();
    }
  });
  return { items, nextCursor: parseCursor(page["nextCursor"]) };
}

export async function listReviews(
  labId: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<ReviewQueue> {
  return parseReviewQueue(
    await liveFetch({
      method: "GET",
      path: withCursor(liveApi.reviews(labId), cursor),
      ...(signal ? { signal } : {}),
      expect: 200,
    }),
  );
}

export async function readLabReadiness(labId: string, signal: AbortSignal) {
  return parseReviewReadiness(
    expectRecord(
      await liveFetch({
        method: "GET",
        path: `${liveApi.reviews(labId)}?limit=1`,
        signal,
        expect: 200,
      }),
    ),
  );
}

export async function decideFinding(
  labId: string,
  findingId: string,
  body: unknown,
  csrfToken: string,
  idempotencyKey: string,
): Promise<Finding> {
  return parseFinding(
    await liveFetch({
      method: "POST",
      path: liveApi.decision(labId, findingId),
      body,
      csrfToken,
      idempotencyKey,
      expect: 200,
    }),
  );
}

export async function publishLab(
  labId: string,
  csrfToken: string,
  idempotencyKey: string,
): Promise<Publication> {
  return parsePublication(
    await liveFetch({
      method: "POST",
      path: liveApi.publish(labId),
      csrfToken,
      idempotencyKey,
      expect: 200,
    }),
  );
}

export async function readMyGrade(labId: string, signal?: AbortSignal): Promise<MyGrade> {
  return parseMyGrade(
    await liveFetch({
      method: "GET",
      path: liveApi.myGrade(labId),
      expect: 200,
      ...(signal === undefined ? {} : { signal }),
    }),
  );
}

export function deadlineHasPassed(deadline: string, now: number): boolean {
  const time = Date.parse(deadline);
  if (Number.isNaN(time)) return false;
  return now >= time;
}

export interface InvitationDelivery {
  readonly state: "queued" | "sending" | "accepted" | "failed";
  readonly attempts: number;
  readonly lastAttemptAt: string | null;
}

export interface Invitation {
  readonly id: string;
  readonly classId: string;
  readonly email: string;
  readonly status: "pending" | "accepted" | "revoked" | "expired";
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly acceptedAt: string | null;
  readonly revokedAt: string | null;
  readonly delivery: InvitationDelivery;
}

export interface AcceptedInvitation {
  readonly classId: string;
  readonly className: string;
  readonly enrolledAt: string;
  readonly alreadyEnrolled: boolean;
}

export interface AdminClass {
  readonly id: string;
  readonly name: string;
  readonly activeStudentCount: number;
  readonly taCount: number;
}

export interface TAEntry {
  readonly userId: string;
  readonly email: string;
  readonly displayName: string;
  readonly assignedAt: string;
  readonly verification: "verified" | "operator";
}

export interface TAAssignment {
  readonly userId: string;
  readonly classId: string;
  readonly role: "ta";
  readonly assignedAt: string;
}

export interface TARemoval {
  readonly userId: string;
  readonly classId: string;
  readonly role: "ta";
  readonly removedAt: string;
}

const DELIVERY_STATES = new Set(["queued", "sending", "accepted", "failed"]);
const INVITATION_STATES = new Set(["pending", "accepted", "revoked", "expired"]);

function nullableString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  if (value === null) return null;
  if (typeof value !== "string" || value.length === 0) throw new ContractError();
  return value;
}

function integer(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new ContractError();
  return value;
}

const INVITATION_KEYS = new Set([
  "id",
  "classId",
  "email",
  "status",
  "createdAt",
  "expiresAt",
  "acceptedAt",
  "revokedAt",
  "delivery",
]);
const DELIVERY_KEYS = new Set(["state", "attempts", "lastAttemptAt"]);

export function parseInvitation(value: unknown): Invitation {
  const record = expectRecord(value);
  for (const key of Object.keys(record)) {
    if (!INVITATION_KEYS.has(key)) throw new ContractError();
  }
  const status = expectString(record, "status");
  const deliveryRecord = expectRecord(record["delivery"]);
  for (const key of Object.keys(deliveryRecord)) {
    if (!DELIVERY_KEYS.has(key)) throw new ContractError();
  }
  const deliveryState = expectString(deliveryRecord, "state");
  if (!INVITATION_STATES.has(status) || !DELIVERY_STATES.has(deliveryState)) {
    throw new ContractError();
  }
  return {
    id: expectString(record, "id"),
    classId: expectString(record, "classId"),
    email: expectString(record, "email"),
    status: status as Invitation["status"],
    createdAt: expectString(record, "createdAt"),
    expiresAt: expectString(record, "expiresAt"),
    acceptedAt: nullableString(record, "acceptedAt"),
    revokedAt: nullableString(record, "revokedAt"),
    delivery: {
      state: deliveryState as InvitationDelivery["state"],
      attempts: integer(deliveryRecord, "attempts"),
      lastAttemptAt: nullableString(deliveryRecord, "lastAttemptAt"),
    },
  };
}

export function parseInvitationList(value: unknown): {
  items: Invitation[];
  nextCursor: string | null;
} {
  const record = expectRecord(value);
  if (!Array.isArray(record["items"])) throw new ContractError();
  return {
    items: record["items"].map(parseInvitation),
    nextCursor: parseCursor(record["nextCursor"]),
  };
}

export function parseAcceptedInvitation(value: unknown): AcceptedInvitation {
  const record = expectRecord(value);
  if (typeof record["alreadyEnrolled"] !== "boolean") throw new ContractError();
  return {
    classId: expectString(record, "classId"),
    className: expectString(record, "className"),
    enrolledAt: expectString(record, "enrolledAt"),
    alreadyEnrolled: record["alreadyEnrolled"],
  };
}

export function parseAdminClasses(value: unknown): {
  items: AdminClass[];
  nextCursor: string | null;
} {
  const record = expectRecord(value);
  if (!Array.isArray(record["items"])) throw new ContractError();
  return {
    items: record["items"].map((item) => {
      const row = expectRecord(item);
      return {
        id: expectString(row, "id"),
        name: expectString(row, "name"),
        activeStudentCount: integer(row, "activeStudentCount"),
        taCount: integer(row, "taCount"),
      };
    }),
    nextCursor: parseCursor(record["nextCursor"]),
  };
}

export function parseTAs(value: unknown): { items: TAEntry[]; nextCursor: string | null } {
  const record = expectRecord(value);
  if (!Array.isArray(record["items"])) throw new ContractError();
  return {
    items: record["items"].map((item) => {
      const row = expectRecord(item);
      const verification = expectString(row, "verification");
      if (verification !== "verified" && verification !== "operator") throw new ContractError();
      return {
        userId: expectString(row, "userId"),
        email: expectString(row, "email"),
        displayName: expectString(row, "displayName"),
        assignedAt: expectString(row, "assignedAt"),
        verification,
      };
    }),
    nextCursor: parseCursor(record["nextCursor"]),
  };
}

export function parseTAAssignment(value: unknown): TAAssignment {
  const record = expectRecord(value);
  if (record["role"] !== "ta") throw new ContractError();
  return {
    userId: expectString(record, "userId"),
    classId: expectString(record, "classId"),
    role: "ta",
    assignedAt: expectString(record, "assignedAt"),
  };
}

export function parseTARemoval(value: unknown): TARemoval {
  const record = expectRecord(value);
  if (record["role"] !== "ta") throw new ContractError();
  return {
    userId: expectString(record, "userId"),
    classId: expectString(record, "classId"),
    role: "ta",
    removedAt: expectString(record, "removedAt"),
  };
}

export async function registerAccount(email: string): Promise<void> {
  await liveFetch({
    method: "POST",
    path: liveOnboardingApi.register,
    body: { email },
    expect: 202,
  });
}

export async function resendVerification(email: string): Promise<void> {
  await liveFetch({
    method: "POST",
    path: liveOnboardingApi.resendVerification,
    body: { email },
    expect: 202,
  });
}

export async function completeVerification(
  token: string,
  password: string,
  displayName: string,
): Promise<UserSession> {
  return parseUserSession(
    await liveFetch({
      method: "POST",
      path: liveOnboardingApi.completeVerification,
      body: { token, password, displayName },
      expect: 201,
    }),
  );
}

export async function listInvitations(
  classId: string,
  cursor: string | null = null,
): Promise<{ items: Invitation[]; nextCursor: string | null }> {
  return parseInvitationList(
    await liveFetch({
      method: "GET",
      path: withCursor(liveOnboardingApi.classInvitations(classId), cursor),
      expect: 200,
    }),
  );
}

export async function createInvitation(
  classId: string,
  email: string,
  csrfToken: string,
  idempotencyKey: string,
): Promise<Invitation> {
  return parseInvitation(
    await liveFetch({
      method: "POST",
      path: liveOnboardingApi.classInvitations(classId),
      body: { email },
      csrfToken,
      idempotencyKey,
      expect: [201, 200],
    }),
  );
}

export async function revokeInvitation(
  classId: string,
  invitationId: string,
  csrfToken: string,
  idempotencyKey: string,
): Promise<Invitation> {
  return parseInvitation(
    await liveFetch({
      method: "POST",
      path: liveOnboardingApi.revokeInvitation(classId, invitationId),
      csrfToken,
      idempotencyKey,
      expect: 200,
    }),
  );
}

export async function acceptInvitation(
  token: string,
  csrfToken: string,
  idempotencyKey: string,
): Promise<AcceptedInvitation> {
  return parseAcceptedInvitation(
    await liveFetch({
      method: "POST",
      path: liveOnboardingApi.acceptInvitation,
      body: { token },
      csrfToken,
      idempotencyKey,
      expect: 200,
    }),
  );
}

export async function listAdminClasses(
  cursor: string | null = null,
): Promise<{ items: AdminClass[]; nextCursor: string | null }> {
  return parseAdminClasses(
    await liveFetch({
      method: "GET",
      path: withCursor(liveOnboardingApi.adminClasses, cursor),
      expect: 200,
    }),
  );
}

export async function listAdminTAs(
  classId: string,
  cursor: string | null = null,
): Promise<{ items: TAEntry[]; nextCursor: string | null }> {
  return parseTAs(
    await liveFetch({
      method: "GET",
      path: withCursor(liveOnboardingApi.adminTAs(classId), cursor),
      expect: 200,
    }),
  );
}

export async function assignTA(
  classId: string,
  email: string,
  csrfToken: string,
  idempotencyKey: string,
): Promise<TAAssignment> {
  return parseTAAssignment(
    await liveFetch({
      method: "POST",
      path: liveOnboardingApi.adminTAs(classId),
      body: { email },
      csrfToken,
      idempotencyKey,
      expect: [201, 200],
    }),
  );
}

export async function removeTA(
  classId: string,
  userId: string,
  csrfToken: string,
  idempotencyKey: string,
): Promise<TARemoval> {
  return parseTARemoval(
    await liveFetch({
      method: "POST",
      path: liveOnboardingApi.adminRemoveTA(classId, userId),
      csrfToken,
      idempotencyKey,
      expect: 200,
    }),
  );
}
