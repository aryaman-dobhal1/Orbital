import type { Metadata } from "next";
import { ConjunctionsPage } from "@/components/pages/conjunctions";

export const metadata: Metadata = { title: "Close approaches", description: "Predicted close approaches between cataloged objects, from CelesTrak SOCRATES screening of public elements." };

export default function Page() {
  return <ConjunctionsPage />;
}
