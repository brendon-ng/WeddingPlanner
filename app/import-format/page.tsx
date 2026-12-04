import type { Metadata } from "next";

import { FormatGuide } from "@/components/guest-list/format-guide";

export const metadata: Metadata = {
  title: "Guest list format",
  description: "How to format a guest list (CSV, JSON or a plain list) for import into The Cutoff, with a prompt for AI assistants.",
};

export default function ImportFormatPage() {
  return <FormatGuide />;
}
