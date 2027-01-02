import React, { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";

import { onboardingFailure, type OnboardingFailure } from "../../lib/live/onboarding-feedback";
import { Icon } from "../icon";
import { ActionButton } from "../ui/actions";
import { Feedback } from "../ui/feedback";
import { InputField } from "../ui/fields";

void React;

/** A neutral request receipt is not proof of account existence or mail delivery. */
export function RegistrationView({
  onRegister,
  onResend,
}: {
  readonly onRegister: (email: string) => Promise<void>;
  readonly onResend: (email: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [failure, setFailure] = useState<OnboardingFailure | null>(null);
  const [pending, setPending] = useState<"register" | "resend" | null>(null);
  const requestInFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const resendButton = useRef<HTMLButtonElement>(null);
  const restoreEmail = useRef(false);
  const restoreResend = useRef(false);
  const accepted = sentEmail !== null;

  useEffect(() => {
    if (accepted) heading.current?.focus();
    else if (restoreEmail.current) {
      emailInput.current?.focus();
      emailInput.current?.select();
      restoreEmail.current = false;
    }
  }, [accepted]);

  useEffect(() => {
    if (pending) return;
    if (accepted && restoreResend.current) {
      resendButton.current?.focus();
      restoreResend.current = false;
    } else if (!accepted && failure) emailInput.current?.focus();
  }, [accepted, failure, pending]);

  async function send(kind: "register" | "resend", address: string) {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setPending(kind);
    setFailure(null);
    setResent(false);
    if (kind === "resend") restoreResend.current = true;
    try {
      if (kind === "register") {
        await onRegister(address);
        setSentEmail(address);
      } else {
        await onResend(address);
        setResent(true);
      }
    } catch (error) {
      setFailure(onboardingFailure("registration", error));
    } finally {
      requestInFlight.current = false;
      setPending(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accepted) void send("register", email);
  }

  return (
    <>
      <div className="auth-heading">
        <h1 id="register-heading" ref={heading} tabIndex={accepted ? -1 : undefined}>
          {accepted ? "Check your inbox" : "Create account"}
        </h1>
        <p>
          {accepted
            ? "If this address is eligible, look for a verification email. Open the link within 24 hours to finish creating your account."
            : "Student registration is verified by email. TA access is assigned by an administrator."}
        </p>
      </div>
      {sentEmail !== null ? (
        <div className="registration-receipt">
          {failure ? (
            <Feedback tone="error" announce="assertive">
              {failure.message}
            </Feedback>
          ) : null}
          {resent ? (
            <Feedback tone="info" announce="polite">
              If this address is eligible, look for another verification email.
            </Feedback>
          ) : null}
          <ActionButton
            block
            pending={pending === "resend"}
            ref={resendButton}
            onClick={() => void send("resend", sentEmail)}
          >
            {pending === "resend" ? "Sending." : "Resend verification email"}
          </ActionButton>
          <ActionButton
            block
            variant="secondary"
            disabled={pending !== null}
            onClick={() => {
              restoreEmail.current = true;
              setSentEmail(null);
              setResent(false);
              setFailure(null);
            }}
          >
            Use another email
          </ActionButton>
        </div>
      ) : (
        <form
          className="auth-form"
          aria-labelledby="register-heading"
          method="post"
          aria-busy={pending !== null}
          onSubmit={submit}
        >
          {failure ? (
            <Feedback id="register-error" tone="error" announce="assertive">
              {failure.message}
            </Feedback>
          ) : null}
          <InputField
            label="Email"
            id="register-email"
            ref={emailInput}
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={pending !== null}
            value={email}
            aria-invalid={failure?.kind === "validation" || undefined}
            aria-describedby={failure?.kind === "validation" ? "register-error" : undefined}
            onChange={(event) => {
              setEmail(event.target.value);
              if (failure?.kind === "validation") setFailure(null);
            }}
          />
          <ActionButton block type="submit" pending={pending === "register"}>
            {pending === "register" ? (
              "Sending."
            ) : (
              <>
                Send verification link <Icon name="arrow" size={18} />
              </>
            )}
          </ActionButton>
        </form>
      )}
      <span className="sr-only" role="status">
        {pending ? "Sending verification request." : ""}
      </span>
      <p className="auth-switch">
        Already registered?{" "}
        <Link href="/live" prefetch transitionTypes={["sign-in"]}>
          Sign in
        </Link>
      </p>
    </>
  );
}
