import type { Metadata } from "next";
import { LaunchesPage } from "@/components/pages/launches";

export const metadata: Metadata = { title: "Launch archive", description: "Every orbital launch since 1957, with the milestones that shaped the orbital population." };

export default function Page() {
  return <LaunchesPage />;
}
