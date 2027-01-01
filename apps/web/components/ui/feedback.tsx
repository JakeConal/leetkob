import React from "react";
import type { ComponentPropsWithRef } from "react";

void React;

export type FeedbackTone = "neutral" | "info" | "success" | "warning" | "error";
export type FeedbackAnnouncement = "none" | "polite" | "assertive";

type FeedbackProps =
  | (Omit<ComponentPropsWithRef<"p">, "role" | "aria-live"> & {
      readonly as?: "p";
      readonly tone: FeedbackTone;
      readonly announce?: FeedbackAnnouncement;
    })
  | (Omit<ComponentPropsWithRef<"div">, "role" | "aria-live"> & {
      readonly as: "div";
      readonly tone: FeedbackTone;
      readonly announce?: FeedbackAnnouncement;
    });

/** Persistent, contextual feedback. Tone does not imply an announcement or success. */
export function Feedback(props: FeedbackProps) {
  const { as, tone, announce = "none", className, ...elementProps } = props;
  const role = announce === "assertive" ? "alert" : announce === "polite" ? "status" : undefined;
  const shared = {
    className: ["lk-feedback", className].filter(Boolean).join(" "),
    "data-tone": tone,
    role,
  };
  if (as === "div") {
    return <div {...(elementProps as ComponentPropsWithRef<"div">)} {...shared} />;
  }
  return <p {...(elementProps as ComponentPropsWithRef<"p">)} {...shared} />;
}
