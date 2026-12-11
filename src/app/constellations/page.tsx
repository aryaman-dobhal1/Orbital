import type { Metadata } from "next";
import { ConstellationsPage } from "@/components/pages/constellations";

export const metadata: Metadata = { title: "Constellations", description: "Starlink, OneWeb, GPS, Galileo and the other large satellite constellations." };

export default function Page() {
  return <ConstellationsPage />;
}
