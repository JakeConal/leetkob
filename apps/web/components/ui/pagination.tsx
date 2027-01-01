import React from "react";
import type { ComponentProps } from "react";
import { ActionButton } from "./actions";

void React;

type LoadMoreProps = Pick<
  ComponentProps<typeof ActionButton>,
  "onClick" | "disabled" | "className" | "compact"
> & {
  readonly pending: boolean;
  readonly label: string;
  readonly pendingLabel: string;
};

/** Cursors, retry policy and whether more records exist stay with the owning query. */
export function LoadMore({ pending, label, pendingLabel, ...props }: LoadMoreProps) {
  return (
    <ActionButton {...props} variant="secondary" pending={pending}>
      {pending ? pendingLabel : label}
    </ActionButton>
  );
}
