import "../lib/load-env.ts";

import { sql } from "drizzle-orm";

import { db } from "../db/index.ts";
import { POINT_ZOOM } from "../lib/photos/tile-config.ts";
import {
    getPhotoOverview,
    getPhotoTile,
    photoTileQuery,
    type TileCoordinates,
} from "../lib/photos/tiles.ts";

function tileAt(longitude: number, latitude: number, z: number) {
    const n = 2 ** z;
    const radians = (latitude * Math.PI) / 180;
    return {
        x: Math.floor(((longitude + 180) / 360) * n),
        y: Math.floor(((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * n),
    };
}

function viewport(longitude: number, latitude: number, z: number) {
    const { x, y } = tileAt(longitude, latitude, z);
    const n = 2 ** z;
    const tiles: TileCoordinates[] = [];
    for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
            if (y + dy >= 0 && y + dy < n)
                tiles.push({ z, x: (x + dx + n) % n, y: y + dy });
    return [...new Map(tiles.map((t) => [`${t.x}/${t.y}`, t])).values()];
}

const percentile = (sorted: number[], p: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;

async function time<T>(run: () => Promise<T>) {
    const started = performance.now();
    const result = await run();
    return { result, ms: performance.now() - started };
}

const overview = await time(getPhotoOverview);
console.log(
    `${overview.result.count} photos; overview query ${overview.ms.toFixed(0)} ms`,
);

const densest = await db.execute<{ longitude: number; latitude: number }>(sql`
    SELECT avg(longitude) AS longitude, avg(latitude) AS latitude
    FROM photos
    GROUP BY round(longitude::numeric, 2), round(latitude::numeric, 2)
    ORDER BY count(*) DESC
    LIMIT 1
`);
const center = densest.rows[0];
if (!center) {
    console.log("No photos to benchmark.");
    process.exit(0);
}
console.log(
    `Busiest area: ${center.latitude.toFixed(4)}, ${center.longitude.toFixed(4)}\n`,
);

await getPhotoTile({ z: 0, x: 0, y: 0 });

console.log("zoom  tiles   p50 ms   p95 ms   max ms   largest tile");
let slowest: { ms: number; tile: TileCoordinates } = {
    ms: 0,
    tile: { z: 0, x: 0, y: 0 },
};
for (let z = 0; z <= POINT_ZOOM; z++) {
    const tiles = viewport(center.longitude, center.latitude, z);
    // oxlint-disable-next-line no-await-in-loop
    const runs = await Promise.all(
        tiles.map(async (tile) => ({
            tile,
            ...(await time(() => getPhotoTile(tile))),
        })),
    );
    const times = runs.map((run) => run.ms).toSorted((a, b) => a - b);
    const largest = Math.max(...runs.map((run) => run.result.byteLength));
    for (const run of runs) if (run.ms > slowest.ms) slowest = run;
    console.log(
        [
            String(z).padStart(4),
            String(tiles.length).padStart(6),
            percentile(times, 0.5).toFixed(0).padStart(8),
            percentile(times, 0.95).toFixed(0).padStart(8),
            (times.at(-1) ?? 0).toFixed(0).padStart(8),
            `${(largest / 1024).toFixed(1)} KB`.padStart(14),
        ].join(" "),
    );
}

const { z, x, y } = slowest.tile;
const plan = await db.execute<{ "QUERY PLAN": string }>(
    sql`EXPLAIN (ANALYZE, FORMAT TEXT) ${photoTileQuery(slowest.tile)}`,
);
const lines = plan.rows.map((row) => row["QUERY PLAN"]);
console.log(`\nSlowest tile ${z}/${x}/${y}, database side:`);
for (const line of lines)
    if (/Index|Seq Scan|Execution Time|Planning Time/.test(line))
        console.log(`  ${line.trim()}`);
