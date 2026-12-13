# GeoTagged Photos

Upload geotagged photographs, generate descriptions with AI, explore them on a map, and discuss them through comments.

## Setup

Requires [mise](https://mise.jdx.dev/), a Neon project with Auth and a **private** Object Storage bucket, and a Mapbox public token. AI descriptions are optional: set a Cerebras API key with access to `qwen-3.8-27b`, a Google Gemini API key with access to `gemini-3.5-flash-lite`, or both (Cerebras is tried first, then Gemini).

### Run locally

```bash
git clone https://github.com/Ret2Hell/geotagged-photos.git
cd geotagged-photos
mise trust
mise install
mise run install
cp .env.example .env.local
```

Fill in the variables in `.env.local` using `.env.example` (the AI keys are optional):

- Use database, Auth, and storage credentials from the **same Neon branch**. Enable email/password authentication before running migrations.
- Generate `NEON_AUTH_COOKIE_SECRET` with `openssl rand -base64 32`.
- `CRON_SECRET` is optional locally; it protects the daily job that removes abandoned uploads.
- Keep `.env.local` private; only `NEXT_PUBLIC_MAPBOX_TOKEN` is exposed to the browser.

```bash
mise run db:check
mise run db:migrate
mise run hooks
mise run dev
```

`db:migrate` enables PostGIS and creates the application tables and user references in the configured database. Open [localhost:3000](http://localhost:3000), create an account, and sign in. Upload a GPS-tagged JPEG up to 50 MB to try the map, descriptions, and comments.

### Checks and deployment

Run `pn run lint`, `pn run typecheck`, `pn run format:check`, and `scripts/go-check.sh` (Go vet and tests), or `hk check --all` for all of them plus gofmt. Use `mise run build` for a production build, or `mise run start` to build and serve it locally.

For Vercel, import the repository and configure the variables from `.env.example` in the deployment environment. Apply migrations to that environment's Neon database before using the app. Add the exact deployment origin (for example, `https://your-app.vercel.app`) to Neon Auth's trusted origins and the Mapbox token's allowed URLs. Redeploy after changing environment variables. Set `CRON_SECRET` there too: `vercel.json` schedules a daily Vercel Cron job (`/api/cron/cleanup-uploads`) that removes abandoned uploads, because Neon Object Storage doesn't enforce lifecycle rules.

## Stack

- **Application:** Next.js, React, TypeScript, Tailwind CSS, shadcn/ui.
- **Backend:** Go route handlers and proxy through Next.js `experimental.goRoutes`; TypeScript Route Handlers and Server Actions for authentication and upload completion; Zod validation in TypeScript.
- **Data:** Neon PostgreSQL (pgx in Go, Drizzle for the schema, migrations and TypeScript), managed Neon Auth, private Neon Object Storage.
- **Map and images:** Mapbox GL JS, react-map-gl, exifr for GPS.
- **AI:** Cerebras (`qwen-3.8-27b`) through its OpenAI-compatible API, with Gemini as the fallback through the Google Gen AI Go SDK.
- **Deployment:** Vercel + Neon.

## Why Next.js and Neon?

I chose Next.js and Neon to keep development and deployment simple within the four-hour time limit. Next.js combines the frontend and backend in one deployable application, avoiding the setup and deployment overhead of a separate FastAPI, Express, or NestJS service. Neon provides managed PostgreSQL and built-in authentication powered by Better Auth, so I don't need to host a database or manage an authentication service myself. Together, they let me focus on the application's features rather than infrastructure.

## Architecture

One Next.js application, without a separate backend service. Authentication is required to view the map and photos, upload images, and add comments.

Most of the backend is Go: Next.js compiles each `route.go` and the root `proxy.go` into the same deployment, with shared code in `internal/`. Two parts stay in TypeScript.

| Part                                       | Language   | Why                                                                               |
| ------------------------------------------ | ---------- | --------------------------------------------------------------------------------- |
| Proxy (session check and sign-in redirect) | Go         | Runs before every page; Go API routes check the session themselves.               |
| Map tiles, photo details, comments         | Go         | The hot paths; tiles are cached in memory by version.                             |
| Upload start, cancel, and daily clean-up   | Go         | Database and storage calls only.                                                  |
| AI descriptions                            | Go         | Cerebras over HTTPS, Gemini through the Google Gen AI Go SDK.                     |
| Upload completion                          | TypeScript | sharp (libvips) makes display copies faster and smaller than the pure-Go options. |
| Authentication (`/api/auth`, sign-in)      | TypeScript | Neon Auth's SDK handles accounts and sessions.                                    |

```mermaid
flowchart TB
    UI["Web interface — user's browser"]
    subgraph Vercel["Vercel"]
        Server["Next.js backend"]
    end
    subgraph Neon["Neon"]
        Auth["Authentication"]
        DB["PostgreSQL"]
        Storage["Object Storage"]
    end
    UI --> Server
    UI -->|Presigned upload| Storage
    UI --> Mapbox["Mapbox map services"]
    Server --> Auth
    Server --> DB
    Server --> Storage
    Server -->|HTTPS| Cerebras["Cerebras API"]
    Server -.->|Fallback| Gemini["Gemini API"]
```

| Component                   | Responsibility                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web interface               | Lets users sign in, upload photographs, select photos on the map, and read or write comments. Reads GPS, then uploads the original JPEG straight to storage with progress and cancel. |
| Next.js backend             | Verifies sessions, issues presigned upload URLs, turns uploads into rotated, metadata-free display copies, saves records, generates signed image URLs, and requests AI descriptions.  |
| Neon Auth                   | Manages user accounts and sessions through managed Better Auth.                                                                                                                       |
| Neon PostgreSQL             | Stores photo coordinates, captions, object keys, AI descriptions, and comments. PostGIS indexes photo locations and builds the map's clustered vector tiles.                          |
| Neon Object Storage         | Stores the image files in a private bucket; accepts uploads and serves selected images through short-lived presigned URLs.                                                            |
| Mapbox                      | Supplies map styles and base tiles; Mapbox GL JS renders the interactive map and loads photo tiles from the backend for the visible area.                                             |
| Cerebras and Gemini from Go | Generates image descriptions for the backend to store; Gemini answers when Cerebras fails or times out.                                                                               |

## Data model

Authentication tables remain managed by Neon Auth; the user fields below are a simplified view, not a separate application table. Store image object keys in PostgreSQL, not image binaries or expiring URLs. An upload row exists only until its photo is processed; abandoned ones are removed after a day.

```mermaid
erDiagram
    USER ||--o{ PHOTO : uploads
    USER ||--o{ UPLOAD : starts
    USER ||--o{ COMMENT : writes
    PHOTO ||--o{ COMMENT : receives
    USER {
        uuid id PK
        string name
        string email
        boolean email_verified
    }
    PHOTO {
        uuid id PK
        uuid owner_id FK
        string object_key
        float latitude
        float longitude
        string caption
        string ai_description "nullable if generation fails"
    }
    UPLOAD {
        uuid id PK "becomes the photo's id"
        uuid owner_id FK
        string object_key "original, deleted after processing"
        float latitude
        float longitude
        int byte_size
        timestamp created_at
    }
    COMMENT {
        uuid id PK
        uuid photo_id FK
        uuid author_id FK
        string body
        timestamp created_at
    }
```

## Upload-to-map workflow

```mermaid
sequenceDiagram
    actor User
    participant Browser
    participant App as Next.js
    participant Auth as Neon Auth
    participant Storage as Private storage
    participant DB as PostgreSQL
    participant AI as Cerebras / Gemini
    User->>Browser: Sign in and select photograph
    Browser->>Browser: Check JPEG type and size, extract GPS
    Browser->>App: Start upload (size and coordinates)
    App->>Auth: Verify session
    Auth-->>App: Authenticated user
    App->>DB: Save pending upload
    App-->>Browser: Presigned URL locked to size and type
    Browser->>Storage: Upload original JPEG (with progress)
    Browser->>App: Complete upload
    App->>Storage: Read original
    App->>App: Validate JPEG, auto-rotate, strip metadata, resize to 2048 px
    App->>Storage: Save display copy, delete original
    App->>DB: Save photo, remove pending upload
    App-->>Browser: Upload successful
    Browser->>App: Refresh photo count, bounds, and tile version
    Browser->>App: Reload photo tiles for the visible area
    Browser->>App: Request description for uploaded photo
    App->>App: Verify session and photo ownership
    App->>AI: Describe stored image from Go (Cerebras, then Gemini on failure)
    AI-->>App: Description or error
    App->>DB: Save description if generated
    App-->>Browser: Description or unavailable
    User->>Browser: Click photo marker
    Browser->>App: Fetch photo details and comments
    App-->>Browser: Details and short-lived signed image URL
    Browser->>Storage: Load selected image
    User->>Browser: Add comment
    Browser->>App: Submit comment
    App->>Auth: Verify session
    App->>DB: Save validated comment with authenticated author
    App-->>Browser: Refresh discussion
```

## Performance

- **50,000 locations:** the map loads photos as vector tiles from `/api/tiles/{z}/{x}/{y}`, built by PostGIS (`ST_AsMVT`) using a GiST index on a generated Web Mercator column. Below zoom 15, photos are grouped on a grid of about 50 px per tile; from zoom 15 they're sent one by one. Mapbox fetches only visible tiles and caches them; the tile URL carries a version that changes when photos are added. Images and comments are fetched only on selection.
- **Benchmarks:** with 50,000 seeded photos, tiles return in 50–95 ms from a developer machine (1–4 ms in the database for most tiles) and the map holds 120 frames per second while flying, panning and zooming. After the move to Go, photo details serve 2.3× the requests at a p99 of 53 ms instead of 143 ms, and map tiles come from memory in about 1 ms; see [docs/benchmarks/api-go-migration.md](docs/benchmarks/api-go-migration.md). See [docs/benchmarks/map-performance.md](docs/benchmarks/map-performance.md) for the map results and how to reproduce them with `pn db:seed`, `pn bench:tiles` and `pn bench:map`.

## Known limitations

- **Uploads:** GPS-tagged JPEGs only, up to 50 MB. The server keeps a display copy of at most 2048 pixels per side with all metadata removed; full-resolution originals are not retained. A failed upload restarts from the beginning.
- **Visibility:** All authenticated users can view shared photos and comments; there are no per-photo privacy controls.
- **AI descriptions:** May be inaccurate or unavailable due to API errors, quotas, or timeouts. Generation is best-effort, without durable background jobs or automatic retries.
- **Scale:** Designed for and benchmarked at 50,000 photos, from a single developer machine; production latency and many concurrent users are not measured. Clusters start from a grid, and neighbouring cells are merged so badges don't overlap, across tile edges too. Each tile only looks one cell beyond its edge, so a long chain of nearby clusters can occasionally be grouped differently by two neighbouring tiles. Clicking a cluster zooms in rather than listing its photos.
- **Quality assurance:** No automated test suite or CI pipeline is configured; verification currently relies on manual checks and local lint, typecheck, and build commands.

## Time estimate

Original estimated budget; the implementation column summarizes completed work, not measured time per task.

| Step                                     |           Minutes | Implementation                                                                                                                                                                                          |
| ---------------------------------------- | ----------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Planning and architecture                |                50 | Defined the MVP scope, selected the stack, and described the architecture, data model, and workflow with Mermaid diagrams.                                                                              |
| Project foundation and integrations      |                30 | Upgraded to TypeScript 7; configured Oxlint/Oxfmt, mise tools/tasks, and hk Git hooks with secret scanning. Added shadcn UI, Zod/T3 Env, the Neon/Drizzle client and migrations, and the S3 client.     |
| Authentication                           |                25 | Integrated managed Neon Auth, email/password forms, sign-out, server-side session checks, user foreign keys, and a live password checklist.                                                             |
| Upload and GPS extraction                |                30 | Extracted GPS with exifr, resized JPEGs in the browser, added previews and validation, and saved images privately in S3 with metadata in PostgreSQL.                                                    |
| Map and clustering                       |                30 | Built a full-screen Mapbox Streets map with GeoJSON/WebGL clustering, automatic framing, and a floating shadcn upload Dialog that refreshes map locations.                                              |
| Photo details and comments               |                25 | Added one-click marker/cluster browsing with Previous/Next controls, signed image URLs, a two-column details Dialog, and persistent comments with author names and timestamps.                          |
| Gemini image descriptions                |                20 | Integrated Gemini through the Vercel AI SDK with Zod-validated structured output, ownership checks, bounded generation time, database persistence, and nonblocking progress/error feedback.             |
| Verification and deployment fixes        |                20 | Ran lint, typecheck, formatting, and production builds; manually verified authentication, uploads, photo viewing, and comments. Fixed session prerendering and production trusted-origin configuration. |
| Setup instructions and known limitations |                10 | Documented local setup, environment variables, migrations, Vercel deployment, and limitations, including the lack of automated tests and CI.                                                            |
| **Total**                                | **240 (4 hours)** |                                                                                                                                                                                                         |
