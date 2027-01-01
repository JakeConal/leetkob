/** Local, read-only static render of the real shared components; not an API fixture. */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ActionLink } from "../components/ui/actions";
import { CodeRegion, DataRegion, DataTable } from "../components/ui/data-region";
import { LoadMore } from "../components/ui/pagination";
import { EmptyState, LoadingState, Panel, RecordList, StatusCue } from "../components/ui/surfaces";
import { TabList, TabPanel } from "../components/ui/tabs";

void React;

const longTitle = `Sorting values with duplicates — ${"LongLabIdentifier".repeat(8)}`;
const source = `3\n${"9 1 4 ".repeat(50)}\n`;
const tabs = [
  { id: "description", label: "Description" },
  { id: "constraints", label: "Constraints" },
  { id: "samples", label: "Sample tests" },
  { id: "submissions", label: "Submissions" },
];

const css = [
  "design-tokens.css",
  "globals.css",
  "controls.css",
  "data-surfaces.css",
  "live/live.css",
  "live/practice.css",
]
  .map((path) => readFileSync(new URL(`../app/${path}`, import.meta.url), "utf8"))
  .join("\n");

const content = renderToStaticMarkup(
  <main className="live-workspace practice-tools fixture-page">
    <h1>Shared data surfaces</h1>
    <p>
      Static component preview using synthetic records. No account, API or interactive tab session.
    </p>
    <Panel className="fixture-panel" aria-labelledby="list-heading">
      <h2 id="list-heading">Class labs</h2>
      <RecordList className="lab-history-list" aria-label="Lab list">
        <li>
          <a href="#class-table">{longTitle}</a>
          <StatusCue tone="ok">Open</StatusCue>
        </li>
        <li>
          <a href="#class-table">Searching a sorted collection</a>
          <StatusCue tone="neutral">Closed</StatusCue>
        </li>
      </RecordList>
      <DataRegion label="Class lab records" panel id="class-table">
        <DataTable aria-label="Class labs">
          <thead>
            <tr>
              <th scope="col">Lab</th>
              <th scope="col">Deadline</th>
              <th scope="col">Status</th>
              <th scope="col">Revision</th>
              <th scope="col">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{longTitle}</th>
              <td data-label="Deadline">
                <time dateTime="2027-06-01T00:00:00Z">1 June 2027, 07:00</time>
              </td>
              <td data-label="Status">
                <StatusCue tone="warn">Not open yet</StatusCue>
              </td>
              <td data-label="Revision">42</td>
              <td className="live-cell-action">
                <ActionLink variant="secondary" href="#preview">
                  Review
                </ActionLink>
              </td>
            </tr>
          </tbody>
        </DataTable>
      </DataRegion>
      <div className="fixture-actions">
        <LoadMore label="Load more labs" pendingLabel="Loading labs…" pending={false} />
        <LoadMore
          label="Load older submissions"
          pendingLabel="Loading older submissions…"
          pending
        />
      </div>
    </Panel>
    <Panel className="fixture-panel" aria-labelledby="state-heading">
      <h2 id="state-heading">Data states</h2>
      <EmptyState>No submissions for this lab yet.</EmptyState>
      <LoadingState>Loading submissions…</LoadingState>
      <div className="fixture-actions">
        <StatusCue tone="info">Judging</StatusCue>
        <StatusCue tone="bad">Wrong answer</StatusCue>
        <StatusCue tone="ok">Accepted by mail server</StatusCue>
        <StatusCue tone="warn">Review required</StatusCue>
      </div>
    </Panel>
    <Panel className="fixture-panel" id="preview" aria-labelledby="preview-heading">
      <h2 id="preview-heading">Problem preview</h2>
      <TabList
        prefix="problem"
        className="problem-tabs"
        data-history="true"
        aria-label="Problem sections"
        tabs={tabs}
        active={2}
        onSelect={() => {}}
      />
      {tabs.map(({ id, label }) => (
        <TabPanel key={id} prefix="problem" tab={id} selected={id === "samples"}>
          <h3>{label}</h3>
          {id === "samples" ? (
            <CodeRegion className="code-block" aria-label="Sample input">
              {source}
            </CodeRegion>
          ) : null}
        </TabPanel>
      ))}
      <DataRegion bounded label="Imported tests" className="live-import-preview live-tests-preview">
        <DataTable layout="wide">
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
            {Array.from({ length: 14 }, (_, i) => (
              <tr key={i}>
                <th scope="row">test-{i + 1}</th>
                <td>
                  <StatusCue tone={i === 0 ? "ok" : "info"}>
                    {i === 0 ? "Sample" : "Hidden"}
                  </StatusCue>
                </td>
                <td>0 B</td>
                <td>12 B</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </DataRegion>
    </Panel>
  </main>,
);

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>LeeTKOB shared data component preview</title><style>${css}
.fixture-page { width: min(100%, 1080px); margin: auto; padding: 16px; display: grid; gap: 24px; }
.fixture-panel { padding: 16px; display: grid; gap: 16px; }
.fixture-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
</style></head><body>${content}</body></html>`;

const port = 31064;
createServer((request, response) => {
  if (request.method !== "GET") {
    response.writeHead(405).end();
    return;
  }
  if (request.url === "/fonts/host-grotesk-latin.ttf") {
    response
      .writeHead(200, { "Content-Type": "font/ttf" })
      .end(readFileSync(new URL("../public/fonts/host-grotesk-latin.ttf", import.meta.url)));
    return;
  }
  if (request.url !== "/") {
    response.writeHead(404).end();
    return;
  }
  response
    .writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
    .end(html);
}).listen(port, "127.0.0.1", () => {
  console.log(`Synthetic static component preview: http://127.0.0.1:${port}/`);
});
