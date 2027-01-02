"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { ApiProblem, getCurrentUser, listLabs } from "../lib/live/api";
import { currentUserKey, visibleSessionUser } from "../lib/live/session";
import {
  LabCatalogGuest,
  LabCatalogView,
  type CatalogAvailability,
  type CatalogReadState,
} from "./lab-catalog-view";
import { useLiveSession } from "./live/live-shell";
import { isReadAccessError, LiveReadError } from "./live/live-status";
import { PageLoading } from "./ui/recovery";

export function LabBrowser() {
  const auth = useLiveSession();
  const [selectedClass, setSelectedClass] = useState("");
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState<CatalogAvailability>("All labs");
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(0);
  const me = useQuery({
    queryKey: currentUserKey(auth.cacheScope),
    queryFn: getCurrentUser,
    enabled: auth.ready && !auth.closing,
    retry: false,
    gcTime: 0,
    staleTime: 30_000,
  });
  const user = visibleSessionUser(auth, me);
  const classes = user ? (me.data?.classes ?? []) : [];
  const classId = classes.some((item) => item.id === selectedClass)
    ? selectedClass
    : (classes[0]?.id ?? "");
  const labPages = useInfiniteQuery({
    queryKey: ["live", "catalog", auth.cacheScope, user?.id, classId, reload],
    queryFn: ({ pageParam }) => listLabs(classId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: !!user && classId !== "",
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (!auth.ready || auth.closing || me.isPending) {
    return <PageLoading>Checking your workspace.</PageLoading>;
  }
  if (me.isError && !(me.error instanceof ApiProblem && me.error.status === 401)) {
    return (
      <LiveReadError
        title="Labs unavailable"
        error={me.error}
        retry={() => void me.refetch()}
        pending={me.isFetching}
        headingLevel={2}
      />
    );
  }
  if (!user) return <LabCatalogGuest />;
  if (isReadAccessError(labPages.error)) {
    return <LiveReadError title="Labs unavailable" error={labPages.error} headingLevel={2} />;
  }

  const read: CatalogReadState =
    labPages.isError && labPages.data === undefined
      ? { kind: "error", error: labPages.error, pending: labPages.isFetching }
      : labPages.data === undefined && classId !== ""
        ? { kind: "loading" }
        : {
            kind: "ready",
            items: labPages.data?.pages.flatMap((page) => page.items) ?? [],
            hasMore: (labPages.data?.pages.at(-1)?.nextCursor ?? null) !== null,
            morePending: labPages.isFetchingNextPage,
            moreError: labPages.isFetchNextPageError,
            refreshPending: labPages.isFetching && !labPages.isFetchingNextPage,
            refreshError: labPages.isError && !labPages.isFetchNextPageError,
          };

  return (
    <LabCatalogView
      role={user.role}
      classes={classes}
      classId={classId}
      search={query}
      availability={availability}
      now={now}
      read={read}
      onClassChange={setSelectedClass}
      onSearchChange={setQuery}
      onAvailabilityChange={setAvailability}
      onRetry={() => {
        if (read.kind === "error") setReload((value) => value + 1);
        else void labPages.refetch();
      }}
      onLoadMore={() => void labPages.fetchNextPage()}
    />
  );
}
