import type { Metadata } from "next";
import { PassesPage } from "@/components/pages/passes";

export const metadata: Metadata = { title: "Passes over you", description: "When the ISS or any satellite crosses your sky, and whether you can see it with the naked eye." };

export default function Page() {
  return <PassesPage />;
}
