import type { Metadata } from "next";
import { ControlPage } from "@/components/pages/control";

export const metadata: Metadata = { title: "Control room", description: "A full-screen view of everything in orbit, with live events." };

export default function Page() {
  return <ControlPage />;
}
