import {
  ApiProblem,
  ContractError,
  expectRecord,
  expectString,
  liveFetch,
  parseCursor,
  parseMyGrade,
  parsePoints,
} from "./api";
import type { ConfirmedDeduction } from "./api";
import { appealApi } from "./appeal-paths";
import { withCursor } from "./paths";

export type AppealOutcome = "accepted" | "rejected";

export interface AppealResolution {
  readonly outcome: AppealOutcome;
  readonly reason: string;
  readonly resolvedAt: string;
  readonly resolvedBy: string;
  readonly gradeVersion: number;
}

export interface Appeal {
  readonly id: string;
  readonly deductionId: string;
  readonly labId: string;
  readonly studentId: string;
  readonly status: "pending" | AppealOutcome;
  readonly explanation: string;
  readonly revision: number;
  readonly createdAt: string;
  readonly resolution: AppealResolution | null;
}

interface DeductionDetail extends ConfirmedDeduction {
  readonly id: string;
  readonly status: "confirmed" | "removed";
  readonly evidenceLines: readonly number[];
}

export interface PublishedDeduction extends DeductionDetail {
  readonly appeal: Appeal | null;
}

export interface AppealItem extends Appeal {
  readonly deduction: DeductionDetail;
}

export interface ManualAdjustment {
  readonly amount: string;
  readonly reason: string;
  readonly adjustedAt: string;
  readonly adjustedBy: string;
}

interface FinalGrade {
  readonly grade: string;
  readonly formulaGrade: string;
  readonly gradeVersion: number;
}

export interface GradeDetail extends FinalGrade {
  readonly labId: string;
  readonly studentId: string;
  readonly publishedAt: string;
  readonly appealDeadline: string;
  readonly countedSubmissionId: string | null;
  readonly deductions: readonly PublishedDeduction[];
  readonly manualAdjustment: ManualAdjustment | null;
}

export interface GradeRow extends FinalGrade {
  readonly studentId: string;
  readonly displayName: string;
}

export interface GradeVersion extends FinalGrade {
  readonly cause: "publication" | "manual-adjustment" | "appeal-accepted";
  readonly actorId: string;
  readonly reason: string | null;
  readonly createdAt: string;
}

interface StaffGrade extends FinalGrade {
  readonly labId: string;
  readonly studentId: string;
  readonly manualAdjustment: ManualAdjustment | null;
}

export const APPEAL_REASON_LIMIT = 2000;

function expectList(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new ContractError();
  return value;
}

function positiveInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new ContractError();
  }
  return value;
}

function timestamp(record: Record<string, unknown>, key: string): string {
  const value = expectString(record, key);
  if (!Number.isFinite(Date.parse(value))) throw new ContractError();
  return value;
}

function parseAppeal(value: unknown): Appeal {
  const record = expectRecord(value);
  const status = record["status"];
  const rawResolution = record["resolution"];
  let resolution: AppealResolution | null;
  if (status === "pending" && rawResolution === null) {
    resolution = null;
  } else if (status === "accepted" || status === "rejected") {
    const resolved = expectRecord(rawResolution);
    if (resolved["outcome"] !== status) throw new ContractError();
    resolution = {
      outcome: status,
      reason: expectString(resolved, "reason"),
      resolvedAt: timestamp(resolved, "resolvedAt"),
      resolvedBy: expectString(resolved, "resolvedBy"),
      gradeVersion: positiveInteger(resolved["gradeVersion"]),
    };
    if (!resolution.reason.trim() || !resolution.resolvedBy.trim()) throw new ContractError();
  } else {
    throw new ContractError();
  }
  return {
    id: expectString(record, "id"),
    deductionId: expectString(record, "deductionId"),
    labId: expectString(record, "labId"),
    studentId: expectString(record, "studentId"),
    status,
    explanation: expectString(record, "explanation"),
    revision: positiveInteger(record["revision"]),
    createdAt: timestamp(record, "createdAt"),
    resolution,
  };
}

function parseDeduction(value: unknown): DeductionDetail {
  const record = expectRecord(value);
  const status = record["status"];
  const reason = record["reason"];
  if ((status !== "confirmed" && status !== "removed") || typeof reason !== "string") {
    throw new ContractError();
  }
  return {
    id: expectString(record, "id"),
    constraintId: expectString(record, "constraintId"),
    reason,
    amount: parsePoints(record, "amount"),
    status,
    evidenceLines: expectList(record["evidenceLines"]).map(positiveInteger),
  };
}

