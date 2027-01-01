import React from "react";
import type { ComponentProps, ComponentPropsWithRef } from "react";
import Link from "next/link";

void React;

type ActionAppearance = {
  readonly variant?: "primary" | "secondary" | undefined;
  readonly compact?: boolean | undefined;
  readonly block?: boolean | undefined;
};

function actionClassName({
  variant = "primary",
  compact,
  block,
  className,
}: ActionAppearance & { readonly className?: string | undefined }): string {
  return [
    "live-button",
    variant === "secondary" && "live-button-secondary",
    compact && "live-button-sm",
    block && "live-button-block",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

type ActionButtonProps = ComponentPropsWithRef<"button"> &
  ActionAppearance & {
    /** The caller supplies the truthful pending label and owns the request. */
    readonly pending?: boolean;
  };

/** A real button. Opt in to submission explicitly with type="submit". */
export function ActionButton({
  variant,
  compact,
  block,
  className,
  type = "button",
  pending = false,
  disabled,
  "aria-busy": busy,
  ...props
}: ActionButtonProps) {
  return (
    <button
      {...props}
      className={actionClassName({ variant, compact, block, className })}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending ? true : busy}
    />
  );
}

type ActionLinkProps = ComponentProps<typeof Link> & ActionAppearance;

/** Navigation is a link, not an imitation button or a disabled destination. */
export function ActionLink({ variant, compact, block, className, ...props }: ActionLinkProps) {
  return <Link {...props} className={actionClassName({ variant, compact, block, className })} />;
}
