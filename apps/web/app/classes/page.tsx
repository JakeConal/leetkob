import type { Metadata } from "next";

import { AppShell } from "../../components/app-shell";
import { ClassList } from "./class-list";

export const metadata: Metadata = {
  title: "Classes | LeeTKOB",
  description: "Your classes and lab workspace.",
};

export default function ClassesPage() {
  return (
    <AppShell
      rail={
        <section className="rail-block" aria-labelledby="access-heading">
          <p className="rail-index" aria-hidden="true">
            02
          </p>
          <h2 id="access-heading">Your class access</h2>
          <div className="check-list">
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Your assigned role</strong>
                <small>Your account determines which classes and labs you can access.</small>
              </span>
            </div>
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Labs from your TA</strong>
                <small>Your assigned teaching assistant creates and manages class labs.</small>
              </span>
            </div>
            <div className="check-row">
              <span className="status-mark" aria-hidden="true" />
              <span>
                <strong>Private by default</strong>
                <small>Sign out when you finish, especially on a shared computer.</small>
              </span>
            </div>
          </div>
        </section>
      }
    >
      <section className="intro" aria-labelledby="page-heading">
        <div className="section-index" aria-hidden="true">
          01
        </div>
        <div>
          <h1 id="page-heading">Classes</h1>
          <p>Your classroom, connected. Find your enrolled classes and access their labs.</p>
        </div>
      </section>

      <ClassList />
    </AppShell>
  );
}
