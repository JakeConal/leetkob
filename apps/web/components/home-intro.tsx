"use client";

import { useQuery } from "@tanstack/react-query";

import { getCurrentUser } from "../lib/live/api";
import { currentUserKey, visibleSessionUser } from "../lib/live/session";
import { useLiveSession } from "./live/live-shell";
const studentCopy = {
  lead: "A little practice.",
  accent: "A better programmer.",
  body: "Find your class labs, read the problem, and submit your C++17 solution for judging.",
};

const copyByRole = {
  guest: studentCopy,
  student: studentCopy,
  ta: {
    lead: "Set the work.",
    accent: "Review the evidence.",
    body: "Browse class labs and open the review queue for work assigned to you.",
  },
  admin: {
    lead: "Every class.",
    accent: "Clear oversight.",
    body: "Browse every class’s labs and review evidence with read-only access.",
  },
} as const;

export function HomeIntro() {
  const session = useLiveSession();
  const me = useQuery({
    queryKey: currentUserKey(session.cacheScope),
    queryFn: getCurrentUser,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });
  const role = visibleSessionUser(session, me)?.role ?? "guest";
  const copy = copyByRole[role];
  return (
    <section className="catalog-intro" aria-labelledby="page-heading">
      <div>
        <h1 id="page-heading">
          {copy.lead} <span>{copy.accent}</span>
        </h1>
        <p>{copy.body}</p>
      </div>
    </section>
  );
}
