import Link from "next/link";

import { getSubApp } from "@/lib/sub-apps";

/** Placeholder page for a sub app that has not been built yet. */
export function ComingSoon({ slug }: { slug: string }) {
  const app = getSubApp(slug);
  return (
    <div className="space-y-3">
      <Link href="/" className="text-sm text-rose-700 hover:underline dark:text-rose-300">
        &larr; All tools
      </Link>
      <h1 className="font-serif text-3xl">{app.title}</h1>
      <p className="text-stone-600 dark:text-stone-400">{app.description}</p>
      <p className="text-stone-500">This tool has not been built yet.</p>
    </div>
  );
}
