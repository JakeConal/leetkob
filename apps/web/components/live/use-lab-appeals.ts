import { useInfiniteQuery } from "@tanstack/react-query";

import { labAppealsKey, listLabAppeals } from "../../lib/live/appeals";
import { useLiveSession } from "./live-shell";

export function useLabAppeals(labId: string) {
  const session = useLiveSession();
  return useInfiniteQuery({
    queryKey: labAppealsKey(labId, session.cacheScope),
    queryFn: ({ pageParam, signal }) => listLabAppeals(labId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: session.ready && !session.closing,
    retry: false,
    gcTime: 0,
  });
}
