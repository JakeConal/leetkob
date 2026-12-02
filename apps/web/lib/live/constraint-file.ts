export interface LabConstraintImport {
  readonly id: string;
  readonly text: string;
  readonly deduction: number;
}

export const MAX_IMPORT_CONSTRAINTS = 20;
export const MAX_CONSTRAINT_TEXT_LENGTH = 4096;
export const MAX_CONSTRAINT_FILE_BYTES = 1024 * 1024;

const CONSTRAINT_ID = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const DEDUCTION_FORMAT = /^\d{1,2}(\.\d{1,2})?$/;

export class ConstraintFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConstraintFileError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => key in value);
}

/**
 * Reads the TA-facing JSON constraint file. A bare array is accepted as a
 * shortcut, but the documented shape is `{ "constraints": [...] }`. The fields
 * match the create-lab API; extra top-level fields are ignored.
 */
export function parseConstraintFile(text: string): LabConstraintImport[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, "")) as unknown;
  } catch {
    throw new ConstraintFileError("The constraints file is not valid JSON.");
  }

  const rawConstraints = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed["constraints"])
      ? parsed["constraints"]
      : null;
  if (rawConstraints === null) {
    throw new ConstraintFileError(
      'Use a JSON object with a "constraints" array, or a JSON array of constraint objects.',
    );
  }
  if (rawConstraints.length === 0) {
    throw new ConstraintFileError("The constraints file has no constraints.");
  }
  if (rawConstraints.length > MAX_IMPORT_CONSTRAINTS) {
    throw new ConstraintFileError(
      `A constraints file can contain at most ${MAX_IMPORT_CONSTRAINTS} constraints.`,
    );
  }

  const seen = new Set<string>();
  const constraints: LabConstraintImport[] = [];

  for (let index = 0; index < rawConstraints.length; index += 1) {
    const raw = rawConstraints[index];
    const label = `Constraint ${index + 1}`;
    if (!isRecord(raw)) {
      throw new ConstraintFileError(`${label} must be an object.`);
    }
    if (!exactKeys(raw, ["id", "text", "deduction"])) {
      throw new ConstraintFileError(`${label} must contain only id, text and deduction.`);
    }
    if (typeof raw["id"] !== "string") {
      throw new ConstraintFileError(`${label} needs a string id.`);
    }
    const id = raw["id"].trim();
    if (!CONSTRAINT_ID.test(id)) {
      throw new ConstraintFileError(
        `${label} id must start with a letter and use only letters, numbers, "_" or "-" (max 32 characters).`,
      );
    }
    if (seen.has(id)) {
      throw new ConstraintFileError(`Constraint id "${id}" is used more than once.`);
    }
    if (typeof raw["text"] !== "string" || raw["text"].trim() === "") {
      throw new ConstraintFileError(`${label} needs nonempty text.`);
    }
    const textLength = Array.from(raw["text"]).length;
    if (textLength > MAX_CONSTRAINT_TEXT_LENGTH) {
      throw new ConstraintFileError(
        `${label} text is longer than ${MAX_CONSTRAINT_TEXT_LENGTH} characters.`,
      );
    }
    if (typeof raw["deduction"] !== "number" || !Number.isFinite(raw["deduction"])) {
      throw new ConstraintFileError(`${label} needs a numeric deduction from 0 to 10.`);
    }
    if (
      raw["deduction"] < 0 ||
      raw["deduction"] > 10 ||
      !DEDUCTION_FORMAT.test(String(raw["deduction"]))
    ) {
      throw new ConstraintFileError(
        `${label} deduction must be from 0 to 10 with at most two decimal places.`,
      );
    }

    seen.add(id);
    constraints.push({
      id,
      text: raw["text"],
      deduction: raw["deduction"],
    });
  }

  return constraints;
}