function checkDeductionAppeal(deduction: DeductionDetail, appeal: Appeal | null) {
  if (
    (deduction.status === "removed") !== (appeal?.status === "accepted") ||
    (appeal && appeal.deductionId !== deduction.id)
  ) {
    throw new ContractError();
  }
}

function parseManualAdjustment(value: unknown): ManualAdjustment | null {
  if (value === null) return null;
  const record = expectRecord(value);
  const amount = expectString(record, "amount");
  if (!/^[+-]?(?:10\.00|[0-9]\.\d{2})$/.test(amount)) throw new ContractError();
  return {
    amount,
    reason: expectString(record, "reason"),
    adjustedAt: timestamp(record, "adjustedAt"),
    adjustedBy: expectString(record, "adjustedBy"),
  };
}

function parseFinalGrade(record: Record<string, unknown>): FinalGrade {
  return {
    grade: parsePoints(record, "grade"),
    formulaGrade: parsePoints(record, "formulaGrade"),
    gradeVersion: positiveInteger(record["gradeVersion"]),
  };
}

export function parseGradeDetail(value: unknown): GradeDetail {
  const record = expectRecord(value);
  const { labId } = parseMyGrade(record);
  const studentId = expectString(record, "studentId");
  const finalGrade = parseFinalGrade(record);
  const deductions = expectList(record["deductions"]).map((value): PublishedDeduction => {
    const item = expectRecord(value);
    const deduction = parseDeduction(item);
    const appeal = item["appeal"] === null ? null : parseAppeal(item["appeal"]);
    checkDeductionAppeal(deduction, appeal);
    if (
      appeal &&
      ((appeal.resolution && appeal.resolution.gradeVersion > finalGrade.gradeVersion) ||
        appeal.labId !== labId ||
        appeal.studentId !== studentId)
    ) {
      throw new ContractError();
    }
    return { ...deduction, appeal };
  });
  return {
    labId,
    studentId,
    ...finalGrade,
    publishedAt: timestamp(record, "publishedAt"),
    appealDeadline: timestamp(record, "appealDeadline"),
    countedSubmissionId:
      record["countedSubmissionId"] === null ? null : expectString(record, "countedSubmissionId"),
    deductions,
    manualAdjustment: parseManualAdjustment(record["manualAdjustment"]),
  };
}

function parseStaffGrade(value: unknown, labId: string, studentId: string): StaffGrade {
  const record = expectRecord(value);
  if (record["labId"] !== labId || record["studentId"] !== studentId) throw new ContractError();
  return {
    labId,
    studentId,
    ...parseFinalGrade(record),
    manualAdjustment: parseManualAdjustment(record["manualAdjustment"]),
  };
}

function parseGradeVersion(value: unknown): GradeVersion {
  const record = expectRecord(value);
  const cause = record["cause"];
  if (cause !== "publication" && cause !== "manual-adjustment" && cause !== "appeal-accepted") {
    throw new ContractError();
  }
  return {
    ...parseFinalGrade(record),
    cause,
    actorId: expectString(record, "actorId"),
    reason: record["reason"] === null ? null : expectString(record, "reason"),
    createdAt: timestamp(record, "createdAt"),
  };
}

function parseStaffGradeDetail(value: unknown, labId: string, studentId: string) {
  const record = expectRecord(value);
  return {
    ...parseStaffGrade(record, labId, studentId),
    versions: expectList(record["versions"]).map(parseGradeVersion),
  };
}

export function isGradesNotPublished(error: unknown): boolean {
  return (
    error instanceof ApiProblem &&
    error.status === 409 &&
    error.problem.type.endsWith("/grades-not-published")
  );
}

export function myGradeDetailKey(labId: string, scope: number, studentId: string) {
  return ["live", "grade-detail", labId, scope, studentId] as const;
}

export function labAppealsKey(labId: string, scope: number) {
  return ["live", "lab-appeals", labId, scope] as const;
}

export function labGradesKey(labId: string, scope: number) {
  return ["live", "lab-grades", labId, scope] as const;
}

