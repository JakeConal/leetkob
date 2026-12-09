import type { Metadata } from "next";

import { AuthCard } from "../../components/live/auth-card";
import { SignInForm } from "../../components/live/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in | LeeTKOB",
  description: "Sign in to your LeeTKOB account.",
};

export default function LiveSignInPage() {
  return (
    <AuthCard>
      <SignInForm />
    </AuthCard>
  );
}
