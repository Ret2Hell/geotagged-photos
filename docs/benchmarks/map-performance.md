# Map performance with 50,000 photos

Measured on 2026-12-06 against the development database with 50,016 photos (50,000 seeded, 16 real).

## Summary

The PostGIS vector tile pipeline handles 50,000 photos comfortably: a typical tile returns in 50–95 ms from a developer machine, and most of that is the 41 ms network round trip to Neon. The database spends 1–4 ms on most tiles and at most 27 ms on the widest zoomed-out tiles.

In the browser the map stays at the display's full 120 frames per second while flying, panning and zooming across all 50,000 photos, with no long tasks. A cold page load draws the map in about 0.9 s, and a clicked photo shows its image in about 0.5 s.

## Setup

| Item                 | Value                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Photos               | 50,016 (50,000 seeded with `pn db:seed`, 16 real)                                                                                           |
| Seed layout          | 10% in one hotspot of a few km (48.87, 6.77); 5% spread worldwide; 85% around 32 cities; a stack of 4 photos at one spot every 1,000 photos |
| Seed images          | One 4 KB placeholder JPEG per photo (640×480 or 480×640)                                                                                    |
| Database             | Neon PostgreSQL 18.7 (aarch64), PostGIS 3.6.4                                                                                               |
| Table and index size | `photos` 11 MB; GiST index on `location` 2.5 MB                                                                                             |
| Clustering           | 10 × 10 grid per tile (about 50 px cells) below zoom 15; individual photos at zoom 15, overzoomed beyond                                    |
| Client               | Local machine, Node 26.14, Neon serverless HTTP driver                                                                                      |
| Baseline round trip  | `SELECT 1`: 41 ms typical, 46 ms p95                                                                                                        |
| Rendering machine    | AMD Ryzen AI 9 365, Radeon 880M integrated GPU, 32 GB RAM, 2880×1620 display at 120 Hz                                                      |
| Browser              | Chromium 158 (headed, GPU rendering), 1440×900 viewport, production build (`pn build && pn start`)                                          |

## Data fetching: tile query

`pn bench:tiles` requests a 3 × 3 block of tiles (about one screen) centred on the busiest area at every zoom from 0 to 15. The 9 tiles of each zoom are requested in parallel and timed end to end. Three runs; the table shows each run's median and the slowest tile across all runs.

| Zoom | Median, run 1 (ms) | Median, run 2 (ms) | Median, run 3 (ms) | Slowest tile (ms) | Largest tile (KB) |
| ---: | -----------------: | -----------------: | -----------------: | ----------------: | ----------------: |
|    0 |                 97 |                 87 |                 88 |                97 |               1.9 |
|    1 |                 74 |                 69 |                 69 |               110 |               1.9 |
|    2 |                 78 |                 80 |                125 |               148 |               2.5 |
|    3 |                 73 |                 60 |                 57 |                88 |               2.5 |
|    4 |                 69 |                 59 |                108 |               114 |               1.2 |
|    5 |                 67 |                 59 |                 60 |                75 |               0.8 |
|    6 |                 63 |                 54 |                 52 |                68 |               0.9 |
|    7 |                 57 |                 50 |                 93 |               104 |               0.4 |
|    8 |                 62 |                 47 |                 53 |                62 |               0.2 |
|    9 |                 58 |                 48 |                 59 |                63 |               0.3 |
|   10 |                 59 |                 48 |                101 |               108 |               0.6 |
|   11 |                 61 |                 49 |                108 |               109 |               1.8 |
|   12 |                 62 |                 54 |                248 |               248 |               1.9 |
|   13 |                 65 |                 54 |                 80 |                86 |               2.4 |
|   14 |                 64 |                 52 |                404 |               407 |               2.5 |
|   15 |                 94 |                 87 |                170 |               239 |              12.0 |

### Database time and index use

From `EXPLAIN ANALYZE` on selected tiles:

| Tile (zoom/x/y)   | Photos in tile | Plan              | Database time |
| ----------------- | -------------: | ----------------- | ------------: |
| 2/2/1             |         21,378 | Sequential scan   |       24.5 ms |
| 8 (busiest area)  |          5,011 | Bitmap index scan |        4.4 ms |
| 12 (busiest area) |          2,201 | Bitmap index scan |        2.4 ms |
| 14/8499/5635      |            608 | Index scan        |        1.1 ms |
| 15/17000/11270    |            221 | Index scan        |        0.8 ms |

The page summary query (count, bounds and tile version over all rows) takes 9 ms in the database and 56–57 ms end to end; the first run of each benchmark measured 152–178 ms on a cold connection.

### Interpretation

- **Network time dominates.** Each tile pays the 41 ms HTTP round trip to Neon. On Vercel, with functions in the same region as the database, this should drop to a few milliseconds; that hasn't been measured.
- **Run 3's spikes were network jitter.** Its slowest tile (zoom 14, 407 ms) took 1.1 ms in the database. Runs 1 and 2 show no such spikes.
- **Wide tiles read the whole table, by design.** At zoom 2 one tile covers 21,378 photos, so Postgres reads all rows instead of the index (24–28 ms, the worst case). The index takes over from zoom 8 inwards.
- **Tiles stay small.** Up to zoom 14 a tile is at most 2.5 KB; zoom 15, which lists photos one by one, reaches 12 KB.

