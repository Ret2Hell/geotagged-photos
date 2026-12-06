import "../lib/load-env.ts";

import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium, type Page } from "playwright-core";

// Drives the real map in Chromium and measures rendering: time until the map
// is drawn, frame times while flying, panning and zooming, tile traffic,
// memory, and the time from clicking a photo to seeing its image.
//
// Run against a production build with seeded photos (`pn db:seed`):
//   pn build && pn start
//   pn bench:map   (BENCH_EMAIL and BENCH_PASSWORD from the environment or .env.local)
// Runs headed by default, so WebGL uses the real GPU; --headless falls back to
// software rendering and its frame times are not representative.

declare global {
    interface Window {
        benchmarkRecorder?: {
            recording: boolean;
            frames: number[];
            longTasks: { start: number; duration: number }[];
        };
    }
}

const { values } = parseArgs({
    options: {
        url: { type: "string", default: "http://localhost:3000" },
        runs: { type: "string", default: "3" },
        headless: { type: "boolean", default: false },
    },
});
const email = process.env.BENCH_EMAIL;
const password = process.env.BENCH_PASSWORD;
if (!email || !password) {
    console.error(
        "Set BENCH_EMAIL and BENCH_PASSWORD to an account to sign in with.",
    );
    process.exit(1);
}
const runs = Number.parseInt(values.runs, 10);
const baseUrl = values.url.replace(/\/$/, "");

// The seed script's hotspot, where most photos are.
const HOTSPOT: [number, number] = [6.7717, 48.8744];
const VIEWPORT = { width: 1440, height: 900 };

// Use a local Chromium when there is one; otherwise Playwright's own.
const executablePath =
    process.env.CHROMIUM_PATH ??
    ["/usr/bin/chromium", "/usr/bin/google-chrome"].find((path) =>
        existsSync(path),
    );

const browser = await chromium.launch({
    executablePath,
    headless: values.headless,
    args: ["--ignore-gpu-blocklist", "--enable-gpu-rasterization"],
});

// Sign in once and reuse the session, so every run starts with a cold cache.
const login = await browser.newContext({ viewport: VIEWPORT });
const loginPage = await login.newPage();
await loginPage.goto(`${baseUrl}/auth/sign-in`);
await loginPage.fill("#email", email);
await loginPage.fill("#password", password);
await loginPage.click("button[type=submit]");
await loginPage.waitForURL(`${baseUrl}/`, { timeout: 30_000 });
const storageState = await login.storageState();
await login.close();

// Frame and long-task recorders, installed before the app loads.
function installRecorders() {
    const bench = {
        recording: false,
        frames: [] as number[],
        longTasks: [] as { start: number; duration: number }[],
    };
    window.benchmarkRecorder = bench;
    const tick = (time: number) => {
        if (bench.recording) bench.frames.push(time);
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
            if (bench.recording)
                bench.longTasks.push({
                    start: entry.startTime,
                    duration: entry.duration,
                });
    }).observe({ type: "longtask", buffered: true });
}

// Resolves once the map has finished moving and drawn all visible tiles.
const waitForIdle = (page: Page) =>
    page.evaluate(
        () =>
            new Promise<number>((resolve) => {
                const map = window.benchmarkMap;
                if (!map)
                    throw new Error("Map not exposed; is ?benchmark set?");
                const done = () => resolve(performance.now());
                if (map.loaded() && !map.isMoving() && map.areTilesLoaded())
                    done();
                else map.once("idle", done);
            }),
    );

type FrameStats = {
    fps: number;
    p95FrameMs: number;
    slowFrames: number;
    longTasks: number;
    longTaskMs: number;
};

