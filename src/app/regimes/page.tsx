import type { Metadata } from "next";
import { RegimesPage } from "@/components/pages/regimes";

export const metadata: Metadata = { title: "Orbital regimes", description: "Low, medium, geosynchronous, highly elliptical, sun-synchronous and polar orbits, with the objects in each." };

export default function Page() {
  return <RegimesPage />;
}
