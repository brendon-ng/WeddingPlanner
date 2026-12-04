# WeddingPlanner

A [Next.js](https://nextjs.org) site statically exported to GitHub Pages at
**https://brendon-ng.github.io/WeddingPlanner/**, home of **The Cutoff**,
a wedding guest list ranker. Rank parties with quick head-to-head questions, then
see how many seats you need for any cutoff and where the cutoff falls for any
venue size. Signed out, data is saved in the browser with JSON export and
import; signed in (Firebase, free plan), the list syncs across devices and
partners share it through an invite link. Setup: [docs/firebase-setup.md](docs/firebase-setup.md).

## Local development

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

> Dev serves at the **root**; production serves under **`/WeddingPlanner`**.
> Use `withBasePath()` from `lib/base-path.ts` for any URL `next/link` doesn't handle.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server at `localhost:3000`, no path prefix |
| `npm run build` | Static export to `out/` |
| `npm run preview` | Builds, then serves at `localhost:3000/WeddingPlanner/` — matches production |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check` | Lint + typecheck, the same gate CI runs |
| `npm run clean` | Removes `.next/`, `out/`, `.preview/` |

## Deploying

Every push to `main` deploys via `.github/workflows/deploy.yml`. In the repo's
**Settings → Pages**, **Source** must be **GitHub Actions**.

## Pull request previews

Vercel (free Hobby plan) builds every branch and comments a preview link on its
pull request. It is previews only: `vercel.json` turns off deploys of `main`,
so production stays on GitHub Pages. On Vercel the site builds at `/` instead
of `/WeddingPlanner` (see `next.config.ts`).

## How the ranker works

- **Parties** are the unit of ranking: everyone invited together, by name, plus
  any plus-ones, each with an age class (adult, teen, child, infant).
- **Placing a party:** answer "if only one could come, who?" against the
  middle of the list, halving the range each time (binary insertion). About
  log₂(n) questions per party. One continuous list, no tiers. An optional
  "roughly where?" pick (top, middle, bottom) only chooses the first
  comparison; it never limits where the party can end up.
- **Lists:** one combined list, or several (each partner, family and friends,
  parents' allotments) with seat shares. The overall order gives each next seat
  to the list furthest below its share.
- **Venue views:** seats needed through any party, and where the line falls for
  each venue size. Kids, infants, plus-ones and expected declines are settings.

Code: `lib/guest-list/` (logic) and `components/guest-list/` (UI).

## Accounts and sync

- Firebase Auth (Google, email + password, email link) and one Firestore
  document per shared list. Security rules: `firestore.rules`.
- The Firebase web config is committed in `lib/firebase-config.ts`.
  `NEXT_PUBLIC_FIREBASE_CONFIG=off` builds a browser-only app that never loads
  the Firebase SDK.
- Saves are debounced and run in a transaction; if a partner saved in between,
  the edits are merged three ways (`lib/guest-list/merge.ts`), so neither
  person's changes are lost.
