import type { ReactNode } from "react";

import { Icon } from "../icon";

export function AccountFrame({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="account-layout">
      <div className="account-main">{children}</div>
      <aside className="account-guide" aria-label="Account guidance">
        <p className="live-role-badge">Your assessment workspace</p>
        <h2>
          One account.
          <br />
          The right access.
        </h2>
        <p className="live-muted">
          A focused place to practice, review evidence, and follow your progress.
        </p>
        <ol>
          <li>
            <span aria-hidden="true">01</span>
            <div>
              <strong>Verify your identity</strong>
              <p>Use your email to create an account or sign in.</p>
            </div>
          </li>
          <li>
            <span aria-hidden="true">02</span>
            <div>
              <strong>Join your classroom</strong>
              <p>Students join by invitation. Teaching access is assigned.</p>
            </div>
          </li>
          <li>
            <span aria-hidden="true">03</span>
            <div>
              <strong>Work with clear feedback</strong>
              <p>
                Test verdicts inform your progress. TAs confirm deductions before results are
                released.
              </p>
            </div>
          </li>
        </ol>
        <p className="account-guide-note">
          <Icon name="lock" size={18} /> Your role determines what you can view and change.
        </p>
      </aside>
    </div>
  );
}
