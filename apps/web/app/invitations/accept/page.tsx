import type { Metadata } from "next";

import { InvitationAccept } from "../../../components/live/onboarding";

export const metadata: Metadata = {
  title: "Class invitation | LeeTKOB",
  description: "Sign in with the invited email and join your class.",
};

export default function InvitationPage() {
  return <InvitationAccept />;
}
