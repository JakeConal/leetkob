// Injected at image build time. An unversioned local build must not claim a release SHA.
export function GET(): Response {
  const revision = process.env["LEETKOB_COMMIT"] ?? "";
  return Response.json(
    { commit: /^[0-9a-f]{40}$/.test(revision) ? revision : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
