/**
 * The sub apps the home page links to. To add one: add an entry here and create
 * `app/<slug>/page.tsx`. Set `ready: true` once it does something.
 */
export type SubApp = {
  slug: string;
  title: string;
  description: string;
  ready: boolean;
};

export const subApps: SubApp[] = [
  { slug: "checklist", title: "Planning checklist", description: "Month-by-month tasks from engagement to the big day.", ready: false },
  { slug: "guests", title: "Guest list", description: "Invites, RSVPs, meal choices and plus-ones.", ready: false },
  { slug: "budget", title: "Budget", description: "Estimates, deposits and what is still owed.", ready: false },
  { slug: "vendors", title: "Vendors", description: "Contacts, contracts and payment dates in one place.", ready: false },
];

export function getSubApp(slug: string): SubApp {
  const app = subApps.find((a) => a.slug === slug);
  if (!app) throw new Error(`Unknown sub app: ${slug}`);
  return app;
}
