import type { Metadata } from "next";

import { AuthCard } from "../../components/live/auth-card";
import { SignInForm } from "../../components/live/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in | LeeTKOB",
  description: "Access your LeeTKOB labs, classes, and reviewed results.",
};

export default function LiveSignInPage() {
  return (
    <AuthCard variant="sign-in">
      <SignInForm />
    </AuthCard>
  );
}
