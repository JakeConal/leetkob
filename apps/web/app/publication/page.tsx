import type { Metadata } from "next";

import { ReleaseResults } from "../../components/live/release-results";
import styles from "../../components/live/assessment-workflows.module.css";

export const metadata: Metadata = {
  title: "Release results | LeeTKOB",
  description: "Review live lab readiness and deliberately release final results to your class.",
};

export default function PublicationPage() {
  return (
    <div className={`live-workspace practice-tools ${styles["publication"]}`}>
      <section className="live-page" aria-labelledby="release-heading">
        <header className="live-page-head">
          <div className="live-heading-group">
            <h1 id="release-heading">Release results</h1>
            <p className="live-muted">
              Choose a class and lab to check readiness or open your result. An assigned TA releases
              final grades after the deadline, once processing and reviews are complete.
            </p>
          </div>
        </header>
        <ReleaseResults />
      </section>
    </div>
  );
}
