import type { Metadata } from "next";
import { DatabasePage } from "@/components/pages/database";

export const metadata: Metadata = { title: "Database", description: "Search every cataloged object in orbit: names, owners, orbits, element ages and sources." };

export default function Page() {
  return <DatabasePage />;
}
