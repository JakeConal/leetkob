"use client";

import { useState, type KeyboardEvent } from "react";

import type { LabDetail } from "../../../lib/api-types";
import { formatLocalTimestamp, formatRelativeTime } from "../../../lib/format";

const TABS = [
  { key: "description", label: "Description" },
  { key: "constraints", label: "Constraints" },
  { key: "samples", label: "Sample tests" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export function LabDetailPanel({ lab, now }: Readonly<{ lab: LabDetail; now: number }>) {
  const [activeTab, setActiveTab] = useState<TabKey>("description");

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let next = index;
    if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = TABS.length - 1;
    const nextTab = TABS[next];
    if (nextTab === undefined) return;
    setActiveTab(nextTab.key);
    document.getElementById(`lab-tab-${nextTab.key}`)?.focus();
  }

  return (
    <>
      <div className="problem-tabs" role="tablist" aria-label="Problem sections">
        {TABS.map((tab, index) => (
          <button
            key={tab.key}
            id={`lab-tab-${tab.key}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            aria-controls={`lab-tabpanel-${tab.key}`}
            tabIndex={activeTab === tab.key ? 0 : -1}
            onClick={() => setActiveTab(tab.key)}
            onKeyDown={(event) => handleTabKey(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        id="lab-tabpanel-description"
        role="tabpanel"
        aria-labelledby="lab-tab-description"
        hidden={activeTab !== "description"}
      >
        <section className="panel problem-description" aria-labelledby="lab-heading">
          <div className="panel-heading">
            <p className="panel-label">Problem</p>
            <h2 id="lab-heading">{lab.title}</h2>
            <p>Revision {lab.revision} · C++17</p>
          </div>

          <dl className="lab-facts">
            <div>
              <dt>Class</dt>
              <dd>{lab.classId}</dd>
            </div>
            <div>
              <dt>Opens</dt>
              <dd>
                {formatLocalTimestamp(lab.opensAt)}
                <small className="field-hint">{formatRelativeTime(lab.opensAt, now)}</small>
              </dd>
            </div>
            <div>
              <dt>Deadline</dt>
              <dd>
                {formatLocalTimestamp(lab.deadline)}
                <small className="field-hint">{formatRelativeTime(lab.deadline, now)}</small>
              </dd>
            </div>
            <div>
              <dt>Limits</dt>
              <dd>
                {lab.limits.cpuSeconds} s CPU · {lab.limits.memoryMiB} MiB
              </dd>
            </div>
          </dl>

          <div className="prose-block">
            <h3>Statement</h3>
            <p className="statement">{lab.statement}</p>
          </div>
        </section>

        <section className="panel model-notice" aria-labelledby="model-notice-heading">
          <p className="panel-label panel-label--accent">Model notice</p>
          <h2 id="model-notice-heading">Model-assisted. TA-reviewed.</h2>
          <p>
            {lab.modelNotice === ""
              ? "Semantic constraints are reviewed by a model; a TA approves any deduction before release."
              : lab.modelNotice}
          </p>
          <p className="field-hint">
            Model output is per-constraint pass, violation or unsure evidence only. It never
            publishes a deduction or a mark.
          </p>
        </section>
      </div>

      <div
        id="lab-tabpanel-constraints"
        role="tabpanel"
        aria-labelledby="lab-tab-constraints"
        hidden={activeTab !== "constraints"}
      >
        <section className="panel" aria-labelledby="constraints-heading">
          <div className="panel-heading">
            <p className="panel-label">Constraints</p>
            <h2 id="constraints-heading">Deductions</h2>
            <p>Deductions are TA-configured; the checker never chooses one.</p>
          </div>
          <div
            className="table-region"
            role="region"
            aria-labelledby="constraints-heading"
            tabIndex={0}
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Constraint</th>
                  <th scope="col">Deduction</th>
                </tr>
              </thead>
              <tbody>
                {lab.constraints.map((constraint) => (
                  <tr key={constraint.id}>
                    <td>{constraint.id}</td>
                    <td>{constraint.text}</td>
                    <td>{constraint.deduction}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div
        id="lab-tabpanel-samples"
        role="tabpanel"
        aria-labelledby="lab-tab-samples"
        hidden={activeTab !== "samples"}
      >
        <section className="panel" aria-labelledby="samples-heading">
          <div className="panel-heading">
            <p className="panel-label">Visible tests</p>
            <h2 id="samples-heading">Sample tests</h2>
            <p>
              {lab.sampleTests.length === 0
                ? "This lab has no sample tests."
                : `${lab.sampleTests.length} sample ${lab.sampleTests.length === 1 ? "test" : "tests"}. Hidden tests stay on the server.`}
            </p>
          </div>

          <div className="sample-list">
            {lab.sampleTests.map((test, index) => (
              <article className="sample-test" key={test.id} aria-labelledby={`sample-${index}`}>
                <h3 id={`sample-${index}`}>Test {test.id}</h3>
                <p className="panel-label">Input</p>
                <pre className="code-block">{test.input}</pre>
                <p className="panel-label">Expected output</p>
                <pre className="code-block">{test.expectedOutput}</pre>
              </article>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
