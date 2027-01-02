interface Draft {
  readonly source: string;
  readonly savedAt: number;
}

function draftKey(userId: string, labId: string): string {
  return `leetkob.live.draft:${JSON.stringify([userId, labId])}`;
}

export function readDraft(storage: Storage, userId: string, labId: string): Draft | null {
  const stored = storage.getItem(draftKey(userId, labId));
  if (stored === null) return null;
  try {
    const value: unknown = JSON.parse(stored);
    if (
      value !== null &&
      typeof value === "object" &&
      "source" in value &&
      typeof value.source === "string" &&
      value.source !== "" &&
      "savedAt" in value &&
      typeof value.savedAt === "number" &&
      Number.isFinite(value.savedAt)
    ) {
      return { source: value.source, savedAt: value.savedAt };
    }
  } catch {
    // Invalid stored data should not prevent the editor from opening.
  }
  return null;
}

export function writeDraft(
  storage: Storage,
  userId: string,
  labId: string,
  source: string,
): Draft | null {
  const key = draftKey(userId, labId);
  if (source === "") {
    storage.removeItem(key);
    return null;
  }
  const draft = { source, savedAt: Date.now() };
  storage.setItem(key, JSON.stringify(draft));
  return draft;
}
