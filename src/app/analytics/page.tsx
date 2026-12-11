import type { Metadata } from "next";
import { AnalyticsPage } from "@/components/pages/analytics";

export const metadata: Metadata = { title: "Analytics", description: "How the orbital population has grown, where it sits, and who owns it." };

export default function Page() {
  return <AnalyticsPage />;
}
