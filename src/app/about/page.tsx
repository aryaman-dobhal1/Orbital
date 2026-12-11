import type { Metadata } from "next";
import { AboutPage } from "@/components/pages/about";

export const metadata: Metadata = { title: "Data and methods", description: "Where Orbital's data comes from, how positions are computed, and how accurate they are." };

export default function Page() {
  return <AboutPage />;
}
