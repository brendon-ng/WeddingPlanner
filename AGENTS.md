<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Wedding Planner

One app for now: **The Cutoff**, a guest list ranker. Couples add *parties*
(named guests and plus-ones, with age classes), place each one by answering
"if only one could come, who?" (binary insertion into one continuous list), and
see where the line falls for any venue size. It lives at `/` (`app/page.tsx`).

- Parties carry two optional tags, *whose guest* and *relationship*, with
  editable choices in `settings`. Tags never touch the ranking; they drive the
  breakdowns at any cutoff and, when `settings.splitBy` names a tag, which list
  a party is ranked on (`listIdFor`). `whole-list.tsx` counts everyone, ranked or
  not: people add most parties before ranking, so say which group a number covers. Switching how lists split keeps every
  order already decided (`setLists`, `plan.known`).
- On the List tab the cutoff line sits at a number of seats or at a spot in the
  list (`CutoffLine` in `counting.ts`): typed, dragged, or set from a party's
  sheet. The breakdown under it covers everyone above the line.
- Say the partners' names (`partnerNames`, `optionLabel`), never "Partner 1".
  While a name is missing, `partner-names.tsx` asks for it.
- `lib/guest-list/` is pure logic: `model.ts` (types, presets), `actions.ts`
  (plan updates), `placement.ts` (pairwise binary insertion), `counting.ts`
  (seat counts, merged order across lists by share, venue cutoffs).
- `lib/guest-list/import.ts` reads an existing guest list (CSV, JSON, plain
  lines) into draft parties for the import preview, forgivingly; imported
  parties always arrive unranked. `import-format.ts` is the published format
  and AI prompt, shown at `/import-format` (`app/import-format/`). Change the
  parser, the format and the guide together.
- `lib/guest-list/duplicates.ts` spots parties entered twice (typos, nicknames,
  other sizes) and combines them. It only suggests: the form asks before saving
  a look-alike, `DuplicatesCard` catches ones two partners added separately, and
  pairs kept apart are remembered in `plan.distinct`.
- `lib/guest-list/merge.ts` three-way merges two edited copies of a plan;
  `cloud.ts` is all Firebase calls (lazy-loaded).
- `components/guest-list/` is the UI. `plan-store.tsx` is the only place that
  knows where data lives: localStorage when signed out or with no Firebase
  config, Firestore (with a local cache) when signed in. `account.tsx` is the
  sign-in, invite and sharing UI.

## Firebase

- Free Spark plan only. Never add anything that needs billing (Cloud
  Functions, paid Auth features). Setup steps: `docs/firebase-setup.md`.
- The web config (public by design) is committed in `lib/firebase-config.ts`.
  `NEXT_PUBLIC_FIREBASE_CONFIG` overrides it at build time (emulators, another
  project), and `NEXT_PUBLIC_FIREBASE_CONFIG=off` builds browser-only, which
  must keep working.
- `firestore.rules` is the only access control. Change it with the data shape,
  test it against the emulator (`firebase.json`), and tell the owner to
  re-publish it in the console.

Static Next.js deployed to GitHub Pages. Pushing to `main` runs
`.github/workflows/deploy.yml`, which lints, typechecks, builds, checks asset
URLs and publishes `out/`. Pages **Source** is set to *GitHub Actions* — do not
switch it to a branch deploy, and never commit `out/`. Vercel builds PR
previews only (`vercel.json` disables `main`) and serves at `/`, not the subpath.

Live at `https://brendon-ng.github.io/WeddingPlanner/`.

## Rules

- **Static only.** `output: "export"` means no API routes, no server actions,
  no middleware, no request-time data. Anything dynamic runs in the browser.
- **Subpath.** Production serves under `/WeddingPlanner`; dev serves at `/`.
  `next/link` adds the prefix itself. Raw URLs (`<img src>`, `fetch()`, `<a href>`,
  CSS `url()`) must go through `withBasePath()` from `@/lib/base-path`. CI fails
  the build if a root-relative URL skips the prefix.
- **Adding another app later:** give it its own route under `app/<slug>/`.
  Shared UI goes in `components/`.
- **Styling** is Tailwind v4 (`app/globals.css`), no config file.
- **Desktop and mobile.** Every page must look good and work well on both.
  Build mobile-first and add `sm:`/`md:` breakpoints for wider screens. Tap
  targets are at least 44px, nothing depends on hover alone, and there is no
  horizontal scroll at 375px wide. Check every UI change at a phone width
  (375px) and a desktop width (1280px) before pushing.
- Run `npm run check` (lint + typecheck, the CI gate) before pushing.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
