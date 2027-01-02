"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import {
  ApiProblem,
  ContractError,
  getCurrentUser,
  listLabs,
  readLabReadiness,
} from "../../lib/live/api";
import type { ClassSummary, LabSummary, User } from "../../lib/live/api";
import { readDraft } from "../../lib/live/drafts";
import { formatDateTime } from "../../lib/live/format";
import { roleDestinations, roleLabel } from "../../lib/live/roles";
import { livePublicationGate } from "../../lib/live/view-rules";
import { Icon } from "../icon";
import { useLiveSession } from "./live-shell";
import { LiveError } from "./live-status";
import styles from "./dashboard.module.css";

const queryOptions = { retry: false, gcTime: 0 } as const;
const visibleLabCount = 6;

function labHref(labId: string) {
  return `/live/labs/${encodeURIComponent(labId)}`;
}

async function loadClassLabs(classId: string, signal: AbortSignal) {
  const labs: LabSummary[] = [];
  const cursors = new Set<string>();
  let cursor: string | null = null;
  do {
    const page = await listLabs(classId, cursor, signal);
    labs.push(...page.items);
    cursor = page.nextCursor;
    if (cursor !== null) {
      if (cursors.has(cursor)) throw new ContractError();
      cursors.add(cursor);
    }
  } while (cursor !== null);
  return labs;
}

export function Dashboard() {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me", session.cacheScope],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    ...queryOptions,
  });

  if (!session.ready || session.closing || me.isPending) {
    return (
      <p className="live-loading" role="status">
        Loading your dashboard…
      </p>
    );
  }
  if (me.error instanceof ApiProblem && me.error.status === 401) {
    return (
      <section className="live-page">
        <h1>Workspace overview</h1>
        <p>Sign in to see your classes and labs.</p>
        <Link className="live-button" href="/live">
          Sign in
        </Link>
      </section>
    );
  }
  if (me.isError) {
    return (
      <section className="live-page">
        <h1>Workspace overview</h1>
        <LiveError error={me.error} />
        <button
          type="button"
          className="live-button live-button-secondary"
          onClick={() => void me.refetch()}
        >
          Retry
        </button>
      </section>
    );
  }
  return (
    <DashboardContent
      key={`${session.cacheScope}:${me.data.user.id}:${me.data.user.role}`}
      user={me.data.user}
      classes={me.data.classes}
      scope={session.cacheScope}
    />
  );
}

function DashboardContent({
  user,
  classes,
  scope,
}: {
  readonly user: User;
  readonly classes: readonly ClassSummary[];
  readonly scope: number;
}) {
  const [selected, setSelected] = useState("");
  const current = classes.find((item) => item.id === selected) ?? classes[0];
  const destination = roleDestinations[user.role];
  return (
    <div className={`live-page ${styles["dashboard"]}`}>
      <header className="live-page-head">
        <div className="live-heading-group">
          <p className="live-role-badge">{roleLabel(user.role)}</p>
          <h1>Workspace overview</h1>
          <p className="live-muted">{user.displayName}</p>
        </div>
        <div className={styles["actions"]}>
          <Link className="live-button live-button-secondary" href={destination.href}>
            {destination.action} <Icon name="arrow" size={16} />
          </Link>
          {user.role !== "student" ? (
            <Link className="live-button live-button-secondary" href="/publication">
              Release results
            </Link>
          ) : null}
        </div>
      </header>
      {current ? (
        <>
          <label className={`live-field ${styles["classPicker"]}`}>
            Class
            <select value={current.id} onChange={(event) => setSelected(event.target.value)}>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <DashboardClass key={current.id} classId={current.id} user={user} scope={scope} />
        </>
      ) : (
        <p className="live-empty">
          {user.role === "student"
            ? "Your labs will appear here when you join a class."
            : "No classes are available to this account."}
        </p>
      )}
    </div>
  );
}

function DashboardClass({
  classId,
  user,
  scope,
}: {
  readonly classId: string;
  readonly user: User;
  readonly scope: number;
}) {
  const labs = useQuery({
    queryKey: ["live", "dashboard-labs", scope, user.id, classId],
    queryFn: ({ signal }) => loadClassLabs(classId, signal),
    ...queryOptions,
  });
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  if (labs.isPending)
    return (
      <p className="live-loading" role="status">
        Loading labs…
      </p>
    );
  if (labs.isError) {
    return (
      <div className={styles["section"]}>
        <LiveError error={labs.error} />
        <button
          type="button"
          className="live-button live-button-secondary"
          onClick={() => void labs.refetch()}
        >
          Retry labs
        </button>
      </div>
    );
  }
  if (labs.data.length === 0)
    return <p className="live-empty">No labs are available in this class yet.</p>;

  return user.role === "student" ? (
    <StudentOverview labs={labs.data} userId={user.id} now={now} />
  ) : (
    <StaffOverview labs={labs.data} userId={user.id} scope={scope} now={now} />
  );
}