## Rendering: browser

`pn bench:map` signs in, then drives the map in Chromium through a fixed scenario three times, each with an empty cache. Frames are recorded with `requestAnimationFrame` and long tasks with a `PerformanceObserver`.

1. **Load:** open the page and wait until the map has drawn its first full view (Mapbox `idle`).
2. **Fly in:** a 6 s flight from the whole world to zoom 15 over the hotspot, down to single photos.
3. **Pan:** eight 0.6 s moves in a circle around the hotspot at zoom 12.
4. **Open a photo:** click a photo marker at zoom 15 and wait until its image has loaded in the dialog.
5. **Zoom out:** a 4 s flight back to the whole world.

| Metric                             | Run 1 | Run 2 | Run 3 | Median |
| ---------------------------------- | ----: | ----: | ----: | -----: |
| Load until map drawn (ms)          | 1,250 |   885 |   893 |    893 |
| Click photo until image shown (ms) |   596 |   480 |   520 |    520 |
| JS heap after the scenario (MB)    |  80.9 | 112.0 |  87.2 |   87.2 |
| Tile requests                      |   257 |   250 |   249 |    250 |
| Tile requests cancelled            |    77 |    86 |    88 |     86 |
| Tile data downloaded (KB)          | 211.9 | 213.8 | 209.6 |  211.9 |

| Movement | Frames per second (median) | p95 frame time | Frames over 33 ms (runs 1/2/3) | Long tasks | Tiles still loading after the move |
| -------- | -------------------------: | -------------: | -----------------------------: | ---------: | ---------------------------------: |
| Fly in   |                      119.0 |         8.4 ms |                          3/0/0 |          0 |                         798–824 ms |
| Pan      |                      120.0 |         8.4 ms |                          0/0/0 |          0 |                             0–1 ms |
| Zoom out |                      119.0 |         8.4 ms |                          0/0/0 |          0 |                             0–1 ms |

### Interpretation

- **Rendering is not a bottleneck.** Every movement holds the display's 120 Hz refresh rate (8.4 ms per frame at p95) with no long tasks, so the browser never blocks while tiles arrive. The only slow frames were 3 in the first run's flight, while the browser was still cold.
- **Tiles keep downloads small.** The whole scenario fetches about 250 tiles totalling about 212 KB, and Mapbox cancels about a third of requests that a fast move made unnecessary. Before vector tiles, the page downloaded every photo location up front.
- **Arriving at zoom 15 takes about 0.8 s to fill in.** After the fly-in stops, the last tiles of single photos and the Mapbox base map are still loading; this is the network time measured above. Panning and zooming out reuse cached or quickly loaded tiles, so they settle at once.
- **Opening a photo takes about 0.5 s,** covering the photo details request (session check, database, signed URL) and the image download from storage. Hover preloading usually hides part of this for a real user; the benchmark clicks immediately, so it measures the slow path.
- **Memory stays modest** at 81–112 MB of JavaScript heap after the whole scenario.

## Session cookie cache

Session checks used to call Neon Auth over the network on every page load (twice: page and header) and every API read. Now `proxy.ts` runs Neon Auth's middleware, which verifies a signed session cookie locally and renews it once its 60-second lifetime ends, and reads (the page, header, photo details, comments list and tiles) use that cache. Writes (comments, descriptions, uploads) still check the session fresh.

Measured with `pn bench:map`, three runs each, against a production build:

| Metric                             | Before (median) | After (median) |      Runs after |
| ---------------------------------- | --------------: | -------------: | --------------: |
| Page fully streamed (ms)           |             178 |             93 |     93, 210, 59 |
| Click photo until image shown (ms) |             406 |            230 |   403, 230, 214 |
| Load until map drawn (ms)          |             827 |            896 | 896, 1,300, 812 |

- Page streaming and opening a photo roughly halve; the remaining time is the database query, the signed image URL and the image download.
- The slower single runs (210 ms page, 403 ms photo) line up with the cookie being renewed, which costs network calls once a minute per user.
- Load until the map is drawn doesn't change: it's dominated by loading the map library, Mapbox's style and base map tiles.
- Earlier baseline runs measured 387–520 ms to open a photo, so the before figure varies by about ±70 ms between runs.

## Limitations

- Not measured: Vercel-to-Neon latency, many users at once, and slower devices such as phones; the rendering machine has a recent integrated GPU and a 120 Hz display.
- Load and settle times include Mapbox's own base map tiles, fetched from Mapbox over the same network.
- Every zoom was measured around the busiest spot; emptier areas give smaller, faster tiles.
- Seeded photos follow a fixed pattern of cities and a hotspot; real uploads may cluster differently.

## Reproduce

On a database with migrations applied:

1. `pn db:seed` adds 50,000 photos with placeholder images (about 4 minutes, 210 MB of storage).
2. `pn bench:tiles` prints tile timings per zoom and the plan of the slowest tile.
3. For rendering, build and start the app (`pn build && pn start`), set `BENCH_EMAIL` and `BENCH_PASSWORD` (environment or `.env.local`), then run `pn bench:map`. It opens a visible Chromium window so WebGL uses the GPU; pass `--url` for another address and `--runs` to change the number of runs.
4. `pn db:seed --clean` removes the seeded rows and images; real photos are kept.
