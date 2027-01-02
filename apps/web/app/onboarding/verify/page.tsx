import type { Metadata } from "next";

import { AccountFrame } from "../../../components/live/account-frame";
import { VerifyForm } from "../../../components/live/onboarding";

export const metadata: Metadata = {
  title: "Verify email | LeeTKOB",
  description: "Choose a password and finish creating your verified student account.",
};

export default function VerifyPage() {
  return (
    <AccountFrame variant="verification">
      <VerifyForm />
    </AccountFrame>
  );
}
