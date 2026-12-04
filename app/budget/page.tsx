import type { Metadata } from "next";

import { ComingSoon } from "@/components/coming-soon";
import { getSubApp } from "@/lib/sub-apps";

export const metadata: Metadata = { title: getSubApp("budget").title };

export default function Page() {
  return <ComingSoon slug="budget" />;
}
