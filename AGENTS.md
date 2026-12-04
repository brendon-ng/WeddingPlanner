<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Wedding Planner

One app for now: **The Cutoff**, a guest list ranker. Couples add *parties*
(named guests and plus-ones, with age classes), place each one by answering
"if only one could come, who?" (binary insertion into one continuous list), and
see where the line falls for any venue size. It lives at `/` (`app/page.tsx`).

- `lib/guest-list/` is pure logic: `model.ts` (types, presets), `actions.ts`
  (plan updates), `placement.ts` (pairwise binary insertion), `counting.ts`
  (seat counts, merged order across lists by share, venue cutoffs).
- `components/guest-list/` is the UI. `plan-store.tsx` is the only place that
  knows where data lives (browser localStorage today; a synced backend such as
  Firebase slots in there later).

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
