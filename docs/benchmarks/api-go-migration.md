# API before and after the Go migration

Load test of the API's read hot paths, comparing the TypeScript route handlers
(commit `22558a3`, before the migration) with the Go route handlers and Go proxy
on Next.js 16.5.1 with `experimental.goRoutes`.

## Results

Requests per second are the mean of two rounds; p99 shows the range across the
two rounds. Every request in every run returned 200.

| Case              | Concurrency | TS req/s | Go req/s | Change |   TS p99 ms |   Go p99 ms |
| ----------------- | ----------: | -------: | -------: | -----: | ----------: | ----------: |
| tile z2 (widest)  |          10 |     67.0 |   15,679 |   234× |     222–306 |     1.1–1.2 |
| tile z2 (widest)  |          50 |     70.4 |   16,419 |   233× | 1,311–1,393 |     4.7–4.9 |
| tile z8 (busiest) |          10 |      167 |   15,937 |    95× |   76.2–81.5 |     1.1–1.2 |
| tile z8 (busiest) |          50 |      430 |   16,676 |    39× |     198–199 |     4.6–5.0 |
| tile z15 (points) |          10 |      182 |   14,588 |    80× |   67.0–97.8 |         1.2 |
| tile z15 (points) |          50 |      177 |   14,809 |    84× |   351–2,519 |     5.1–6.3 |
| tile z2 uncached  |          10 |     66.8 |     52.0 |  0.78× |     199–412 |         336 |
| tile z2 uncached  |          50 |     70.5 |     67.5 |  0.96× | 1,423–1,444 | 1,055–1,088 |
| tile z8 uncached  |          10 |      168 |      180 |  1.07× |   78.3–82.9 |   66.7–72.6 |
| tile z8 uncached  |          50 |      427 |      391 |  0.92× |     198–261 |     192–195 |
| tile z15 uncached |          10 |      172 |      206 |  1.20× |    69.2–145 |   53.2–53.8 |
| tile z15 uncached |          50 |      211 |      469 |  2.22× |   355–1,310 |     409–455 |
| photo details     |          10 |      152 |      209 |  1.38× |    74.7–107 |   54.0–55.9 |
| photo details     |          50 |      456 |    1,030 |  2.26× |     142–143 |   52.7–53.1 |
| comments page     |          10 |      182 |      204 |  1.12× |   66.5–73.3 |   52.2–52.7 |
| comments page     |          50 |      662 |    1,023 |  1.54× |     106–131 |   53.8–54.4 |

## What changed and why it shows

- **Tiles the map requests** (`?v=<photo count and latest upload>`): the Go
  route keeps built tiles in a 64 MiB in-memory cache keyed by that version,
  which changes whenever a photo is added, and builds each missing tile once
  however many requests arrive together. A repeated tile is served from memory
  in about 1 ms instead of a 50–300 ms database query. The TypeScript route had
  no cache, so these rows compare a cache with the database query.
- **Session checks** run in Go on every request: the signed session cookie is
  verified locally, and when it has expired, one upstream refresh is shared by
  all concurrent requests with that session. The TypeScript proxy ran before
  every API request and the route then checked the session again; the Go proxy
  skips the Go API routes, which check the session themselves.
- **Photo details and comments** are one query each over pooled connections.
  At about 48 ms, Go's median is close to the round trip to the Neon database
  from this machine (about 41 ms), so the remaining time is mostly network.
- **Uncached tiles** (a random version per request, so nothing is served from
  the cache) measure the database query itself. Point tiles (z15) gain the
  most. World-view (z2) and z8 tiles are bound by the database's CPU: one z2
  query takes about 30 ms of database time, and 10 at once saturate it.

## Open finding

Uncached z2 tiles are slower in Go at concurrency 10 (52 against 67 requests
per second), and uncached z8 tiles at concurrency 50 (391 against 427). Run one
at a time, the z2 query takes the same time from Go whether or not its prepared
statement is reused (about 75 ms), and the database executes it equally fast
with a custom or a generic plan (about 30 ms), so the query plan is not the
cause. The likely difference is the connection path: TypeScript sent each query
as an HTTPS request to Neon's serverless driver endpoint, Go keeps TCP
connections through Neon's connection pooler. In real use the map requests these
tiles with a version, so they come from the cache after the first request.

## Not measured

- **Uploads and AI descriptions**: every request writes rows and files or calls
  the AI provider, so they are not load-tested. Upload completion is still
  TypeScript with sharp. One description takes about 3.5 s, almost all of it the
  model.
- **Authentication** stays TypeScript and is not part of this test.
- The tiles' p99 at concurrency 50 varies a lot between TypeScript rounds
  (z15: 351 ms and 2,519 ms), so treat single p99 values above a second as
  noisy.

## Method

- **Machine**: AMD Ryzen AI 9 365 (20 threads), 30 GB, Linux. The app runs
  locally with `pn build && pn start`; the database is a remote Neon project
  with 50,000 seeded photos (`pn db:seed`), about 41 ms away.
- **Load**: `pn bench:api` ([`scripts/bench-api.mts`](../../scripts/bench-api.mts))
  signs in as `BENCH_EMAIL`, refreshes the session before each run, then runs
  [oha](https://github.com/hatoo/oha) for a 3 s warm-up and 20 s of measurement
  per case at concurrency 10 and 50.
- **Order**: TypeScript ran on port 3001 from a worktree of `22558a3`, Go on
  port 3000, one at a time: TypeScript then Go, then Go then TypeScript.
- **Raw results**: [`api/final-typescript-1.json`](api/final-typescript-1.json),
  [`api/final-go-1.json`](api/final-go-1.json),
  [`api/final-go-2.json`](api/final-go-2.json),
  [`api/final-typescript-2.json`](api/final-typescript-2.json). The other files in
  `api/` are earlier runs taken during the migration.
