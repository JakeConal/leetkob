export interface LabTestImport {
  readonly id: string;
  readonly input: string;
  readonly expectedOutput: string;
  readonly sample: boolean;
}

export const MAX_IMPORT_TESTS = 500;
export const MAX_TEST_ID_LENGTH = 64;
export const MAX_TEST_PAYLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_TEST_FILE_BYTES = 10 * 1024 * 1024;

export class TestFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TestFileError";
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
 * Reads the TA-facing JSON test file. A bare array is accepted as a shortcut,
 * but the documented shape is `{ "tests": [...] }`. Each entry uses the same
 * fields as the create-lab API so the request needs no lossy conversion.
 *
 * Other top-level fields are ignored, which lets a TA import a full lab export
 * such as `scripts/e2e/data.json`.
 */
export function parseTestFile(text: string): LabTestImport[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, "")) as unknown;
  } catch {
    throw new TestFileError("The test file is not valid JSON.");
  }

  const rawTests = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed["tests"])
      ? parsed["tests"]
      : null;
  if (rawTests === null) {
    throw new TestFileError(
      'Use a JSON object with a "tests" array, or a JSON array of test objects.',
    );
  }
  if (rawTests.length === 0) {
    throw new TestFileError("The test file has no tests.");
  }
  if (rawTests.length > MAX_IMPORT_TESTS) {
    throw new TestFileError(`A test file can contain at most ${MAX_IMPORT_TESTS} tests.`);
  }

  const encoder = new TextEncoder();
  const seen = new Set<string>();
  let payloadBytes = 0;
  const tests: LabTestImport[] = [];

  for (let index = 0; index < rawTests.length; index += 1) {
    const raw = rawTests[index];
    const label = `Test ${index + 1}`;
    if (!isRecord(raw)) {
      throw new TestFileError(`${label} must be an object.`);
    }
    if (!exactKeys(raw, ["id", "input", "expectedOutput", "sample"])) {
      throw new TestFileError(`${label} must contain only id, input, expectedOutput and sample.`);
    }
    if (typeof raw["id"] !== "string" || raw["id"].trim() === "") {
      throw new TestFileError(`${label} needs a nonempty id.`);
    }
    const id = raw["id"].trim();
    if (Array.from(id).length > MAX_TEST_ID_LENGTH) {
      throw new TestFileError(`${label} has an id longer than ${MAX_TEST_ID_LENGTH} characters.`);
    }
    if (seen.has(id)) {
      throw new TestFileError(`Test id "${id}" is used more than once.`);
    }
    if (typeof raw["input"] !== "string") {
      throw new TestFileError(`${label} needs a string input.`);
    }
    if (typeof raw["expectedOutput"] !== "string") {
      throw new TestFileError(`${label} needs a string expectedOutput.`);
    }
    if (typeof raw["sample"] !== "boolean") {
      throw new TestFileError(`${label} needs sample set to true or false.`);
    }

    payloadBytes +=
      encoder.encode(raw["input"]).length + encoder.encode(raw["expectedOutput"]).length;
    if (payloadBytes > MAX_TEST_PAYLOAD_BYTES) {
      throw new TestFileError("The test input and output payload must be at most 10 MiB.");
    }

    seen.add(id);
    tests.push({
      id,
      input: raw["input"],
      expectedOutput: raw["expectedOutput"],
      sample: raw["sample"],
    });
  }

  return tests;
}
