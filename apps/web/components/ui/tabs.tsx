"use client";

import React, { useRef } from "react";
import type { ComponentPropsWithoutRef, KeyboardEvent } from "react";

void React;

export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowLeft":
      return (current + count - 1) % count;
    case "ArrowRight":
      return (current + 1) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

type TabListProps = Omit<ComponentPropsWithoutRef<"div">, "onSelect"> & {
  readonly prefix: string;
  readonly tabs: readonly { readonly id: string; readonly label: string }[];
  readonly active: number;
  readonly onSelect: (index: number) => void;
  readonly "aria-label": string;
};

/** Controlled, automatically activated tabs. The caller owns panel content and fetches. */
export function TabList({ prefix, tabs, active, onSelect, className, ...props }: TabListProps) {
  const list = useRef<HTMLDivElement>(null);

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextTabIndex(event.key, index, tabs.length);
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    list.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }

  return (
    <div
      {...props}
      className={["lk-tabs", className].filter(Boolean).join(" ")}
      ref={list}
      role="tablist"
    >
      {tabs.map(({ id, label }, index) => (
        <button
          type="button"
          key={id}
          role="tab"
          id={`${prefix}-tab-${id}`}
          aria-controls={`${prefix}-panel-${id}`}
          aria-selected={active === index}
          tabIndex={active === index ? 0 : -1}
          onClick={() => onSelect(index)}
          onKeyDown={(event) => move(event, index)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

type TabPanelProps = ComponentPropsWithoutRef<"section"> & {
  readonly prefix: string;
  readonly tab: string;
  readonly selected: boolean;
};

export function TabPanel({ prefix, tab, selected, className, ...props }: TabPanelProps) {
  return (
    <section
      {...props}
      className={["lk-tab-panel", className].filter(Boolean).join(" ")}
      role="tabpanel"
      id={`${prefix}-panel-${tab}`}
      aria-labelledby={`${prefix}-tab-${tab}`}
      hidden={!selected}
      tabIndex={0}
    />
  );
}
