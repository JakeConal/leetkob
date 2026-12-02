import type { Metadata } from "next";

import { AdminClasses } from "../../../components/live/onboarding";

export const metadata: Metadata = {
  title: "TA administration | LeeTKOB",
  description: "Assign verified accounts as teaching assistants for one class.",
};

export default function AdminClassesPage() {
  return <AdminClasses />;
}
