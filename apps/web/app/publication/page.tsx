import type { Metadata } from "next";

import { ReleaseResults } from "../../components/live/release-results";
import "../live/live.css";
import "../live/practice.css";

export const metadata: Metadata = {
  title: "Release results | LeeTKOB",
  description: "Review live lab readiness and deliberately release final results to your class.",
};

export default function PublicationPage() {
  return (
    <div className="live-workspace practice-tools">
      <section className="live-page" aria-labelledby="release-heading">
        <header className="live-page-head">
          <div className="live-heading-group">
            <h1 id="release-heading">Release results</h1>
            <p className="live-muted">
              Select a lab to check its readiness. Final grades stay private until an assigned TA
              confirms publication.
            </p>
          </div>
        </header>
        <ReleaseResults />
      </section>
    </div>
  );
}
