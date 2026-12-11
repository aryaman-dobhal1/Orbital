import type { Metadata } from "next";
import { StoriesPage } from "@/components/pages/stories";

export const metadata: Metadata = { title: "Stories", description: "Guided tours of the orbital environment." };

export default function Page() {
  return <StoriesPage />;
}
