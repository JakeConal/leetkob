import type { Metadata } from "next";

import { AuthCard } from "../../../components/live/auth-card";
import { RegisterForm } from "../../../components/live/onboarding";

export const metadata: Metadata = {
  title: "Create account | LeeTKOB",
  description: "Register a verified student account for the assessment workspace.",
};

export default function RegisterPage() {
  return (
    <AuthCard variant="register">
      <RegisterForm />
    </AuthCard>
  );
}
