"use client";

import { useQuery } from "@tanstack/react-query";

import { getCurrentUser } from "../lib/live/api";
import { useLiveSession } from "./live/live-shell";
import { Icon } from "./icon";

type IconName = "arrow" | "code" | "labs" | "classes" | "review" | "check";

interface Step {
  readonly icon: IconName;
  readonly title: string;
  readonly detail: string;
  readonly number: string;
}

interface IntroCopy {
  readonly lead: string;
  readonly accent: string;
  readonly body: string;
  readonly index: string;
  readonly indexLabel: string;
  readonly stripLabel: string;
  readonly steps: readonly Step[];
}

const studentCopy: IntroCopy = {
  lead: "A little practice.",
  accent: "A better programmer.",
  body: "Your class labs, one focused workspace. Read the problem, write your solution, and put it to the test.",
  index: "01",
  indexLabel: "LABS / PRACTICE",
  stripLabel: "How labs work",
  steps: [
    {
      icon: "labs",
      title: "Read the problem",
      detail: "Statement, samples & constraints",
      number: "01",
    },
    { icon: "code", title: "Write your solution", detail: "Your approach. C++17.", number: "02" },
    {
      icon: "check",
      title: "Submit & improve",
      detail: "Test verdicts, then TA review",
      number: "03",
    },
  ],
};

const copyByRole = {
  guest: studentCopy,
  student: studentCopy,
  ta: {
    lead: "Set the work.",
    accent: "Review the evidence.",
    body: "Your class labs, submissions, and findings. Create the work, confirm every deduction, and prepare results.",
    index: "02",
    indexLabel: "TEACH / REVIEW",
    stripLabel: "How teaching works",
    steps: [
      { icon: "labs", title: "Create the lab", detail: "Statement, limits & tests", number: "01" },
      {
        icon: "review",
        title: "Resolve the evidence",
        detail: "Model suggestions, TA decisions",
        number: "02",
      },
      {
        icon: "check",
        title: "Prepare release",
        detail: "Deadline and reviews must close",
        number: "03",
      },
    ],
  },
  admin: {
    lead: "The right TAs.",
    accent: "The right classes.",
    body: "Assign a verified, unused account to one class. Every teaching permission stays deliberate and traceable.",
    index: "03",
    indexLabel: "ADMIN / ACCESS",
    stripLabel: "How TA access works",
    steps: [
      {
        icon: "classes",
        title: "Choose the class",
        detail: "One class per assignment",
        number: "01",
      },
      {
        icon: "review",
        title: "Add a verified account",
        detail: "The email must be unused",
        number: "02",
      },
      {
        icon: "check",
        title: "Review TA access",
        detail: "Remove access when needed",
        number: "03",
      },
    ],
  },
} as const;

export function HomeIntro() {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: ["live", "me"],
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });
  const role = me.data?.user.role ?? "guest";
  const copy = copyByRole[role];
  return (
    <>
      <section className="catalog-intro" aria-labelledby="page-heading">
        <div>
          <h1 id="page-heading">
            {copy.lead}
            <br />
            <span>{copy.accent}</span>
          </h1>
          <p>{copy.body}</p>
        </div>
        <div className="intro-index" aria-hidden="true">
          {copy.index}
          <span>{copy.indexLabel}</span>
        </div>
      </section>
      <div className="practice-strip" aria-label={copy.stripLabel}>
        {copy.steps.map((step) => (
          <div key={step.number}>
            <Icon name={step.icon} />
            <span>
              {step.title}
              <small>{step.detail}</small>
            </span>
            <b>{step.number}</b>
          </div>
        ))}
      </div>
    </>
  );
}
