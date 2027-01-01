import React from "react";
import type { ComponentPropsWithRef, ReactNode } from "react";

void React;

type FieldAppearance = {
  readonly id: string;
  readonly label: ReactNode;
  readonly description?: string | undefined;
  readonly error?: string | undefined;
  readonly fieldClassName?: string | undefined;
};

type FieldProps<Tag extends "input" | "select" | "textarea"> = Omit<
  ComponentPropsWithRef<Tag>,
  "id"
> &
  FieldAppearance;

function controlClassName(className?: string): string {
  return className ? `lk-control ${className}` : "lk-control";
}

/** Caller-owned helper IDs survive alongside the field's own message IDs. */
function descriptionIds(id: string, external?: string, description?: string, error?: string) {
  return (
    [
      ...new Set(
        [
          ...(external?.split(/\s+/).filter(Boolean) ?? []),
          description && `${id}-description`,
          error && `${id}-error`,
        ].filter(Boolean),
      ),
    ].join(" ") || undefined
  );
}

function FieldFrame({
  id,
  label,
  description,
  error,
  fieldClassName,
  children,
}: FieldAppearance & { readonly children: ReactNode }) {
  return (
    <div
      className={fieldClassName ? `live-field lk-field ${fieldClassName}` : "live-field lk-field"}
    >
      <label htmlFor={id}>{label}</label>
      {children}
      {description ? (
        <p id={`${id}-description`} className="lk-field-description">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="lk-field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Keep native input types, names, constraints, events, and refs intact. */
export function InputField({
  id,
  label,
  description,
  error,
  fieldClassName,
  className,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: FieldProps<"input">) {
  return (
    <FieldFrame {...{ id, label, description, error, fieldClassName }}>
      <input
        {...props}
        id={id}
        className={controlClassName(className)}
        aria-describedby={descriptionIds(id, describedBy, description, error)}
        aria-invalid={error ? true : invalid}
      />
    </FieldFrame>
  );
}

/** The browser supplies selection, keyboard/type-ahead and form semantics. */
export function SelectField({
  id,
  label,
  description,
  error,
  fieldClassName,
  className,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: FieldProps<"select">) {
  return (
    <FieldFrame {...{ id, label, description, error, fieldClassName }}>
      <select
        {...props}
        id={id}
        className={controlClassName(className)}
        aria-describedby={descriptionIds(id, describedBy, description, error)}
        aria-invalid={error ? true : invalid}
      />
    </FieldFrame>
  );
}

/** For ordinary prose only. The source editor keeps its dedicated overlay. */
export function TextareaField({
  id,
  label,
  description,
  error,
  fieldClassName,
  className,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: FieldProps<"textarea">) {
  return (
    <FieldFrame {...{ id, label, description, error, fieldClassName }}>
      <textarea
        {...props}
        id={id}
        className={controlClassName(className)}
        aria-describedby={descriptionIds(id, describedBy, description, error)}
        aria-invalid={error ? true : invalid}
      />
    </FieldFrame>
  );
}
