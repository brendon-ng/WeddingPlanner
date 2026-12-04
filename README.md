# WeddingPlanner

A [Next.js](https://nextjs.org) site statically exported to GitHub Pages at
**https://brendon-ng.github.io/WeddingPlanner/**, holding a set of small
wedding-planning tools.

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

## Adding a tool

Add an entry to `lib/sub-apps.ts` and create `app/<slug>/page.tsx`.
