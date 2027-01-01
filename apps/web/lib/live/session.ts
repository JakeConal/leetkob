export const CSRF_STORAGE_KEY = "leetkob.live.csrf";

/** Even accessing window.sessionStorage can throw in restricted contexts. */
export function availableSessionStorage(getStorage: () => Storage): Storage | null {
  try {
    return getStorage();
  } catch {
    return null;
  }
}

export function readCsrfToken(storage: Pick<Storage, "getItem"> | null): string | null {
  try {
    const value = storage?.getItem(CSRF_STORAGE_KEY);
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function writeCsrfToken(storage: Pick<Storage, "setItem"> | null, token: string): void {
  try {
    storage?.setItem(CSRF_STORAGE_KEY, token);
  } catch {
    // The live session still owns the in-memory token until this tab closes.
  }
}

export function clearProtectedSession(
  storage: Pick<Storage, "removeItem"> | null,
  cache: { clear(): void },
): void {
  try {
    storage?.removeItem(CSRF_STORAGE_KEY);
  } catch {
    // Storage restrictions must never prevent protected query eviction.
  }
  cache.clear();
}

/** Same shape as the existing scoped route queries; no identity can cross an epoch. */
export function currentUserKey(cacheScope: number) {
  return ["live", "me", cacheScope] as const;
}

/** A failed refetch may retain query data. It is not proof of the current identity. */
export function visibleSessionUser<T>(
  session: { readonly ready: boolean; readonly closing: boolean },
  read: { readonly isSuccess: boolean; readonly data?: { readonly user: T } | undefined },
): T | undefined {
  return session.ready && !session.closing && read.isSuccess ? read.data?.user : undefined;
}
