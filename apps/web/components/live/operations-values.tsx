import type { ReactNode } from "react";

import { formatDateTime } from "../../lib/live/format";
import styles from "./operations.module.css";

const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const percentage = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
});
const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 6,
});

export function formatCount(value: number): string {
  return decimal.format(value);
}

export function formatPercentage(value: number | null): string {
  return value === null ? "No data" : percentage.format(value);
}

export function formatDuration(value: number | null, unit: "ms" | "s"): string {
  if (value === null) return "No data";
  return `${value > 0 && value < 0.01 ? "<0.01" : formatCount(value)} ${unit}`;
}

export function formatSpend(value: number | null): string {
  return value === null ? "No data" : currency.format(value / 1_000_000);
}

export function Timestamp({ value }: { readonly value: string }) {
  return <time dateTime={value}>{formatDateTime(value, true)}</time>;
}

export function OperationsFact({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function OperationsStatus({
  tone = "neutral",
  children,
}: {
  readonly tone?: "success" | "warning" | "danger" | "neutral";
  readonly children: ReactNode;
}) {
  return (
    <span className={styles["status"]} data-tone={tone}>
      {children}
    </span>
  );
}
