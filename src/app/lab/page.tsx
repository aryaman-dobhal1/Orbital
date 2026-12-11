import type { Metadata } from "next";
import { LabPage } from "@/components/pages/lab";

export const metadata: Metadata = { title: "Simulation lab", description: "Design a hypothetical orbit and watch it move. Not real tracking." };

export default function Page() {
  return <LabPage />;
}
