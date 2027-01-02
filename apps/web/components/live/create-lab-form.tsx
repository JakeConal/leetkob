"use client";

import Link from "next/link";
import { parseLabBudget } from "../../lib/live/guardrails";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";

import { ApiProblem, ContractError, createLab, getCurrentUser } from "../../lib/live/api";
import {
  MAX_CONSTRAINT_FILE_BYTES,
  MAX_IMPORT_CONSTRAINTS,
  parseConstraintFile,
  type LabConstraintImport,
} from "../../lib/live/constraint-file";
import {
  MAX_IMPORT_TESTS,
  MAX_TEST_FILE_BYTES,
  parseTestFile,
  type LabTestImport,
} from "../../lib/live/test-file";
import { highlightJson } from "../../lib/syntax-tokens";
import { SyntaxSpans } from "../syntax-spans";
import { LiveError, LiveNotFound } from "./live-status";
import { RolePanel } from "./role-gate";
import { useLabFile } from "./use-lab-file";
import { useLiveSession } from "./live-shell";

function toIso(local: string): string | null {
  if (local.trim().length === 0) return null;
  const time = new Date(local);
  if (Number.isNaN(time.getTime())) return null;
  return time.toISOString();
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function formatPoints(points: number): string {
  return Number.isInteger(points) ? String(points) : points.toFixed(2);
}

const CONSTRAINT_FILE_FORMAT = `{
  "constraints": [
    {
      "id": "C1",
      "text": "Do not call \`std::sort\`.",
      "deduction": 3
    }
  ]
}`;

const TEST_FILE_FORMAT = `{
  "tests": [
    {
      "id": "sample-1",
      "input": "4\\n9 1 4 2\\n",
      "expectedOutput": "1 2 4 9\\n",
      "sample": true
    }
  ]
}`;

type DraftRule = Omit<LabConstraintImport, "deduction"> & { readonly deduction: string };

function readRules(text: string): DraftRule[] {
  return parseConstraintFile(text).map((rule) => ({ ...rule, deduction: String(rule.deduction) }));
}

function points(value: string) {
  const normalized = value.trim().replace(",", ".");
  return /^\d{1,2}(?:\.\d{1,2})?$/.test(normalized) && Number(normalized) <= 10
    ? Number(normalized)
    : null;
}

export function CreateLabForm({ classId }: { readonly classId: string }) {
  const session = useLiveSession();
  const router = useRouter();
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const signedOut = me.error instanceof ApiProblem && me.error.status === 401;
  useEffect(() => {
    if (signedOut) router.replace("/live");
  }, [router, signedOut]);
  const [title, setTitle] = useState("");
  const [statement, setStatement] = useState("");
  const [opensAt, setOpensAt] = useState("");
  const [deadline, setDeadline] = useState("");
  const [budgetUsd, setBudgetUsd] = useState("0.25");
  const [cpuSeconds, setCpuSeconds] = useState("1");
  const [memoryMiB, setMemoryMiB] = useState("256");
  const rules = useLabFile(
    readRules,
    MAX_CONSTRAINT_FILE_BYTES,
    "The constraints file must be at most 1 MiB.",
  );
  const cases = useLabFile(
    parseTestFile,
    MAX_TEST_FILE_BYTES,
    "The test file must be at most 10 MiB.",
  );
  const reading = rules.reading || cases.reading;
  const invalidPoints = rules.rows.some((rule) => points(rule.deduction) === null);
  const blocked = reading || !!rules.error || !!cases.error || invalidPoints;
  const lastRequest = useRef<{ body: string; key: string } | null>(null);
  const [formError, setFormError] = useState<unknown>(null);
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blocked || created) return;
    setFormError(null);
    if (session.csrfToken === null) {
      setFormError(new Error("Sign in again before creating a lab."));
      return;
    }
    const opens = toIso(opensAt);
    const closes = toIso(deadline);
    if (title.trim() === "" || statement.trim() === "") {
      setFormError(new Error("Enter a title and a statement."));
      return;
    }
    if (
      Array.from(title.trim()).length > 200 ||
      new TextEncoder().encode(statement).length > 65536
    ) {
      setFormError(
        new Error("Use at most 200 characters for the title and 64 KiB for the statement."),
      );
      return;
    }
    if (opens === null || closes === null) {
      setFormError(new Error("Enter an opening time and a deadline."));
      return;
    }
    if (Date.parse(closes) <= Date.parse(opens)) {
      setFormError(new Error("The deadline must be after the opening time."));
      return;
    }
    if (rules.rows.length === 0) {
      setFormError(new Error("Import a constraints file with at least one rule."));
      return;
    }
    const budgetCapMicros = parseLabBudget(budgetUsd);
    if (budgetCapMicros === null) {
      setFormError(
        new Error("Enter a lab budget from USD 0.000001 to 0.25 with up to six decimal places."),
      );
      return;
    }
    const cpu = Number(cpuSeconds);
    const memory = Number(memoryMiB);
    if (!Number.isInteger(cpu) || cpu < 1 || cpu > 5) {
      setFormError(new Error("CPU must be a whole number of seconds from 1 to 5."));
      return;
    }
    if (!Number.isInteger(memory) || memory < 64 || memory > 512) {
      setFormError(new Error("Memory must be a whole number of MiB from 64 to 512."));
      return;
    }
    if (cases.rows.length === 0) {
      setFormError(new Error("Import a test file with at least one test."));
      return;
    }
    setPending(true);
    try {
      const body = {
        title: title.trim(),
        statement,
        opensAt: opens,
        deadline: closes,
        constraints: rules.rows.map(({ id, text, deduction }) => ({
          id,
          text,
          deduction: points(deduction),
        })),
        tests: cases.rows,
        limits: { cpuSeconds: cpu, memoryMiB: memory, budgetCapMicros },
      };
      // The server fingerprints the exact JSON. Keep the key only in this mounted form.
      const serialized = JSON.stringify(body);
      if (lastRequest.current?.body !== serialized) {
        lastRequest.current = { body: serialized, key: crypto.randomUUID() };
      }
      const lab = await createLab(classId, body, session.csrfToken, lastRequest.current.key);
      if (
        lab.classId !== classId.toLowerCase() ||
        lab.title !== body.title ||
        !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(lab.id)
      ) {
        throw new ContractError();
      }
      setCreated({ id: lab.id, title: lab.title });
    } catch (error) {
      setFormError(
        error instanceof ApiProblem && error.status < 500
          ? error
          : new Error(
              "Lab creation could not be confirmed. Retry without changes to recover the same lab, or check the class before editing.",
            ),
      );
    } finally {
      setPending(false);
    }
  }

  if (!session.ready || session.closing || me.isPending) {
    return <p className="live-loading">Loading…</p>;
  }
  if (signedOut) return <p className="live-muted">Sign in required.</p>;
  if (!me.isSuccess) return <LiveError error={me.error} />;
  if (me.data.user.role === "admin") {
    return (
      <section className="live-page" aria-labelledby="admin-create-heading">
        <header className="live-page-head">
          <div className="live-heading-group">
            <p className="live-role-badge">Administrator view</p>
            <h1 id="admin-create-heading">Create lab</h1>
            <p className="live-muted">
              Lab authoring is reserved for the class’s assigned teaching assistant. Administrators
              can inspect existing labs and review evidence without changing them.
            </p>
          </div>
        </header>
        <div className="live-release-actions">
          <Link className="live-button" href={`/live/classes/${classId}`}>
            Back to class labs
          </Link>
        </div>
      </section>
    );
  }
  if (me.data.user.role !== "ta") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="Create lab"
        detail="Only the teaching assistant assigned to a class can create its labs. Students open existing labs; administrators manage TA access."
      />
    );
  }

  const assignedClass = me.data.classes.find((item) => item.id === classId.toLowerCase());
  if (!assignedClass) return <LiveNotFound />;

  return (
    <form
      className="live-page live-form"
      onChange={() => {
        setCreated(null);
        setFormError(null);
      }}
      onSubmit={(event) => void onSubmit(event)}
    >
      <nav className="live-crumbs" aria-label="Breadcrumb">
        <Link href="/live/classes">Classes</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/live/classes/${classId}`}>Labs</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Create lab</span>
      </nav>
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className="live-role-badge">Teaching assistant view</p>
          <h1>Create lab</h1>
          <p className="live-muted">
            <strong>{assignedClass.name} · </strong>
            Set the problem and schedule, then import the constraints and tests.
          </p>
        </div>
        <Link className="live-button live-button-secondary" href={`/live/classes/${classId}`}>
          Back to class labs
        </Link>
      </header>
      <nav className="live-form-index" aria-label="Lab setup sections">
        <a href="#lab-problem">
          <span aria-hidden="true">01</span> Problem
        </a>
        <a href="#lab-schedule">
          <span aria-hidden="true">02</span> Schedule & limits
        </a>
        <a href="#lab-constraints">
          <span aria-hidden="true">03</span> Constraints
        </a>
        <a href="#lab-tests">
          <span aria-hidden="true">04</span> Tests
        </a>
      </nav>
      <fieldset className="live-choice" disabled={pending} id="lab-problem">
        <legend>Problem</legend>
        <label className="live-field" htmlFor="lab-title">
          Title
          <input
            id="lab-title"
            value={title}
            required
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="live-field" htmlFor="lab-statement">
          Statement
          <textarea
            id="lab-statement"
            value={statement}
            required
            rows={8}
            onChange={(event) => setStatement(event.target.value)}
          />
        </label>
      </fieldset>
      <fieldset className="live-choice" disabled={pending} id="lab-schedule">
        <legend>Schedule and limits</legend>
        <p className="live-hint">Opening time and deadline use your device’s local time.</p>
        <div className="live-panels">
          <label className="live-field" htmlFor="lab-opens">
            Opens
            <input
              id="lab-opens"
              type="datetime-local"
              required
              value={opensAt}
              onChange={(event) => setOpensAt(event.target.value)}
            />
          </label>
          <label className="live-field" htmlFor="lab-deadline">
            Deadline
            <input
              id="lab-deadline"
              type="datetime-local"
              required
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
            />
          </label>
        </div>
        <div className="live-panels">
          <label className="live-field" htmlFor="lab-cpu">
            CPU seconds (1–5)
            <input
              id="lab-cpu"
              inputMode="numeric"
              value={cpuSeconds}
              onChange={(event) => setCpuSeconds(event.target.value)}
            />
          </label>
          <label className="live-field" htmlFor="lab-memory">
            Memory MiB (64–512)
            <input
              id="lab-memory"
              inputMode="numeric"
              value={memoryMiB}
              onChange={(event) => setMemoryMiB(event.target.value)}
            />
          </label>
        </div>
        <label className="live-field" htmlFor="lab-budget">
          Model budget for the whole lab (USD)
          <input
            id="lab-budget"
            inputMode="decimal"
            required
            aria-describedby="lab-budget-help"
            value={budgetUsd}
            onChange={(event) => setBudgetUsd(event.target.value)}
          />
        </label>
        <p className="live-muted" id="lab-budget-help">
          Enter 0.000001 to 0.25. If the next request would exceed the remaining budget, the checker
          sends the constraint to you for review.
        </p>
      </fieldset>
      <ConstraintFileImport
        disabled={pending}
        fileName={rules.name}
        constraints={rules.rows}
        error={rules.error}
        onDeduction={(id, deduction) =>
          rules.setRows((rows) =>
            rows.map((rule) => (rule.id === id ? { ...rule, deduction } : rule)),
          )
        }
        onImport={(file) => {
          setCreated(null);
          void rules.select(file);
        }}
        onClear={() => {
          setCreated(null);
          rules.clear();
        }}
      />
      <TestFileImport
        disabled={pending}
        fileName={cases.name}
        tests={cases.rows}
        error={cases.error}
        onImport={(file) => {
          setCreated(null);
          void cases.select(file);
        }}
        onClear={() => {
          setCreated(null);
          cases.clear();
        }}
      />
      {reading ? <p role="status">Reading lab files…</p> : null}
      {invalidPoints ? (
        <p role="alert" className="live-alert">
          Enter a deduction from 0 to 10 with up to two decimal places for each constraint.
        </p>
      ) : null}
      {formError ? <LiveError error={formError} /> : null}
      {created ? (
        <div className="live-authoring-result">
          <p role="status">Created {created.title}.</p>
          <Link className="live-button live-button-secondary" href={`/live/labs/${created.id}`}>
            Open lab
          </Link>
        </div>
      ) : null}
      <div className="live-submit-bar">
        <span className="live-hint">Students can see sample tests. Hidden tests stay private.</span>
        <button
          className="live-button"
          type="submit"
          disabled={pending || blocked || created !== null || session.csrfToken === null}
        >
          {pending ? "Creating…" : "Create lab"}
        </button>
      </div>
    </form>
  );
}

function ConstraintFileImport({
  disabled,
  onDeduction,
  fileName,
  constraints,
  error,
  onImport,
  onClear,
}: {
  readonly fileName: string;
  readonly constraints: readonly DraftRule[];
  readonly onDeduction: (id: string, deduction: string) => void;
  readonly error: string | null;
  readonly onImport: (file: File) => void;
  readonly onClear: () => void;
  readonly disabled: boolean;
}) {
  const fileInput = useRef<HTMLInputElement | null>(null);
  const totalDeduction = constraints.reduce(
    (total, constraint) => total + (points(constraint.deduction) ?? NaN),
    0,
  );

  useEffect(() => {
    if (error !== null && fileInput.current !== null) fileInput.current.value = "";
  }, [error]);

  function clearImportedConstraints() {
    onClear();
    if (fileInput.current !== null) fileInput.current.value = "";
  }

  return (
    <fieldset className="live-choice" disabled={disabled} id="lab-constraints">
      <legend>Constraint file</legend>
      <p className="live-hint">
        Import one JSON file with the deduction rules for this lab. Each constraint has{" "}
        <code>id</code>, <code>text</code> and <code>deduction</code> from 0 to 10. You can edit
        each deduction below. Rules that start with “Do not use” or “Do not call”, with banned names
        in backticks, are checked by code; other rules are checked by the model and confirmed by a
        TA.
      </p>
      <div className="live-import-upload">
        <ImportDropzone
          id="lab-constraints-file"
          label="Drop a JSON constraints file here"
          emptyHint="or choose a file · JSON"
          fileName={fileName}
          onImport={onImport}
          inputRef={fileInput}
        />
        <a
          className="live-button live-button-secondary"
          href="/constraint-file-example.json"
          download
        >
          Download example JSON
        </a>
      </div>
      <details className="live-format-help">
        <summary>Constraint file format</summary>
        <pre className="code-block" tabIndex={0} aria-label="Constraint file format example">
          <SyntaxSpans tokens={highlightJson(CONSTRAINT_FILE_FORMAT)} />
        </pre>
        <p className="live-hint">
          A bare array of constraint objects also works. IDs must start with a letter, use only
          letters, numbers, &quot;_&quot; or &quot;-&quot;, and be unique.
        </p>
      </details>
      {error ? (
        <p className="live-alert" role="alert">
          {error}
        </p>
      ) : null}
      {constraints.length === 0 ? (
        <p className="live-empty">No constraints imported yet. A lab needs at least one rule.</p>
      ) : (
        <>
          <div className="live-import-summary" role="status" aria-label="Imported constraints">
            <strong>
              {constraints.length} {constraints.length === 1 ? "constraint" : "constraints"}
            </strong>
            <span>{fileName}</span>
            <span>limit {MAX_IMPORT_CONSTRAINTS}</span>
            {Number.isFinite(totalDeduction) ? (
              <span>{formatPoints(totalDeduction)} total deduction</span>
            ) : null}
          </div>
          <div className="live-table-wrap live-import-preview live-constraints-preview">
            <table className="live-table">
              <caption>Imported constraints</caption>
              <thead>
                <tr>
                  <th scope="col">Constraint</th>
                  <th scope="col">Deduction</th>
                  <th scope="col">Text</th>
                </tr>
              </thead>
              <tbody>
                {constraints.map((constraint) => (
                  <tr key={constraint.id}>
                    <th scope="row">{constraint.id}</th>
                    <td>
                      <input
                        type="text"
                        aria-label={`Deduction for ${constraint.id}`}
                        aria-invalid={points(constraint.deduction) === null}
                        inputMode="decimal"
                        value={constraint.deduction}
                        onChange={(event) => onDeduction(constraint.id, event.target.value)}
                      />
                    </td>
                    <td title={constraint.text}>{constraint.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="live-button live-button-secondary"
            type="button"
            onClick={clearImportedConstraints}
          >
            Remove imported constraints
          </button>
        </>
      )}
    </fieldset>
  );
}

function TestFileImport({
  disabled,
  fileName,
  tests,
  error,
  onImport,
  onClear,
}: {
  readonly fileName: string;
  readonly tests: readonly LabTestImport[];
  readonly error: string | null;
  readonly onImport: (file: File) => void;
  readonly onClear: () => void;
  readonly disabled: boolean;
}) {
  const encoder = new TextEncoder();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const samples = tests.filter((test) => test.sample).length;
  const payloadBytes = tests.reduce(
    (total, test) =>
      total + encoder.encode(test.input).length + encoder.encode(test.expectedOutput).length,
    0,
  );

  useEffect(() => {
    if (error !== null && fileInput.current !== null) fileInput.current.value = "";
  }, [error]);

  function clearImportedTests() {
    onClear();
    if (fileInput.current !== null) fileInput.current.value = "";
  }

  return (
    <fieldset className="live-choice" disabled={disabled} id="lab-tests">
      <legend>Test file</legend>
      <p className="live-hint">
        Import one JSON file with the tests for this lab. Each test has <code>id</code>,{" "}
        <code>input</code>, <code>expectedOutput</code> and <code>sample</code>. Use{" "}
        <code>sample: true</code> for a visible example and <code>false</code> for a hidden test.
        Extra top-level fields are ignored.
      </p>
      <div className="live-import-upload">
        <ImportDropzone
          id="lab-tests-file"
          label="Drop a JSON test file here"
          emptyHint="or choose a file · JSON"
          fileName={fileName}
          onImport={onImport}
          inputRef={fileInput}
        />
        <a className="live-button live-button-secondary" href="/test-file-example.json" download>
          Download example JSON
        </a>
      </div>
      <details className="live-format-help">
        <summary>Test file format</summary>
        <pre className="code-block" tabIndex={0} aria-label="Test file format example">
          <SyntaxSpans tokens={highlightJson(TEST_FILE_FORMAT)} />
        </pre>
        <p className="live-hint">
          A bare array of test objects also works. IDs must be unique and at most 64 characters;
          input and expected output may be empty.
        </p>
      </details>
      {error ? (
        <p className="live-alert" role="alert">
          {error}
        </p>
      ) : null}
      {tests.length === 0 ? (
        <p className="live-empty">No tests imported yet. A lab needs at least one test.</p>
      ) : (
        <>
          <div className="live-import-summary" role="status" aria-label="Imported tests">
            <strong>
              {tests.length} {tests.length === 1 ? "test" : "tests"}
            </strong>
            <span>{fileName}</span>
            <span>limit {MAX_IMPORT_TESTS}</span>
            <span>{samples} sample</span>
            <span>{tests.length - samples} hidden</span>
            <span>{formatBytes(payloadBytes)} / 10 MiB payload</span>
          </div>
          {samples === 0 ? (
            <p className="live-hint">
              This file has no sample tests. Students will not see a worked example.
            </p>
          ) : null}
          <div className="live-table-wrap live-import-preview live-tests-preview">
            <table className="live-table">
              <caption>Imported tests</caption>
              <thead>
                <tr>
                  <th scope="col">Test</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Input</th>
                  <th scope="col">Expected output</th>
                </tr>
              </thead>
              <tbody>
                {tests.map((test) => (
                  <tr key={test.id}>
                    <th scope="row">{test.id}</th>
                    <td>
                      <span
                        className={`live-status ${test.sample ? "live-status--ok" : "live-status--info"}`}
                      >
                        {test.sample ? "Sample" : "Hidden"}
                      </span>
                    </td>
                    <td>{formatBytes(encoder.encode(test.input).length)}</td>
                    <td>{formatBytes(encoder.encode(test.expectedOutput).length)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="live-button live-button-secondary"
            type="button"
            onClick={clearImportedTests}
          >
            Remove imported tests
          </button>
        </>
      )}
    </fieldset>
  );
}

function ImportDropzone({
  id,
  label,
  emptyHint,
  fileName,
  onImport,
  inputRef,
}: {
  readonly id: string;
  readonly label: string;
  readonly emptyHint: string;
  readonly fileName: string;
  readonly onImport: (file: File) => void;
  readonly inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <label
      className={`live-dropzone${dragging ? " is-dragging" : ""}`}
      htmlFor={id}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file !== undefined && !inputRef.current?.matches(":disabled")) onImport(file);
      }}
    >
      <input
        id={id}
        ref={inputRef}
        className="live-visually-hidden"
        type="file"
        accept="application/json,.json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file !== undefined) onImport(file);
        }}
      />
      <span className="live-dropzone-title">{fileName === "" ? label : "Replace the file"}</span>
      <span className="live-dropzone-hint">{fileName === "" ? emptyHint : fileName}</span>
    </label>
  );
}
