"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { ApiProblem, createLab, getCurrentUser } from "../../lib/live/api";
import {
  MAX_IMPORT_TESTS,
  MAX_TEST_FILE_BYTES,
  parseTestFile,
  type LabTestImport,
} from "../../lib/live/test-file";
import { LiveError } from "./live-status";
import { RolePanel } from "./role-gate";
import { useLiveSession } from "./live-shell";

interface ConstraintDraft {
  readonly id: string;
  readonly text: string;
  readonly deduction: string;
}

const emptyConstraint = (): ConstraintDraft => ({ id: "", text: "", deduction: "" });

function parseDeduction(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (value < 0 || value > 10) return null;
  return value;
}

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

export function CreateLabForm({ classId }: { readonly classId: string }) {
  const session = useLiveSession();
  const router = useRouter();
  const me = useQuery({
    queryKey: ["live", "me"],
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
  const [cpuSeconds, setCpuSeconds] = useState("1");
  const [memoryMiB, setMemoryMiB] = useState("256");
  const [constraints, setConstraints] = useState<[ConstraintDraft, ConstraintDraft]>([
    emptyConstraint(),
    emptyConstraint(),
  ]);
  const [tests, setTests] = useState<LabTestImport[]>([]);
  const [testFileName, setTestFileName] = useState("");
  const [testError, setTestError] = useState<string | null>(null);
  const [formError, setFormError] = useState<unknown>(null);
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);
  const [pending, setPending] = useState(false);

  function updateConstraint(index: 0 | 1, patch: Partial<ConstraintDraft>) {
    setConstraints((current) => {
      const next: [ConstraintDraft, ConstraintDraft] = [...current];
      const row = next[index];
      next[index] = { ...row, ...patch };
      return next;
    });
  }

  async function importTests(file: File) {
    setTestError(null);
    if (file.size > MAX_TEST_FILE_BYTES) {
      setTestError("The test file must be at most 10 MiB.");
      return;
    }
    try {
      const imported = parseTestFile(await file.text());
      setTests(imported);
      setTestFileName(file.name);
    } catch (failure) {
      setTestError(failure instanceof Error ? failure.message : "The test file could not be read.");
    }
  }

  function clearTests() {
    setTests([]);
    setTestFileName("");
    setTestError(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreated(null);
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
    if (opens === null || closes === null) {
      setFormError(new Error("Enter an opening time and a deadline."));
      return;
    }
    if (Date.parse(closes) <= Date.parse(opens)) {
      setFormError(new Error("The deadline must be after the opening time."));
      return;
    }
    const parsedConstraints = [];
    for (const row of constraints) {
      const deduction = parseDeduction(row.deduction);
      if (row.id.trim() === "" || row.text.trim() === "" || deduction === null) {
        setFormError(new Error("Each constraint needs an id, text, and a deduction from 0 to 10."));
        return;
      }
      parsedConstraints.push({ id: row.id.trim(), text: row.text.trim(), deduction });
    }
    if (parsedConstraints[0]?.id === parsedConstraints[1]?.id) {
      setFormError(new Error("Constraint ids must be different."));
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
    if (tests.length === 0) {
      setFormError(new Error("Import a test file with at least one test."));
      return;
    }
    setPending(true);
    try {
      const lab = await createLab(
        classId,
        {
          title: title.trim(),
          statement,
          opensAt: opens,
          deadline: closes,
          constraints: parsedConstraints,
          tests,
          limits: { cpuSeconds: cpu, memoryMiB: memory },
        },
        session.csrfToken,
        crypto.randomUUID(),
      );
      setCreated({ id: lab.id, title: lab.title });
    } catch (error) {
      setCreated(null);
      setFormError(error);
    } finally {
      setPending(false);
    }
  }

  if (!session.ready || session.closing || me.isPending) {
    return <p className="live-loading">Loading…</p>;
  }
  if (signedOut) return <p className="live-muted">Sign in required.</p>;
  if (!me.isSuccess) return <LiveError error={me.error} />;
  if (me.data.user.role !== "ta") {
    return (
      <RolePanel
        role={me.data.user.role}
        title="Create lab"
        detail="Only the teaching assistant assigned to a class can create its labs. Students open existing labs; administrators manage TA access."
      />
    );
  }

  return (
    <form className="live-page live-form" onSubmit={(event) => void onSubmit(event)}>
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
            The lab is created only when the API accepts it. An error leaves this form in place.
          </p>
        </div>
      </header>
      {formError ? <LiveError error={formError} /> : null}
      {created ? (
        <p role="status">
          Created {created.title}. <Link href={`/live/labs/${created.id}`}>Open lab</Link>
        </p>
      ) : null}
      <fieldset className="live-choice">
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
      <fieldset className="live-choice">
        <legend>Schedule and limits</legend>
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
      </fieldset>
      {constraints.map((row, index) => (
        <fieldset className="live-choice" key={index}>
          <legend>Constraint {index + 1}</legend>
          <p className="live-hint">
            Text that starts with “Do not use” or “Do not call”, with banned names in backticks, is
            decided by code. Any other constraint is checked by the model and confirmed by a TA.
          </p>
          <div className="live-constraint-grid">
            <label className="live-field" htmlFor={`constraint-id-${index}`}>
              Id
              <input
                id={`constraint-id-${index}`}
                value={row.id}
                onChange={(event) => updateConstraint(index as 0 | 1, { id: event.target.value })}
              />
            </label>
            <label className="live-field" htmlFor={`constraint-text-${index}`}>
              Text
              <textarea
                id={`constraint-text-${index}`}
                rows={3}
                value={row.text}
                onChange={(event) => updateConstraint(index as 0 | 1, { text: event.target.value })}
              />
            </label>
            <label className="live-field" htmlFor={`constraint-deduction-${index}`}>
              Deduction
              <input
                id={`constraint-deduction-${index}`}
                inputMode="decimal"
                value={row.deduction}
                onChange={(event) =>
                  updateConstraint(index as 0 | 1, { deduction: event.target.value })
                }
              />
            </label>
          </div>
        </fieldset>
      ))}
      <TestFileImport
        fileName={testFileName}
        tests={tests}
        error={testError}
        onImport={(file) => void importTests(file)}
        onClear={clearTests}
      />
      <div className="live-submit-bar">
        <span className="live-hint">Hidden tests are never shown to students.</span>
        <button
          className="live-button"
          type="submit"
          disabled={pending || session.csrfToken === null}
        >
          {pending ? "Creating…" : "Create lab"}
        </button>
      </div>
    </form>
  );
}

function TestFileImport({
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
}) {
  const encoder = new TextEncoder();
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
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
    <fieldset className="live-choice">
      <legend>Test file</legend>
      <p className="live-hint">
        Import one JSON file with the tests for this lab. Each test has <code>id</code>,{" "}
        <code>input</code>, <code>expectedOutput</code> and <code>sample</code>. Use{" "}
        <code>sample: true</code> for a visible example and <code>false</code> for a hidden test.
        Extra top-level fields are ignored.
      </p>
      <div className="live-test-upload">
        <label
          className={`live-dropzone${dragging ? " is-dragging" : ""}`}
          htmlFor="lab-tests-file"
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file !== undefined) onImport(file);
          }}
        >
          <input
            id="lab-tests-file"
            ref={fileInput}
            className="live-visually-hidden"
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file !== undefined) onImport(file);
            }}
          />
          <span className="live-dropzone-title">
            {fileName === "" ? "Drop a JSON test file here" : "Replace the test file"}
          </span>
          <span className="live-dropzone-hint">
            {fileName === "" ? "or choose a file · JSON" : fileName}
          </span>
        </label>
        <a className="live-button live-button-secondary" href="/test-file-example.json" download>
          Download example JSON
        </a>
      </div>
      <details className="live-format-help">
        <summary>Test file format</summary>
        <pre className="code-block" tabIndex={0} aria-label="Test file format example">
          {TEST_FILE_FORMAT}
        </pre>
        <p className="live-hint">
          A bare array of test objects also works. IDs must be unique and at most 64 characters;
          input and expected output may be empty.
        </p>
      </details>
      {error ? (
        <p className="live-alert" role="alert">
          {error}
          {tests.length > 0 ? " Previously imported tests were kept." : ""}
        </p>
      ) : null}
      {tests.length === 0 ? (
        <p className="live-empty">No tests imported yet. A lab needs at least one test.</p>
      ) : (
        <>
          <div className="live-test-summary" role="status">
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
          <div className="live-table-wrap live-test-preview">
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
