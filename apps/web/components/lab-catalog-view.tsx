import React, { useRef } from "react";
import Link from "next/link";

import { filterLabs, labAvailability } from "../lib/lab-catalog";
import type { ClassSummary, LabSummary, User } from "../lib/live/api";
import { formatDateTime } from "../lib/live/format";
import { Icon } from "./icon";
import { LiveReadError } from "./live/live-status";
import { ActionButton, ActionLink } from "./ui/actions";
import { DataRegion } from "./ui/data-region";
import { Feedback } from "./ui/feedback";
import { InputField, SelectField } from "./ui/fields";
import { LoadMore } from "./ui/pagination";
import { PageLoading, RecoveryPanel } from "./ui/recovery";
import { StatusCue } from "./ui/surfaces";

void React;

const availabilityOptions = ["All labs", "Open", "Upcoming", "Closed"] as const;
export type CatalogAvailability = (typeof availabilityOptions)[number];

export type CatalogReadState =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly error: unknown; readonly pending: boolean }
  | {
      readonly kind: "ready";
      readonly items: readonly LabSummary[];
      readonly hasMore: boolean;
      readonly morePending: boolean;
      readonly moreError: boolean;
      readonly refreshPending: boolean;
      readonly refreshError: boolean;
    };

type CatalogViewProps = {
  readonly role: User["role"];
  readonly classes: readonly ClassSummary[];
  readonly classId: string;
  readonly search: string;
  readonly availability: CatalogAvailability;
  readonly now: number;
  readonly read: CatalogReadState;
  readonly onClassChange: (classId: string) => void;
  readonly onSearchChange: (search: string) => void;
  readonly onAvailabilityChange: (availability: CatalogAvailability) => void;
  readonly onRetry: () => void;
  readonly onLoadMore: () => void;
};

export function LabCatalogGuest() {
  return (
    <section className="catalog" aria-labelledby="catalog-heading">
      <header className="catalog-heading">
        <h2 id="catalog-heading">Your labs</h2>
      </header>
      <RecoveryPanel
        variant="inline"
        headingLevel={3}
        title="Sign in to browse your labs"
        detail="Labs are visible to enrolled class members."
        actions={
          <ActionLink href="/live">
            Sign in to your workspace <Icon name="arrow" size={17} />
          </ActionLink>
        }
      />
    </section>
  );
}

