import { DataRegion, DataTable } from "../ui/data-region";
import { Panel } from "../ui/surfaces";
import React from "react";
import type { ReactNode } from "react";

import type { MyGrade } from "../../lib/live/api";

void React;

export function PublishedResultView({
  labId,
  grade,
  refresh,
  publicationDetails,
  children,
}: {
  readonly labId: string;
  readonly grade: MyGrade | null;
  readonly refresh?: ReactNode;
  readonly publicationDetails?: ReactNode;
  readonly children?: ReactNode;
}) {
  const actions = (
    <div className="live-release-actions">
      <a className="live-button live-button-secondary" href={`/live/labs/${labId}`}>
        Back to lab
      </a>
      {refresh}
    </div>
  );
  if (grade === null) {
    return (
      <section className="live-page" aria-labelledby="result-heading">
        <header className="live-page-head">
          <div className="live-heading-group">
            <h1 id="result-heading">Published result</h1>
            <p className="live-muted">Your grade for this lab</p>
          </div>
          {actions}
        </header>
        <Panel className="live-result-empty" aria-labelledby="pending-heading">
          <h2 id="pending-heading">No published grade yet</h2>
          <p>
            Your grade and confirmed deductions appear only after the assigned teaching assistant
            publishes this lab. Nothing is deducted before publication.
          </p>
          <p className="live-muted">You can appeal a deduction once it is published.</p>
        </Panel>
      </section>
    );
  }

  return (
    <section className="live-page" aria-labelledby="result-heading">
      <header className="live-page-head">
        <div className="live-heading-group">
          <h1 id="result-heading">Published result</h1>
          <p className="live-muted">Your grade for this lab</p>
        </div>
        {actions}
      </header>
      <Panel className="live-result-summary" aria-labelledby="grade-heading">
        <div className="published-grade">
          <h2 id="grade-heading" className="live-label">
            Final grade
          </h2>
          <p className="live-result-grade" aria-live="polite">
            <strong>{grade.grade}</strong>
            <span>/ 10</span>
          </p>
        </div>
        <dl className="live-facts">
          <div>
            <dt>Formula grade</dt>
            <dd>{grade.formulaGrade}</dd>
          </div>
          <div>
            <dt>Confirmed deductions</dt>
            <dd>{grade.deductions.length}</dd>
          </div>
          {publicationDetails}
        </dl>
      </Panel>
      <Panel className="published-deductions" aria-labelledby="deductions-heading">
        <h2 id="deductions-heading">Confirmed deductions</h2>
        {grade.deductions.length === 0 ? (
          <p>No confirmed deductions.</p>
        ) : (
          <DataRegion label="Confirmed deductions">
            <DataTable>
              <caption>Only deductions confirmed by a teaching assistant are listed.</caption>
              <thead>
                <tr>
                  <th scope="col">Constraint</th>
                  <th scope="col">Reason</th>
                  <th scope="col" className="live-num">
                    Deduction
                  </th>
                </tr>
              </thead>
              <tbody>
                {grade.deductions.map((deduction, index) => (
                  <tr key={`${deduction.constraintId}-${index}`}>
                    <th scope="row" data-label="Constraint">
                      <code>{deduction.constraintId}</code>
                    </th>
                    <td data-label="Reason">{deduction.reason || "No reason recorded."}</td>
                    <td data-label="Deduction" className="live-num">
                      −{deduction.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </DataRegion>
        )}
      </Panel>
      {children}
    </section>
  );
}
