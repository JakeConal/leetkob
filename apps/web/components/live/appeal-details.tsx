import { StatusCue } from "../ui/surfaces";
import { formatDateTime } from "../../lib/live/format";
import type { Appeal, ManualAdjustment } from "../../lib/live/appeals";
import styles from "./appeals.module.css";

const statusText = {
  pending: "Appeal pending",
  accepted: "Appeal accepted",
  rejected: "Appeal rejected",
} as const;

const statusTone = { pending: "warn", accepted: "ok", rejected: "bad" } as const;

export function AppealStatus({ appeal }: { readonly appeal: Appeal }) {
  return (
    <StatusCue tone={statusTone[appeal.status]} role="status">
      {statusText[appeal.status]}
    </StatusCue>
  );
}

export function AppealHistory({ appeal }: { readonly appeal: Appeal }) {
  const resolution = appeal.resolution;
  return (
    <dl className={styles["history"]}>
      <div>
        <dt>Appeal explanation</dt>
        <dd className={styles["reason"]}>{appeal.explanation}</dd>
      </div>
      <div>
        <dt>Appealed at</dt>
        <dd>
          <time dateTime={appeal.createdAt}>{formatDateTime(appeal.createdAt, true)}</time>
        </dd>
      </div>
      {resolution ? (
        <>
          <div>
            <dt>Decision reason</dt>
            <dd className={styles["reason"]}>{resolution.reason}</dd>
          </div>
          <div>
            <dt>Decided by</dt>
            <dd>{resolution.resolvedBy}</dd>
          </div>
          <div>
            <dt>Decided at</dt>
            <dd>
              <time dateTime={resolution.resolvedAt}>
                {formatDateTime(resolution.resolvedAt, true)}
              </time>
            </dd>
          </div>
          <div>
            <dt>Grade version at decision</dt>
            <dd>{resolution.gradeVersion}</dd>
          </div>
        </>
      ) : null}
    </dl>
  );
}

export function AdjustmentDetails({ adjustment }: { readonly adjustment: ManualAdjustment }) {
  return (
    <dl className={styles["history"]}>
      <div>
        <dt>Manual adjustment</dt>
        <dd>{adjustment.amount} points</dd>
      </div>
      <div>
        <dt>Adjustment reason</dt>
        <dd className={styles["reason"]}>{adjustment.reason}</dd>
      </div>
      <div>
        <dt>Adjusted by</dt>
        <dd>{adjustment.adjustedBy}</dd>
      </div>
      <div>
        <dt>Adjusted at</dt>
        <dd>
          <time dateTime={adjustment.adjustedAt}>
            {formatDateTime(adjustment.adjustedAt, true)}
          </time>
        </dd>
      </div>
    </dl>
  );
}
