import type { Metadata } from "next";

import { Dashboard } from "../../../components/live/dashboard";

export const metadata: Metadata = {
  title: "Workspace overview | LeeTKOB",
};

export default function DashboardPage() {
  return <Dashboard />;
}
