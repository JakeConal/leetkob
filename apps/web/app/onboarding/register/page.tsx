import type { Metadata } from "next";

import { RegisterForm } from "../../../components/live/onboarding";

export const metadata: Metadata = {
  title: "Create account | LeeTKOB",
  description: "Register a verified student account for the assessment workspace.",
};

export default function RegisterPage() {
  return <RegisterForm />;
}
