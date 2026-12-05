"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { ProblemAlert } from "../../components/problem-alert";
import { summarizeError, type ApiErrorSummary } from "../../lib/api-client";
import { signIn } from "../../lib/session-client";

type FieldErrors = {
  readonly email?: string;
  readonly password?: string;
};

function validate(email: string, password: string): FieldErrors {
  const errors: { email?: string; password?: string } = {};
  if (email.trim() === "") errors.email = "Enter your assessment email.";
  if (password === "") errors.password = "Enter your password.";
  return errors;
}

function safeReturnTo(raw: string | null): string {
  if (raw === null || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/classes";
  }
  try {
    const target = new URL(raw, window.location.origin);
    if (target.origin !== window.location.origin) return "/classes";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/classes";
  }
}

export function SignInForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<ApiErrorSummary | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setProblem(null);
    const nextErrors = validate(email, password);
    if (nextErrors.email !== undefined || nextErrors.password !== undefined) {
      setErrors(nextErrors);
      document.getElementById(nextErrors.email === undefined ? "password" : "email")?.focus();
      return;
    }
    setErrors({});
    setPending(true);
    try {
      await signIn(email.trim(), password);
      setPassword("");
      router.push(safeReturnTo(new URLSearchParams(window.location.search).get("next")));
    } catch (error) {
      setProblem(summarizeError(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="sign-in-heading">
      <div className="panel-heading">
        <h2 id="sign-in-heading">Assessment account</h2>
        <p>Use the account provided for your class.</p>
      </div>

      <form className="form-stack" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            spellCheck={false}
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setErrors((current) => {
                const next = { ...current };
                delete next.email;
                return next;
              });
            }}
            aria-invalid={errors.email !== undefined}
            aria-describedby={errors.email === undefined ? "email-hint" : "email-hint email-error"}
          />
          <p className="field-hint" id="email-hint">
            For example <code>ta1@leetkob.local</code>.
          </p>
          {errors.email === undefined ? null : (
            <p className="field-error" id="email-error">
              {errors.email}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setErrors((current) => {
                const next = { ...current };
                delete next.password;
                return next;
              });
            }}
            aria-invalid={errors.password !== undefined}
            aria-describedby={
              errors.password === undefined ? "password-hint" : "password-hint password-error"
            }
          />
          <p className="field-hint" id="password-hint">
            Use the password provided with your assessment account.
          </p>
          {errors.password === undefined ? null : (
            <p className="field-error" id="password-error">
              {errors.password}
            </p>
          )}
        </div>

        {problem === null ? null : <ProblemAlert problem={problem} />}

        <div className="actions">
          <button className="primary-action" type="submit" disabled={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </button>
          <Link className="inline-action" href="/">
            Back to labs
          </Link>
        </div>
      </form>
    </section>
  );
}
