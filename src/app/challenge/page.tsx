import type { Metadata } from "next";
import { ChallengePage } from "@/components/pages/challenge";

export const metadata: Metadata = { title: "Orbit challenge", description: "Six questions about what is in orbit right now, answered from the live catalogue." };

export default function Page() {
  return <ChallengePage />;
}
