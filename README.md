# KinWeave — Collaborative Family Tree Creator

A responsive Next.js + TypeScript + Supabase + Vercel application built for large, multi-branch families. Create a tree, share one invite link in a family WhatsApp group, and let relatives add themselves, their immediate household, and one common anchor relative — while the graph engine stitches branches automatically and parks unbridged clusters in a **Waiting to Connect** tray.

## Core Architecture

- **Bipartite Union-DAG (`src/lib/graph/`)**: Models `PersonNode` + `UnionNode` (marriage/partnership) junctions so remarriages, half-siblings, multi-branch marriages, and disconnected clusters work cleanly.
- **Disjoint Set Stitching (`components.ts`)**: Computes connected components via Union-Find and automatically snaps waiting clusters into the main tree when a bridge is added or approved.
- **Entity Resolution (`matcher.ts`)**: Weighted multi-signal scoring (Jaro-Winkler + phonetic skeleton + birth-year proximity + neighbor Jaccard overlap) with a creator approval queue for ambiguous matches.
- **Generational Layered Layout (`layout.ts`)**: Topological generation assignment + `elkjs` orthogonal layout rendered in `@xyflow/react` with branch color-coding.
- **Kinship Finder (`kinship.ts`)**: Bidirectional BFS + LCA relation calculator (*"Set as Me → Show Relation"*).
- **Security (`src/lib/security/`)**:
  - 256-bit capability tokens (`admin` / `contributor` / `viewer`) hashed with SHA-256 in Postgres.
  - Magic-byte verified image uploads processed via `sharp` to strip all EXIF/GPS metadata and re-encode to WebP.
  - Sliding-window rate limiting, Zod validation, and `noindex` metadata on all tree routes.

## Quick Start (Local Demo Mode)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Without `.env.local`, the app runs in **Local Preview Mode** backed by `data/local-dev-store.json` with a pre-seeded 3-generation demo family tree.

## Connect Supabase & Deploy to Vercel

1. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`.
2. Create a private Storage bucket named `tree-photos` in Supabase.
3. Push the Drizzle Postgres schema:
   ```bash
   npm run db:push
   ```
4. Add the same environment variables in Vercel Project Settings and deploy `main`.

## Scripts

- `npm run typecheck` — TypeScript check
- `npm run lint` — ESLint check
- `npm test` — Vitest unit & security suite
- `npm run build` — Production Next.js build