// Records frames while `move` runs and the map settles afterwards.
async function measureMovement(
    page: Page,
    move: () => Promise<void>,
): Promise<FrameStats & { settleMs: number }> {
    await page.evaluate(() => {
        const bench = window.benchmarkRecorder;
        if (!bench) return;
        bench.frames = [];
        bench.longTasks = [];
        bench.recording = true;
    });
    await move();
    const movedAt = await page.evaluate(() => performance.now());
    const idleAt = await waitForIdle(page);
    const recorded = await page.evaluate(() => {
        const bench = window.benchmarkRecorder;
        if (!bench) return { frames: [], longTasks: [] };
        bench.recording = false;
        return { frames: bench.frames, longTasks: bench.longTasks };
    });
    const gaps = recorded.frames
        .slice(1)
        .map((time, index) => time - (recorded.frames.at(index) ?? time))
        .toSorted((a, b) => a - b);
    const span = (recorded.frames.at(-1) ?? 0) - (recorded.frames.at(0) ?? 0);
    return {
        fps: span > 0 ? (recorded.frames.length - 1) / (span / 1000) : 0,
        p95FrameMs: gaps.at(Math.floor(gaps.length * 0.95)) ?? 0,
        // Frames that took more than two 60 Hz frames.
        slowFrames: gaps.filter((gap) => gap > 33.4).length,
        longTasks: recorded.longTasks.length,
        longTaskMs: recorded.longTasks.reduce((sum, t) => sum + t.duration, 0),
        settleMs: Math.max(0, idleAt - movedAt),
    };
}

// Animates the map and waits for the animation's end.
const animate = (
    page: Page,
    action: "flyTo" | "easeTo",
    options: { center: [number, number]; zoom: number; duration: number },
) =>
    page.evaluate(
        ({ method, camera }) =>
            new Promise<void>((resolve) => {
                const map = window.benchmarkMap;
                if (!map) throw new Error("Map not exposed.");
                map.once("moveend", () => resolve());
                if (method === "flyTo")
                    map.flyTo({ ...camera, essential: true });
                else map.easeTo({ ...camera, essential: true });
            }),
        { method: action, camera: options },
    );

async function benchmarkRun() {
    const context = await browser.newContext({
        viewport: VIEWPORT,
        storageState,
    });
    await context.addInitScript(installRecorders);
    const page = await context.newPage();

    const tiles = { requests: 0, cancelled: 0, bytes: 0 };
    page.on("requestfinished", (request) => {
        if (!request.url().includes("/api/tiles/")) return;
        tiles.requests++;
        void request
            .sizes()
            .then((sizes) => (tiles.bytes += sizes.responseBodySize))
            .catch(() => undefined);
    });
    page.on("requestfailed", (request) => {
        if (request.url().includes("/api/tiles/")) tiles.cancelled++;
    });

    // 1. Load: navigation until the map has drawn its first full view.
    await page.goto(`${baseUrl}/?benchmark`);
    await page.waitForFunction(() => window.benchmarkMap !== undefined, null, {
        timeout: 60_000,
    });
    const mapIdleMs = await waitForIdle(page);
    // Time until the server finished streaming the page, including the
    // parts that wait on the session check and database.
    const pageResponseMs = await page.evaluate(() => {
        const [navigation] = performance.getEntriesByType("navigation");
        return navigation instanceof PerformanceNavigationTiming
            ? navigation.responseEnd - navigation.requestStart
            : 0;
    });

    // 2. Fly from the whole world into the hotspot, down to single photos.
    const flyIn = await measureMovement(page, () =>
        animate(page, "flyTo", { center: HOTSPOT, zoom: 15, duration: 6000 }),
    );

    // 3. Pan around the hotspot at city zoom.
    await animate(page, "easeTo", { center: HOTSPOT, zoom: 12, duration: 500 });
    await waitForIdle(page);
    const pan = await measureMovement(page, async () => {
        for (let step = 0; step < 8; step++) {
            const angle = (step / 8) * 2 * Math.PI;
            // Each step continues from where the last one ended.
            // oxlint-disable-next-line no-await-in-loop
            await animate(page, "easeTo", {
                center: [
                    HOTSPOT[0] + Math.cos(angle) * 0.15,
                    HOTSPOT[1] + Math.sin(angle) * 0.1,
                ],
                zoom: 12,
                duration: 600,
            });
        }
    });

    // 4. Click a photo and time until its image is on screen.
    await animate(page, "easeTo", { center: HOTSPOT, zoom: 15, duration: 500 });
    await waitForIdle(page);
    const point = await page.evaluate(() => {
        const map = window.benchmarkMap;
        const feature = map
            ?.queryRenderedFeatures({ layers: ["photo-points"] })
            .at(0);
        if (!map || feature?.geometry.type !== "Point") return null;
        const [longitude, latitude] = feature.geometry.coordinates;
        const { x, y } = map.project([longitude ?? 0, latitude ?? 0]);
        const rect = map.getCanvas().getBoundingClientRect();
        return { x: rect.left + x, y: rect.top + y };
    });
    let openPhotoMs: number | null = null;
    if (point) {
        const clickedAt = Date.now();
        await page.mouse.click(point.x, point.y);
        await page.waitForFunction(
            () => {
                const image =
                    document.querySelector<HTMLImageElement>(
                        "[role=dialog] img",
                    );
                return Boolean(image?.complete && image.naturalWidth > 0);
            },
            null,
            { timeout: 30_000 },
        );
        openPhotoMs = Date.now() - clickedAt;
        await page.keyboard.press("Escape");
    }

    // 5. Zoom back out to the whole world.
    const zoomOut = await measureMovement(page, () =>
        animate(page, "flyTo", { center: HOTSPOT, zoom: 1.5, duration: 4000 }),
    );

    const heapMb = await page.evaluate(() => {
        const memory = (
            performance as Performance & {
                memory?: { usedJSHeapSize: number };
            }
        ).memory;
        return memory ? memory.usedJSHeapSize / 1024 / 1024 : null;
    });
    await context.close();
    return {
        pageResponseMs,
        mapIdleMs,
        flyIn,
        pan,
        zoomOut,
        openPhotoMs,
        heapMb,
        tiles,
    };
}