function StudentOverview({
  labs,
  userId,
  now,
}: {
  readonly labs: readonly LabSummary[];
  readonly userId: string;
  readonly now: number;
}) {
  const [draftLab, setDraftLab] = useState<LabSummary | null>(null);
  const [visible, setVisible] = useState(visibleLabCount);
  useEffect(() => {
    let latest: LabSummary | null = null;
    let latestTime = Number.NEGATIVE_INFINITY;
    try {
      for (const lab of labs) {
        const draft = readDraft(window.localStorage, userId, lab.id);
        if (draft && draft.savedAt > latestTime) {
          latest = lab;
          latestTime = draft.savedAt;
        }
      }
    } catch {
      // A blocked storage policy does not affect the deadline list.
    }
    setDraftLab(latest);
  }, [labs, userId]);

  const due = labs
    .filter((lab) => Date.parse(lab.opensAt) <= now && Date.parse(lab.deadline) > now)
    .sort((left, right) => Date.parse(left.deadline) - Date.parse(right.deadline));
  return (
    <div className={styles["student"]}>
      <section className={styles["section"]} aria-labelledby="draft-heading">
        <h2 id="draft-heading">Continue working</h2>
        {draftLab ? (
          <div className={styles["draft"]}>
            <span className="live-status live-status--info">Draft on this browser</span>
            <h3>{draftLab.title}</h3>
            <Link className="live-button" href={labHref(draftLab.id)}>
              {Date.parse(draftLab.deadline) > now ? "Resume draft" : "View draft"}
              <Icon name="arrow" size={16} />
            </Link>
          </div>
        ) : (
          <p className="live-muted">Your latest saved draft for this class will appear here.</p>
        )}
      </section>
      <section className={styles["section"]} aria-labelledby="deadlines-heading">
        <h2 id="deadlines-heading">Upcoming deadlines</h2>
        {due.length ? (
          <ul className={styles["list"]}>
            {due.slice(0, visible).map((lab) => (
              <li key={lab.id}>
                <Link href={labHref(lab.id)}>{lab.title}</Link>
                <time dateTime={lab.deadline}>{formatDateTime(lab.deadline)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="live-muted">
            There are no open labs with an upcoming deadline in this class.
          </p>
        )}
        {due.length > visible ? (
          <button
            className="live-button live-button-secondary"
            type="button"
            onClick={() => setVisible(visible + visibleLabCount)}
          >
            Show more deadlines
          </button>
        ) : null}
      </section>
    </div>
  );
}

function StaffOverview({
  labs,
  userId,
  scope,
  now,
}: {
  readonly labs: readonly LabSummary[];
  readonly userId: string;
  readonly scope: number;
  readonly now: number;
}) {
  const [visible, setVisible] = useState(visibleLabCount);
  const recent = [...labs].sort(
    (left, right) => Date.parse(right.opensAt) - Date.parse(left.opensAt),
  );
  return (
    <section className={styles["section"]} aria-labelledby="review-overview-heading">
      <h2 id="review-overview-heading">Review and release</h2>
      <ul className={styles["list"]}>
        {recent.slice(0, visible).map((lab) => (
          <li key={lab.id}>
            <Link href={`${labHref(lab.id)}/reviews`}>{lab.title}</Link>
            <Readiness lab={lab} userId={userId} scope={scope} now={now} />
          </li>
        ))}
      </ul>
      {recent.length > visible ? (
        <button
          className="live-button live-button-secondary"
          type="button"
          onClick={() => setVisible(visible + visibleLabCount)}
        >
          Show more labs
        </button>
      ) : null}
    </section>
  );
}

function Readiness({
  lab,
  userId,
  scope,
  now,
}: {
  readonly lab: LabSummary;
  readonly userId: string;
  readonly scope: number;
  readonly now: number;
}) {
  const readiness = useQuery({
    queryKey: ["live", "dashboard-readiness", scope, userId, lab.id],
    queryFn: ({ signal }) => readLabReadiness(lab.id, signal),
    ...queryOptions,
  });
  if (readiness.isFetching)
    return <span className="live-status live-status--info">Checking readiness…</span>;
  if (readiness.isError) {
    return (
      <button
        type="button"
        className="live-button live-button-secondary"
        onClick={() => void readiness.refetch()}
      >
        Retry readiness <span className="sr-only">for {lab.title}</span>
      </button>
    );
  }
  if (!readiness.data) return null;
  const deadline = Date.parse(lab.deadline);
  const gate = livePublicationGate({
    ...readiness.data,
    deadlinePassed: Number.isNaN(deadline) ? null : deadline <= now,
  });
  if (gate.publishable) return <span className="live-status live-status--ok">Checks complete</span>;
  if (gate.reviewPending > 0) {
    return (
      <span className="live-status live-status--warn">
        {gate.reviewPending} {gate.reviewPending === 1 ? "review" : "reviews"} pending
      </span>
    );
  }
  if (gate.processingPending)
    return <span className="live-status live-status--info">Processing</span>;
  return (
    <span className="live-status">
      {gate.deadlinePassed === null ? "Deadline unavailable" : "Deadline pending"}
    </span>
  );
}
