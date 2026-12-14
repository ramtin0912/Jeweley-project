# EvTag — Persian Handmade Jewelry Store

![Nuxt](https://img.shields.io/badge/Nuxt%204-00DC82?logo=nuxt&logoColor=white)
![Vue](https://img.shields.io/badge/Vue%203-4FC08D?logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue.svg)

A full-stack storefront for a Persian handmade jewelry brand (اوتاگ). Built with Nuxt 4, PostgreSQL, and Tailwind — RTL-first, SEO-ready, with a complete admin panel for catalog, orders, and finances.

**[Live Demo](https://example.com)** · [Features](#features) · [Getting Started](#getting-started) · [Deployment](#deployment)

> **Demo mode.** The public demo runs with `DEMO_MODE=true`, which makes the admin panel **read-only** — every `POST`/`PATCH`/`DELETE` to `/api/admin/**` is rejected server-side with `403`. Visitors can explore the dashboard, orders, and catalog without changing anything.

---

## Features

- **Storefront** — catalog grid with category filters, search, stock filter, quick-buy
- **Products** — size / chain-length variants, stock tracking, "one-of-a-kind" badge
- **Packages** — bundled multi-product sets
- **Portfolio** — gallery of past works with featured items
- **Blog** — Markdown posts with per-page SEO and JSON-LD
- **Cart** — guest cart persisted in `localStorage`
- **Checkout** — Instagram DM handoff by default; optional SMS OTP (Kavenegar) + Zarinpal payment
- **Admin** — dashboard, finance, orders, and full CRUD for products, packages, portfolio, and posts
- **Image uploads** — client-side WebP compression, pluggable `UPLOAD_DIR` for persistent storage
- **SEO** — per-page meta, Product JSON-LD, `sitemap.xml`, `robots.txt`

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | Nuxt 4 (Vue 3 + TypeScript, SSR) |
| Styling | Tailwind CSS, RTL layout, Vazirmatn + Cinzel + Markazi Text |
| State | Pinia |
| Database | PostgreSQL via Prisma ORM |
| Integrations | Zarinpal (payments), Kavenegar (SMS OTP) |
| Testing | Vitest |

---

## Getting Started

### Prerequisites

- Node.js 22+
- PostgreSQL 15+ (or use `npx prisma dev` for a local instance)

### Installation

```bash
# 1. Clone
git clone https://github.com/ramtin0912/Jeweley-project.git
cd Jeweley-project

# 2. Install dependencies (also generates the Prisma client)
npm install

# 3. Configure environment
cp .env.example .env
```

### Environment Variables

The essential ones for local development:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (**required**) |
| `ADMIN_PASSWORD` | Admin password used at seed time (default `admin1234`) |
| `UPLOAD_DIR` | Where uploaded images are stored (default `.data/images`) |
| `DEMO_MODE` | `true` = read-only admin + demo banner |
| `DEMO_PAYMENT` | `true` = checkout completes instantly, no real charge |
| `INSTAGRAM_ORDER` | `true` (default) = checkout hands off to Instagram DMs |

See [`.env.example`](.env.example) for the complete list with comments.

### Database Setup

```bash
# Start a local Postgres (skip if you already have one)
npx prisma dev
# Copy the printed URL into DATABASE_URL, e.g.:
# postgres://postgres:postgres@localhost:5432/jewelry_store

# Create the schema and load demo data
npx prisma migrate dev
npx prisma db seed
```

### Run

```bash
npm run dev
```

Open **http://localhost:3000** — storefront.  
Admin: **http://localhost:3000/admin** — log in with `admin` / `admin1234`.

> In development the login page shows a one-click "ورود با کاربر پیش‌فرض" button backed by a dev-only endpoint, disabled outside development.

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production SSR build → `.output/` |
| `npm run build:static` | Static build → `.output/public` (GitHub Pages) |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | Type-check with `nuxt typecheck` |
| `npm test` | Run unit tests (Vitest) |
| `npm run seed` | Re-seed the demo catalog |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:setup` | Migrate + seed (one-time cloud setup) |
| `npm run admin:password` | Set the admin password |

---

## Project Structure

```
├── app/                  # Frontend — pages, components, layouts, composables, stores
│   ├── pages/            # Routes (storefront + /admin)
│   ├── components/       # Reusable Vue components
│   ├── composables/      # Shared reactive logic
│   ├── stores/           # Pinia stores
│   └── utils/            # Formatting, brand constants
├── server/               # Nitro backend
│   ├── api/              # REST endpoints
│   ├── middleware/       # Demo-mode guard, auth
│   ├── routes/           # Static file serving (/uploads)
│   └── utils/            # DB client, upload helpers
├── prisma/               # Schema, migrations, seed script
├── public/               # Static assets and bundled product photos
├── tests/                # Vitest unit tests
├── deploy/               # Self-hosted (cPanel/VPS) deployment kit
└── .github/workflows/    # GitHub Pages static deploy
```

---

## Deployment

### Vercel + Neon (recommended)

1. Create a free [Neon](https://neon.tech) Postgres database and copy the connection string.
2. Import the repo in [Vercel](https://vercel.com) — Nuxt 4 is auto-detected.
3. Add environment variables: `DATABASE_URL`, `DEMO_MODE=true`, `DEMO_PAYMENT=true`, `ADMIN_SESSION_SECRET` (generate with `openssl rand -hex 32`), `ADMIN_PASSWORD`.
4. Deploy, then run the one-time setup:

```bash
DATABASE_URL="<neon-url>" npm run db:setup
```

### Render

[`render.yaml`](render.yaml) is included. Use **New → Blueprint** in [Render](https://render.com) to provision the web service and Postgres together, then run `npm run db:setup` against the provisioned database.

### GitHub Pages (static, no database)

Serves a fully static version with the catalog baked in — no server or Postgres required. Cart, search, filters, and a simulated checkout all work, and the admin panel becomes a per-browser `localStorage` sandbox.

1. Settings → Pages → Source → **GitHub Actions**
2. The [`deploy-pages.yml`](.github/workflows/deploy-pages.yml) workflow builds and publishes on every push to `main`
3. The base path is derived automatically from the repo name — no config needed if you rename it

### Self-hosted (cPanel / VPS)

See [`deploy/START-HERE.md`](deploy/START-HERE.md) for the step-by-step guide, or [`deploy/SECURE-ADMIN.md`](deploy/SECURE-ADMIN.md) for hardening the admin panel in production.

---

## Image Uploads

Uploaded images are written to `UPLOAD_DIR` and served from `/uploads/<folder>/<file>`.

- Files are validated (JPEG/PNG/WebP/GIF/AVIF, ≤ 6 MB) and downscaled to WebP in the browser before upload
- `UPLOAD_MAX_TOTAL_MB` (default `500`) caps total storage — roughly 1,500–3,000 compressed photos
- In production, point `UPLOAD_DIR` at a mounted persistent volume so uploads survive redeploys
- Bundled seed photos live in `public/images/` and are baked into the build

---

## Testing

```bash
npm test          # unit tests
npm run typecheck # type safety
```

---

## License

MIT
