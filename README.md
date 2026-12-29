<div align="center">

# KinWeave

**Build one shared family tree — together on WhatsApp.**

<sub>Collaborative, mobile-first family tree builder powered by a bipartite Union-DAG engine, automatic branch stitching, and bilateral lineage layout.</sub>

<br/>

![Next.js](https://img.shields.io/badge/Next.js-16-0F172A?style=for-the-badge&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-0F172A?style=for-the-badge&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Storage-0F172A?style=for-the-badge&logo=supabase&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-0F172A?style=for-the-badge&logo=tailwindcss&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F766E?style=for-the-badge)](LICENSE)

<br/>

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-0F766E?style=for-the-badge&logo=vercel&logoColor=white)](https://family-tree-creator-five.vercel.app/)
[![GitHub Repo](https://img.shields.io/badge/Source%20Code-GitHub-0F172A?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Maya-69/Family-Tree-Creator)

</div>

---

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/01-home-desktop.png" width="420" alt="KinWeave home page and instant tree creation form" /><br/>
      <sub><b>Landing Page &amp; Instant Tree Setup</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/02-bilateral-tile-view.png" width="420" alt="Bilateral tile layout separating paternal and maternal families" /><br/>
      <sub><b>Bilateral Tile Layout (Dad's Left · Mom's Right)</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/screenshots/03-organic-parchment-theme.png" width="600" alt="Organic parchment theme with curved botanical branch lines" /><br/>
      <sub><b>Organic Parchment Theme (Toggleable)</b> — curved botanical edges &amp; instant blank relative cards</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/05-home-mobile.png" width="220" alt="KinWeave responsive mobile home view" /><br/>
      <sub><b>Mobile Home</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/04-mobile-tree-view.png" width="220" alt="KinWeave responsive mobile tree canvas view" /><br/>
      <sub><b>Mobile Tree Canvas</b></sub>
    </td>
  </tr>
</table>

---

## How It Works

1. **Create a tree in 15 seconds** — no account required. KinWeave generates three separate capability links: **WhatsApp Family (Contributor)**, **Read-Only Viewer**, and a **Secret Admin** link.
2. **Share one link in your family WhatsApp group** — relatives open it on phone or desktop with zero login, add themselves and their immediate household, and name one common anchor relative (e.g., a grandparent or uncle).
3. **Auto-stitch or park safely** — exact and confident matches merge into the main tree automatically; ambiguous matches enter the creator's Review Queue, and branches missing an in-between relative wait cleanly in the **Waiting to Connect** tray.
4. **Explore, edit, and export** — zoom/pan across generation levels, switch between **Tile** and **Organic Parchment** themes, tap **Set as Me** to compute relationships in English, Hindi, or Marathi, and export to SVG, PNG, PDF, or GEDCOM.

```mermaid
flowchart LR
    A["Creator Starts Tree"] --> B["Share WhatsApp Link"]
    B --> C["Relative Adds Self + Family + Anchor"]
    C --> D{"Anchor Match Score"}
    D -- "Confident match" --> E["Auto-Stitch Into Main Tree"]
    D -- "Ambiguous match" --> F["Admin Review Queue"]
    D -- "No anchor yet" --> G["Waiting to Connect Tray"]
    F --> E
    G -- "Bridge added later" --> E
```

---

## Features

- **Zero-friction family contributions:** Relatives contribute via a single mobile-friendly link with optional photos and zero signup; only creators optionally create an account to back up and manage their links.
- **Instant blank nodes & smart auto-naming:** Add children, spouses, parents, or siblings in one click without popup forms — unnamed nodes dynamically display possessive and multi-hop labels (e.g., *"Rohit & Meena's Child"*, *"Grandpa's Daughter-in-law"*).
- **Bilateral lineage & collision-free tile grid:** Separates **Dad's Side (left, blue)**, **Core (center, teal)**, and **Mom's Side (right, rose)** on a 2D tile grid with obstacle-avoiding orthogonal wires and dynamic lane separation.
- **Multilingual kinship finder:** Tap **Set as Me** on any card to label every relative's exact relationship across **English**, **Hindi**, and **Marathi** (e.g., *Mama*, *Maushi*, *Chacha*).
- **Admin layout & relationship controls:** Drag cards and wire waypoints, lock/unlock nodes against contributor edits, unlink single edges, reassign children across unions/half-siblings, edit union metadata (married/divorced/separated + years), and rotate or revoke invite links.
- **Safety net & live sync:** Snapshot-backed activity history with one-click restore, `Ctrl/Cmd+Z` layout undo/redo, and lightweight ETag (`304`) live polling every 15 seconds.
- **Exports & print view:** Download crisp **SVG**, **2× PNG**, **landscape Print/PDF**, or standard **GEDCOM 5.5.1 (`.ged`)** files respecting the active language and theme.

---

## Limits (and Why)

| Constraint | Current Behavior | Why |
| :--- | :--- | :--- |
| **Photo uploads** | Max `4 MB` per photo; JPEG, PNG, and WebP only | Server validates magic bytes, strips all EXIF/GPS metadata, and re-encodes to `512×512` WebP for privacy and fast mobile loads. |
| **Live multi-user sync** | 15-second ETag polling while the tab is visible | Keeps serverless bandwidth low on Vercel while automatically returning `304 Not Modified` when unchanged. |
| **Distributed rate limiting** | In-memory sliding window unless Upstash Redis is set | Works out of the box without extra infrastructure; configure `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` for cross-instance limits. |
| **Email recovery** | Disabled unless Resend credentials are configured | Prevents fake success or token leaks in production; configure `RESEND_API_KEY` + `EMAIL_FROM` to enable password reset and email verification emails. |
| **Legacy vault links** | Trees created before encrypted vault storage keep existing links active without showing them in the modal | Avoids silently breaking already-shared WhatsApp links; owners can explicitly rotate links from `/dashboard`. |

---

## Quick Start

### Local Demo Mode (No Database Required)

**Requirements:** Node.js 20+ and npm.

```bash
git clone https://github.com/Maya-69/Family-Tree-Creator.git
cd Family-Tree-Creator
npm install
npm run dev
```

Open `http://localhost:3000`. Without `.env.local`, KinWeave runs in **Local Preview Mode** backed by `data/local-dev-store.json` with a pre-seeded 3-generation demo family tree.

### Connect Supabase & Deploy to Vercel

1. Copy `.env.example` to `.env.local` and configure:
   - `DATABASE_URL` — Supabase Postgres Transaction Pooler URI (`port 6543`)
   - `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL
   - `SUPABASE_SERVICE_ROLE_KEY` — server-only service role key
   - `SUPABASE_STORAGE_BUCKET` — private bucket name (default: `tree-photos`)
2. Create a **private** Storage bucket named `tree-photos` in Supabase.
3. Push the Drizzle schema:
   ```bash
   npm run db:push
   ```
4. Add the same environment variables in Vercel Project Settings and deploy `main`.

#### Optional Environment Variables

- `SESSION_SECRET` — dedicated random signing secret for sessions, token vault, and media cookies (falls back to `SUPABASE_SERVICE_ROLE_KEY` in production if unset).
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` — enables distributed rate limiting across serverless instances.
- `RESEND_API_KEY` / `EMAIL_FROM` — enables transactional emails for password reset and email verification.
- `NEXT_PUBLIC_APP_URL` — explicit base URL for generated invite and email links.

---

## Usage & Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start local development server (`http://localhost:3000`) |
| `npm run typecheck` | Run TypeScript strict check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint across the repository |
| `npm test` | Run Vitest unit & security test suite (14 files, 48 tests) |
| `npm run build` | Build production Next.js bundle |
| `npm run db:push` | Push Drizzle schema changes to Postgres |

---

## Under the Hood

- **Bipartite Union-DAG (`src/lib/graph/`):** Separates `PersonNode` and `UnionNode` records so remarriages, half-siblings, solo parents, and disconnected clusters stay structurally clean and acyclic (`cycle.ts`).
- **Disjoint Set Stitching (`components.ts`):** Uses Union-Find to compute connected components and snap waiting clusters into the main chart when a bridge link is added or approved.
- **Weighted Entity Resolution (`matcher.ts`):** Scores candidate matches with Jaro-Winkler similarity, phonetic skeletons, birth-year proximity, and neighbor Jaccard overlap.
- **2D Tile Grid & Obstacle Router (`tile-grid.ts`, `tile-router.ts`, `layout.ts`):** Assigns exclusive integer `(col, row)` tiles per person, aligns generations top-to-bottom, and routes orthogonal wires cleanly around occupied cards with dynamic non-wrapping lane tracks.
- **Kinship & i18n Engine (`kinship.ts`, `kinship-i18n.ts`, `labels.ts`):** Computes bidirectional BFS / LCA relationships translated from canonical English keys into Hindi and Marathi (see [`docs/kinship-reference.md`](docs/kinship-reference.md)).
- **Security & Privacy Model (`src/lib/security/`):**
  - 256-bit capability tokens (`admin` / `contributor` / `viewer`) stored as SHA-256 hashes in Postgres with instant cache eviction on rotation/revocation.
  - Encrypted link vault (AES-256-GCM) for optional creator accounts, HTTP-only signed session cookies, and `noindex` metadata on tree pages.
  - Short-lived HMAC upload tickets, strict `photoUrl` path validation, and tree-scoped media access cookies/tokens (raw photo URLs return `403` without access).
  - Magic-byte verification + `sharp` WebP re-encoding strips all EXIF/GPS/XMP tags before storage.

---

## Author

<p align="center">
  <b>KinWeave</b><br/>
  <sub>Built by</sub><br/>
  <b><a href="https://github.com/Maya-69">Mayuresh Sawant</a></b> · <a href="mailto:sawantmayuresh2006@gmail.com">sawantmayuresh2006@gmail.com</a>
</p>

## License

Open source under the [MIT License](LICENSE).
