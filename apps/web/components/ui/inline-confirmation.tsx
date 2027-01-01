"use client";

import React, { useId, useRef, useEffect } from "react";
import type { ReactNode } from "react";
import { ActionButton } from "./actions";

void React;

type InlineConfirmationProps = {
  readonly title: string;
  readonly children: ReactNode;
  readonly confirmLabel: string;
  readonly pendingLabel: string;
  readonly pending?: boolean;
  readonly onCancel?: (() => void) | undefined;
  readonly onConfirm?: (() => void) | undefined;
};

/** A non-modal confirmation: safe entry, natural Tab order, no focus trap.
 * The owning action restores focus when the group is removed.
 */
export function InlineConfirmation({
  title,
  children,
  confirmLabel,
  pendingLabel,
  pending = false,
  onCancel,
  onConfirm,
}: InlineConfirmationProps) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const progress = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (pending) progress.current?.focus();
    else cancel.current?.focus();
  }, [pending]);

  return (
    <div
      className="lk-confirmation"
      role="group"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (!pending) onCancel?.();
        }
      }}
    >
      <h3 id={`${id}-title`}>{title}</h3>
      <p id={`${id}-description`}>{children}</p>
      <div className="lk-confirmation-actions">
        <ActionButton ref={cancel} variant="secondary" disabled={pending} onClick={onCancel}>
          Cancel
        </ActionButton>
        <ActionButton pending={pending} onClick={onConfirm}>
          {pending ? pendingLabel : confirmLabel}
        </ActionButton>
      </div>
      {pending ? (
        <p ref={progress} className="lk-confirmation-hint" role="status" tabIndex={-1}>
          {pendingLabel} Wait for the result before retrying.
        </p>
      ) : (
        <p className="lk-confirmation-hint">Press Escape to cancel.</p>
      )}
    </div>
  );
}