export async function readMyGradeDetail(
  labId: string,
  studentId: string,
  signal: AbortSignal,
): Promise<GradeDetail> {
  const grade = parseGradeDetail(
    await liveFetch({ method: "GET", path: appealApi.myGradeDetail(labId), signal, expect: 200 }),
  );
  if (grade.labId !== labId || grade.studentId !== studentId) throw new ContractError();
  return grade;
}

export async function readPublishedSource(submissionId: string, signal: AbortSignal) {
  const source = await liveFetch({
    method: "GET",
    path: appealApi.submissionSource(submissionId),
    responseType: "text",
    signal,
    expect: 200,
  });
  if (typeof source !== "string") throw new ContractError();
  return source.replaceAll("\r\n", "\n").split("\n");
}

export async function createAppeal(
  deductionId: string,
  explanation: string,
  csrfToken: string,
  idempotencyKey: string,
  owner: Pick<Appeal, "labId" | "studentId">,
): Promise<Appeal> {
  const appeal = parseAppeal(
    await liveFetch({
      method: "POST",
      path: appealApi.deductionAppeals(deductionId),
      body: { explanation },
      csrfToken,
      idempotencyKey,
      expect: 201,
    }),
  );
  if (
    appeal.deductionId !== deductionId ||
    appeal.labId !== owner.labId ||
    appeal.studentId !== owner.studentId ||
    appeal.status !== "pending" ||
    appeal.revision !== 1
  ) {
    throw new ContractError();
  }
  return appeal;
}

export async function listLabAppeals(labId: string, cursor: string | null, signal: AbortSignal) {
  const page = expectRecord(
    await liveFetch({
      method: "GET",
      path: withCursor(appealApi.labAppeals(labId), cursor),
      signal,
      expect: 200,
    }),
  );
  return {
    items: expectList(page["items"]).map((value): AppealItem => {
      const appeal = parseAppeal(value);
      const deduction = parseDeduction(expectRecord(value)["deduction"]);
      checkDeductionAppeal(deduction, appeal);
      if (appeal.labId !== labId) throw new ContractError();
      return { ...appeal, deduction };
    }),
    nextCursor: parseCursor(page["nextCursor"]),
  };
}

export async function resolveAppeal(
  appeal: Pick<Appeal, "id" | "deductionId" | "revision" | "labId" | "studentId">,
  outcome: AppealOutcome,
  reason: string,
  csrfToken: string,
) {
  const result = parseAppeal(
    await liveFetch({
      method: "POST",
      path: appealApi.resolution(appeal.deductionId, appeal.id),
      body: { expectedRevision: appeal.revision, outcome, reason },
      csrfToken,
      expect: 200,
    }),
  );
  if (
    result.id !== appeal.id ||
    result.deductionId !== appeal.deductionId ||
    result.studentId !== appeal.studentId ||
    result.labId !== appeal.labId ||
    result.revision !== appeal.revision + 1 ||
    result.status !== outcome
  ) {
    throw new ContractError();
  }
  return result;
}

export async function listLabGrades(labId: string, cursor: string | null, signal: AbortSignal) {
  const page = expectRecord(
    await liveFetch({
      method: "GET",
      path: withCursor(appealApi.labGrades(labId), cursor),
      signal,
      expect: 200,
    }),
  );
  return {
    items: expectList(page["items"]).map((value): GradeRow => {
      const row = expectRecord(value);
      return {
        ...parseFinalGrade(row),
        studentId: expectString(row, "studentId"),
        displayName: expectString(row, "displayName"),
      };
    }),
    nextCursor: parseCursor(page["nextCursor"]),
  };
}

export async function readStudentGrade(labId: string, studentId: string, signal: AbortSignal) {
  return parseStaffGradeDetail(
    await liveFetch({
      method: "GET",
      path: appealApi.studentGrade(labId, studentId),
      signal,
      expect: 200,
    }),
    labId,
    studentId,
  );
}

export async function adjustStudentGrade(
  grade: Pick<StaffGrade, "labId" | "studentId" | "gradeVersion">,
  targetGrade: string,
  reason: string,
  csrfToken: string,
) {
  const result = await liveFetch({
    method: "PUT",
    path: appealApi.gradeAdjustment(grade.labId, grade.studentId),
    body: { expectedGradeVersion: grade.gradeVersion, targetGrade, reason },
    csrfToken,
    expect: 200,
  });
  return parseStaffGradeDetail(result, grade.labId, grade.studentId);
}