function CatalogTable({
  labs,
  now,
}: {
  readonly labs: readonly LabSummary[];
  readonly now: number;
}) {
  return (
    <DataRegion label="Class labs" className="table-region catalog-table-region">
      <table className="data-table catalog-table" role="table" aria-label="Class labs">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">
              Lab
            </th>
            <th role="columnheader" scope="col">
              Availability
            </th>
            <th role="columnheader" scope="col">
              Deadline
            </th>
            <th role="columnheader" scope="col">
              Revision
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {labs.map((lab) => {
            const state = labAvailability(lab, now);
            return (
              <tr key={lab.id} role="row">
                <td role="cell" data-label="Lab">
                  <Link href={`/live/labs/${encodeURIComponent(lab.id)}`}>
                    <span>{lab.title}</span>
                    <Icon name="arrow" size={16} />
                  </Link>
                </td>
                <td role="cell" data-label="Availability">
                  <StatusCue
                    tone={state === "Open" ? "ok" : state === "Upcoming" ? "warn" : "neutral"}
                  >
                    {state}
                  </StatusCue>
                </td>
                <td role="cell" data-label="Deadline">
                  <time dateTime={lab.deadline}>{formatDateTime(lab.deadline)}</time>
                </td>
                <td role="cell" data-label="Revision">
                  {lab.revision}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DataRegion>
  );
}

function CatalogEmptyResults({
  loaded,
  hasMore,
  role,
}: {
  readonly loaded: number;
  readonly hasMore: boolean;
  readonly role: User["role"];
}) {
  // A continuation cursor is not an empty-class proof, even for a zero-row page.
  const title =
    loaded > 0
      ? "No matching labs."
      : hasMore
        ? "No labs loaded yet."
        : "No labs in this class yet.";
  const detail = hasMore
    ? "More pages are available. Load the next page or change your filters."
    : loaded > 0
      ? "Change your search or availability filter."
      : role === "ta"
        ? "Create the first lab to schedule work for this class."
        : "Labs will appear here when available.";
  return <RecoveryPanel title={title} detail={detail} variant="inline" headingLevel={3} />;
}

/** Read-only presentation. Identity, API calls, error gates, and cursor ownership remain in LabBrowser. */
export function LabCatalogView({
  role,
  classes,
  classId,
  search,
  availability,
  now,
  read,
  onClassChange,
  onSearchChange,
  onAvailabilityChange,
  onRetry,
  onLoadMore,
}: CatalogViewProps) {
  const searchField = useRef<HTMLInputElement>(null);
  const selectedClass = classes.find((item) => item.id === classId);
  const filtersActive = search.trim() !== "" || availability !== "All labs";
  const labs = read.kind === "ready" ? filterLabs(read.items, search, availability, now) : [];

  function clearFilters() {
    onSearchChange("");
    onAvailabilityChange("All labs");
    // The clear control is removed when the filters reset; retain a useful keyboard position.
    searchField.current?.focus();
  }

  return (
    <section className="catalog" aria-labelledby="catalog-heading">
      <header className="catalog-heading">
        <h2 id="catalog-heading">
          {role === "admin" ? "All labs" : role === "ta" ? "Class labs" : "Your labs"}
        </h2>
        <div className="catalog-actions">
          {role === "ta" && selectedClass ? (
            <ActionLink href={`/live/classes/${encodeURIComponent(classId)}/labs/new`}>
              Create lab <Icon name="arrow" size={17} />
            </ActionLink>
          ) : null}
          <ActionLink variant="secondary" href="/live/classes">
            {role === "admin" ? "Browse classes" : role === "ta" ? "Open classes" : "View classes"}
          </ActionLink>
        </div>
      </header>

      {!selectedClass ? (
        <RecoveryPanel
          title="No classes available"
          headingLevel={3}
          variant="inline"
          detail={
            role === "student"
              ? "Your labs will appear here once you join a class."
              : "Class labs will appear here when classes are available."
          }
        />
      ) : (
        <>
          <fieldset className="catalog-toolbar">
            <legend className="catalog-legend">Filter labs</legend>
            <div className="catalog-filters">
              <SelectField
                id="catalog-class"
                label="Class"
                aria-label="Filter by class"
                value={classId}
                onChange={(event) => onClassChange(event.target.value)}
              >
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </SelectField>
              <InputField
                id="catalog-search"
                label="Search labs"
                type="search"
                placeholder="Title or lab ID"
                ref={searchField}
                description="Search the labs already loaded for this class."
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
              />
            </div>
            <div className="catalog-availability-row">
              <div className="catalog-tabs" role="group" aria-label="Filter labs by availability">
                {availabilityOptions.map((tab) => (
                  <button
                    type="button"
                    key={tab}
                    aria-pressed={availability === tab}
                    className={availability === tab ? "is-selected" : ""}
                    onClick={() => onAvailabilityChange(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              {filtersActive ? (
                <ActionButton variant="secondary" onClick={clearFilters}>
                  Clear filters
                </ActionButton>
              ) : null}
            </div>
          </fieldset>

          {read.kind === "error" ? (
            <LiveReadError
              title="Labs unavailable"
              error={read.error}
              retry={onRetry}
              pending={read.pending}
              headingLevel={3}
            />
          ) : read.kind === "loading" ? (
            <PageLoading>Loading your labs.</PageLoading>
          ) : (
            <>
              <div className="catalog-results">
                <p className="catalog-class-name">{selectedClass.name}</p>
                <p role="status">
                  {filtersActive
                    ? `${labs.length} of ${read.items.length} loaded labs match`
                    : `${labs.length} ${labs.length === 1 ? "lab" : "labs"}${read.hasMore ? " loaded" : ""}`}
                </p>
              </div>
              {read.refreshError ? (
                <Feedback as="div" tone="warning" announce="assertive">
                  <p>Could not refresh labs. Showing the last loaded records.</p>
                  <ActionButton variant="secondary" pending={read.refreshPending} onClick={onRetry}>
                    {read.refreshPending ? "Retrying." : "Retry"}
                  </ActionButton>
                </Feedback>
              ) : null}
              {labs.length === 0 ? (
                <CatalogEmptyResults
                  loaded={read.items.length}
                  hasMore={read.hasMore}
                  role={role}
                />
              ) : (
                <CatalogTable labs={labs} now={now} />
              )}
              {read.moreError ? (
                <Feedback tone="error" announce="assertive">
                  Could not load the next page. Try loading more again.
                </Feedback>
              ) : null}
              {read.hasMore ? (
                <div className="catalog-pagination">
                  <LoadMore
                    disabled={read.morePending || read.refreshPending}
                    pending={read.morePending}
                    onClick={onLoadMore}
                    label="Load more labs"
                    pendingLabel="Loading."
                  />
                </div>
              ) : null}
            </>
          )}
        </>
      )}
    </section>
  );
}
