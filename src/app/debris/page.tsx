import type { Metadata } from "next";
import { DebrisPage } from "@/components/pages/debris";

export const metadata: Metadata = { title: "Debris", description: "The tracked debris around Earth: where it is, where it came from, and what isn't tracked." };

export default function Page() {
  return <DebrisPage />;
}
