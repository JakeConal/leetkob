import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";

import { AccountControls, WorkspaceNavView } from "../components/ui/workspace-chrome.js";
import {
  availableSessionStorage,
  clearProtectedSession,
  CSRF_STORAGE_KEY,
  currentUserKey,
  readCsrfToken,
  visibleSessionUser,
  writeCsrfToken,
} from "../lib/live/session.js";

const ta = { id: "synthetic-ta", role: "ta" as const, displayName: "Synthetic TA" };
const student = {
  id: "synthetic-student",
  role: "student" as const,
  displayName: "Synthetic student",
};
const ready = { ready: true, closing: false };

test("identity presentation requires a successful read for a ready, open session", () => {
  for (const state of [
    { ready: false, closing: false },
    { ready: true, closing: true },
  ]) {
    assert.equal(visibleSessionUser(state, { isSuccess: true, data: { user: ta } }), undefined);
  }
  const failed = visibleSessionUser(ready, { isSuccess: false, data: { user: ta } });
  const account = render(h(AccountControls, { user: failed, canSignOut: true }));
  const nav = render(h(WorkspaceNavView, { role: failed?.role, pathname: "/labs" }));
  assert.equal(failed, undefined);
  assert.doesNotMatch(account + nav, /Synthetic TA|Release results|Sign out/);
  assert.match(account, /Sign in/);
  assert.equal(visibleSessionUser(ready, { isSuccess: true, data: { user: student } }), student);
});

test("optional session storage does not prevent reading, writing or evicting protected data", () => {
  const blocked = () => {
    throw new Error("Storage access denied");
  };
  assert.equal(availableSessionStorage(blocked), null);
  assert.equal(readCsrfToken({ getItem: blocked }), null);
  assert.equal(readCsrfToken(null), null);
  assert.doesNotThrow(() => writeCsrfToken({ setItem: blocked }, "synthetic-token"));
  assert.doesNotThrow(() => writeCsrfToken(null, "synthetic-token"));
  for (const storage of [null, { removeItem: blocked }]) {
    const client = new QueryClient();
    client.setQueryData(currentUserKey(1), { user: ta });
    client.setQueryData(["live", "reviews", 1], { private: "synthetic evidence" });
    clearProtectedSession(storage, client);
    assert.equal(client.getQueryCache().getAll().length, 0);
  }
});

test("session storage only manages its own CSRF key", () => {
  const values = new Map([["unrelated", "keep"]]);
  const store = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  writeCsrfToken(store, " synthetic ");
  assert.equal(readCsrfToken(store), "synthetic");
  clearProtectedSession(store, { clear() {} });
  assert.equal(values.has(CSRF_STORAGE_KEY), false);
  assert.equal(values.get("unrelated"), "keep");
});

test("real query refetch failure cannot display the previous identity from retained data", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new QueryObserver(client, {
    queryKey: currentUserKey(0),
    queryFn: async () => ({ user: ta }),
  });
  try {
    const first = await observer.refetch();
    assert.equal(visibleSessionUser(ready, first)?.id, ta.id);
    observer.setOptions({
      queryKey: currentUserKey(0),
      retry: false,
      queryFn: async () => {
        throw new Error("Synthetic identity read failure");
      },
    });
    const failed = await observer.refetch();
    assert.equal(failed.isError, true);
    assert.equal(failed.data?.user.id, ta.id);
    assert.equal(visibleSessionUser(ready, failed), undefined);
  } finally {
    observer.destroy();
    client.clear();
  }
});

test("scope change and cache eviction prevent a delayed old query affecting the new user", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const oldKey = currentUserKey(4);
  const newKey = currentUserKey(5);
  assert.notDeepEqual(oldKey, newKey);
  let finishOld!: (result: { user: typeof ta }) => void;
  const oldResponse = new Promise<{ user: typeof ta }>((resolve) => {
    finishOld = resolve;
  });
  const oldRead = client
    .fetchQuery({ queryKey: oldKey, queryFn: () => oldResponse })
    .catch(() => undefined);
  client.setQueryData(["live", "grades", 4], { grade: "synthetic prior grade" });
  clearProtectedSession(null, client);
  await client.fetchQuery({ queryKey: newKey, queryFn: async () => ({ user: student }) });
  finishOld({ user: ta });
  await oldRead;
  await Promise.resolve();
  assert.equal(client.getQueryData(oldKey), undefined);
  assert.equal(client.getQueryData(["live", "grades", 4]), undefined);
  assert.deepEqual(client.getQueryData(newKey), { user: student });
  client.clear();
});
