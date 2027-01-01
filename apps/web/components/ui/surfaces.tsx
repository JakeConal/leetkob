import React from "react";
import type { ComponentPropsWithoutRef } from "react";

void React;

type PanelProps = ComponentPropsWithoutRef<"section"> & {
  readonly as?: "section" | "article" | "aside" | "div";
};

/** A working surface, with its heading and semantic element owned by the caller. */
export function Panel({ as: Element = "section", className, ...props }: PanelProps) {
  return <Element {...props} className={["live-panel", className].filter(Boolean).join(" ")} />;
}

/** Use for records, not paragraphs, and keep native list items and links. */
export function RecordList({ className, ...props }: ComponentPropsWithoutRef<"ul">) {
  return (
    <ul
      {...props}
      className={["lk-record-list", className].filter(Boolean).join(" ")}
      role="list"
    />
  );
}

export type StatusTone = "neutral" | "ok" | "bad" | "warn" | "info";

type StatusCueProps = ComponentPropsWithoutRef<"span"> & {
  readonly tone?: StatusTone;
  readonly as?: "span" | "p";
};

/** The tone is presentation only. The caller supplies the actual status text. */
export function StatusCue({
  as: Element = "span",
  tone = "neutral",
  className,
  ...props
}: StatusCueProps) {
  return (
    <Element
      {...props}
      className={["live-status", tone !== "neutral" && `live-status--${tone}`, className]
        .filter(Boolean)
        .join(" ")}
    />
  );
}

export function EmptyState({ className, ...props }: ComponentPropsWithoutRef<"p">) {
  return <p {...props} className={["live-empty", className].filter(Boolean).join(" ")} />;
}

/** An announced data-loading message; never substitutes placeholder values for records. */
export function LoadingState({ className, ...props }: ComponentPropsWithoutRef<"p">) {
  return (
    <p {...props} className={["live-loading", className].filter(Boolean).join(" ")} role="status" />
  );
}
