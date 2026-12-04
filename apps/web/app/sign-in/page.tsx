import type { Metadata } from "next";

import { AppShell } from "../../components/app-shell";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Sign in | LeeTKOB",
  description: "Sign in to the PA#3 assessment workspace with a synthetic account.",
};

export default function SignInPage() {
  return (
    <AppShell
      rail={
        <section className="sign-in-aside">
          <span className="accent-rule" />
          <h2>
            Good code starts
            <br />
            with a little practice.
          </h2>
          <p>Read carefully. Build thoughtfully. Learn from every submission.</p>
          <ol className="sign-in-benefits">
            <li>Class labs in one place</li>
            <li>A focused C++17 workspace</li>
            <li>Test verdicts and TA review</li>
          </ol>
        </section>
      }
    >
      <section className="intro" aria-labelledby="page-heading">
        <div className="section-index" aria-hidden="true">
          01
        </div>
        <div>
          <h1 id="page-heading">Sign in</h1>
          <p>
            Welcome back. Sign in with your assessment account to continue to your classes and labs.
          </p>
        </div>
      </section>

      <SignInForm />
    </AppShell>
  );
}
