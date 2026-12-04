import Link from "next/link";

import { subApps } from "@/lib/sub-apps";

export default function Home() {
  return (
    <div className="space-y-8">
      <div className="rounded-xl bg-rose-600 px-5 py-4 text-center text-lg font-semibold text-white">
        Preview build: if you can see this, Vercel PR previews work.
      </div>
      <div className="space-y-2">
        <h1 className="font-serif text-4xl">Plan the wedding</h1>
        <p className="text-stone-600 dark:text-stone-400">Pick a tool to get started.</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {subApps.map((app) => (
          <li key={app.slug}>
            <Link
              href={`/${app.slug}/`}
              className="block h-full rounded-xl border border-stone-200 bg-white p-5 transition hover:border-rose-300 dark:border-stone-800 dark:bg-stone-900 dark:hover:border-rose-400"
            >
              <h2 className="text-lg font-semibold">{app.title}</h2>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{app.description}</p>
              {!app.ready && (
                <span className="mt-3 inline-block rounded-full border border-stone-200 px-2 py-0.5 text-xs text-stone-500 dark:border-stone-700">
                  Coming soon
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
