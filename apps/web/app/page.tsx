import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, ViewTransition } from "react";

import { Icon } from "../components/icon";
import { SyntaxSpans } from "../components/syntax-spans";
import { ActionLink } from "../components/ui/actions";
import { highlightCpp } from "../lib/cpp-highlight";
import { splitSyntaxLines } from "../lib/syntax-tokens";
import styles from "./landing.module.css";

export const metadata: Metadata = {
  title: "LeeTKOB | Programming labs",
  description: "Solve class labs in C++17, check your test results, and get TA-reviewed feedback.",
};

const exampleSource = `#include <iostream>

int main() {
    int a, b;
    std::cin >> a >> b;
    std::cout << a + b << '\\n';
    return 0;
}`;
const exampleLines = splitSyntaxLines(highlightCpp(exampleSource));

const workflow = [
  {
    title: "Open your lab",
    description: "Read the problem, constraints, and sample cases.",
  },
  {
    title: "Submit your solution",
    description: "Write C++17 in the browser and check the judge’s verdict.",
  },
  {
    title: "Read reviewed feedback",
    description: "See your grade and TA-confirmed deductions after publication.",
  },
] as const;

export default function HomePage() {
  return (
    <div className={styles["page"]}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className={`sticky-masthead ${styles["header"]}`}>
        <div className={styles["headerInner"]}>
          <Link className={`wordmark ${styles["brand"]}`} href="/" aria-label="LeeTKOB home">
            <span className="brand-mark">
              <Icon name="code" size={22} />
            </span>
            LeeTKOB<span className="brand-period">.</span>
          </Link>
          <nav className={styles["headerNav"]} aria-label="Main navigation">
            <Link className={styles["headerLink"]} href="/labs">
              Labs
            </Link>
            <ActionLink
              className={styles["headerSignIn"]}
              href="/live"
              prefetch
              transitionTypes={["sign-in"]}
            >
              Sign in <Icon name="arrow" size={18} />
            </ActionLink>
          </nav>
        </div>
      </header>
      <main id="main-content" className={styles["container"]} tabIndex={-1}>
        <section className={styles["hero"]} aria-labelledby="hero-heading">
          <div className={styles["heroCopy"]}>
            <h1 id="hero-heading">
              Write code. <span>Learn by doing.</span>
            </h1>
            <p className={styles["lead"]}>
              Solve your C++17 class labs, check your test results, and get feedback from your
              teaching assistant.
            </p>
            <div className={styles["actions"]}>
              <ActionLink
                className={styles["primaryAction"]}
                href="/live"
                prefetch
                transitionTypes={["sign-in"]}
              >
                Sign in <Icon name="arrow" size={20} />
              </ActionLink>
              <a className={styles["sectionLink"]} href="#how-it-works">
                How it works <Icon name="arrow" size={16} />
              </a>
            </div>
          </div>
          <div className={styles["previewSlot"]}>
            <ViewTransition
              name="account-card"
              share={{ "sign-in": "account-card", default: "none" }}
              default="none"
            >
              <figure className={styles["preview"]}>
                <figcaption className={styles["previewHeader"]}>
                  <span>
                    <Icon name="code" size={18} /> Example lab
                  </span>
                  <span className={styles["language"]}>C++17</span>
                </figcaption>
                <div className={styles["exampleProblem"]}>
                  <h2>Add two integers</h2>
                  <p>Read two integers and print their sum.</p>
                </div>
                <div className={styles["editor"]}>
                  <div className={styles["fileName"]}>solution.cpp</div>
                  <div className={styles["source"]}>
                    <span className={styles["lineNumbers"]} aria-hidden="true">
                      {exampleLines.map((_, index) => index + 1).join("\n")}
                    </span>
                    <pre tabIndex={0} aria-label="Example C++17 solution">
                      <code>
                        {exampleLines.map((tokens, index) => (
                          <Fragment key={index}>
                            {index === 0 ? null : "\n"}
                            <span className={styles["sourceLine"]}>
                              <SyntaxSpans tokens={tokens} />
                            </span>
                          </Fragment>
                        ))}
                      </code>
                    </pre>
                  </div>
                </div>
                <div className={styles["sampleInset"]}>
                  <div className={styles["sample"]}>
                    <span>
                      <Icon name="check" size={19} /> Sample passed
                    </span>
                    <dl>
                      <div>
                        <dt>Input</dt>
                        <dd>2 3</dd>
                      </div>
                      <div>
                        <dt>Output</dt>
                        <dd>5</dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </figure>
            </ViewTransition>
          </div>
        </section>
        <section
          id="how-it-works"
          className={styles["workflow"]}
          aria-labelledby="workflow-heading"
        >
          <h2 id="workflow-heading">How it works</h2>
          <ol className={styles["steps"]} role="list">
            {workflow.map(({ title, description }, index) => (
              <li key={title}>
                <span className={styles["stepNumber"]} aria-hidden="true">
                  {index + 1}
                </span>
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  );
}
