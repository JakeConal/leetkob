import React from "react";
import type { ComponentPropsWithoutRef } from "react";

void React;

type DataRegionProps = Omit<ComponentPropsWithoutRef<"div">, "role" | "tabIndex" | "aria-label"> & {
  readonly label: string;
  readonly panel?: boolean;
  readonly bounded?: boolean;
};

/** A named keyboard-scrollable region. Keep the rest of the page out of its overflow. */
export function DataRegion({ label, panel, bounded, className, ...props }: DataRegionProps) {
  return (
    <div
      {...props}
      className={["live-table-wrap", panel && "live-panel", bounded && "lk-data-bounded", className]
        .filter(Boolean)
        .join(" ")}
      role="region"
      aria-label={label}
      tabIndex={0}
    />
  );
}

type DataTableProps = ComponentPropsWithoutRef<"table"> & {
  /** Stacked rows require meaningful data-label attributes on their value cells. */
  readonly layout?: "stack" | "wide";
};

/** Preserve real header scopes, captions, rows, and raw values. */
export function DataTable({ layout = "stack", className, ...props }: DataTableProps) {
  return (
    <table
      {...props}
      role="table"
      className={[
        "live-table",
        layout === "stack" ? "live-table--stack" : "lk-table-wide",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    />
  );
}

/** Source and sample I/O retain whitespace and are keyboard-scrollable. */
export function CodeRegion({
  className,
  ...props
}: ComponentPropsWithoutRef<"pre"> & { readonly "aria-label": string }) {
  return (
    <pre
      {...props}
      className={["lk-code-region", className].filter(Boolean).join(" ")}
      tabIndex={0}
    />
  );
}
