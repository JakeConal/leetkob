/**
 * Pure publication-readiness rule kept for the documented release contract.
 * The release guide intentionally shows no invented lab names, review counts,
 * or “ready” state; live readiness belongs to a future release implementation.
 */
export function isPublicationBlocked(lab: {
  readonly deadlinePassed: boolean;
  readonly pendingReviews: number;
}): boolean {
  return !lab.deadlinePassed || lab.pendingReviews > 0;
}