type RunResult = Awaited<ReturnType<typeof benchmarkRun>>;
const results: RunResult[] = [];
for (let run = 1; run <= runs; run++) {
    // Runs are sequential so they don't compete for the GPU.
    // oxlint-disable-next-line no-await-in-loop
    const result = await benchmarkRun();
    results.push(result);
    console.log(`Run ${run} done`);
}
await browser.close();

const median = (numbers: number[]) => {
    const sorted = numbers.toSorted((a, b) => a - b);
    return sorted.at(Math.floor(sorted.length / 2)) ?? 0;
};
const fmt = (value: number, digits = 0) => value.toFixed(digits);
const column = (pick: (r: RunResult) => number, digits = 0) => [
    ...results.map((r) => fmt(pick(r), digits)),
    fmt(median(results.map(pick)), digits),
];

const rows: [string, string[]][] = [
    ["Page fully streamed (ms)", column((r) => r.pageResponseMs)],
    ["Load until map drawn (ms)", column((r) => r.mapIdleMs)],
    [
        "Click photo until image shown (ms)",
        column((r) => r.openPhotoMs ?? Number.NaN),
    ],
    ["JS heap after scenario (MB)", column((r) => r.heapMb ?? Number.NaN, 1)],
    ["Tile requests", column((r) => r.tiles.requests)],
    ["Tile requests cancelled", column((r) => r.tiles.cancelled)],
    ["Tile data (KB)", column((r) => r.tiles.bytes / 1024, 1)],
];
for (const [name, pick] of [
    ["Fly in (world to zoom 15)", (r: RunResult) => r.flyIn],
    ["Pan at zoom 12", (r: RunResult) => r.pan],
    ["Zoom out (to world)", (r: RunResult) => r.zoomOut],
] as const) {
    rows.push(
        [`${name}: frames per second`, column((r) => pick(r).fps, 1)],
        [`${name}: p95 frame (ms)`, column((r) => pick(r).p95FrameMs, 1)],
        [`${name}: frames over 33 ms`, column((r) => pick(r).slowFrames)],
        [`${name}: long tasks`, column((r) => pick(r).longTasks)],
        [`${name}: time in long tasks (ms)`, column((r) => pick(r).longTaskMs)],
        [`${name}: settle after move (ms)`, column((r) => pick(r).settleMs)],
    );
}

const header = ["Metric", ...results.map((_, i) => `Run ${i + 1}`), "Median"];
console.log(`\n| ${header.join(" | ")} |`);
console.log(`| ${header.map(() => "---").join(" | ")} |`);
for (const [name, cells] of rows)
    console.log(`| ${name} | ${cells.join(" | ")} |`);
