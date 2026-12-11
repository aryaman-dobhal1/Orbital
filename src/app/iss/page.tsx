import type { Metadata } from "next";
import { IssPage } from "@/components/pages/iss";

export const metadata: Metadata = { title: "Space stations", description: "Where the International Space Station and Tiangong are right now, computed from public orbital elements." };

export default function Page() {
  return <IssPage />;
}
