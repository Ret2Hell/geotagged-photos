import "../lib/load-env.ts";

import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import {
    DeleteObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
} from "@aws-sdk/client-s3";
import { neon } from "@neondatabase/serverless";
import { like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import sharp from "sharp";

import { photos } from "../db/schema.ts";
import { env } from "../lib/env.ts";
import { storage } from "../lib/storage/client.ts";

// Seeds fake photos for load testing the map, or removes them with --clean.
// Each row gets its own small placeholder image (object keys must be unique);
// rows and images all live under SEED_PREFIX.
const SEED_PREFIX = "seed/";
const BATCH_SIZE = 1000;
const UPLOAD_CONCURRENCY = 32;

// Runs `task` for every item, at most `limit` at a time.
async function forEachLimited<T>(
    items: T[],
    limit: number,
    task: (item: T) => Promise<unknown>,
) {
    let next = 0;
    await Promise.all(
        Array.from({ length: Math.min(limit, items.length) }, async () => {
            while (next < items.length) {
                const item = items[next++];
                // oxlint-disable-next-line no-await-in-loop
                await task(item);
            }
        }),
    );
}

async function deleteSeedImages() {
    let deleted = 0;
    let token: string | undefined;
    do {
        // Listing is paged, so pages are fetched one after another.
        // oxlint-disable-next-line no-await-in-loop
        const page = await storage.send(
            new ListObjectsV2Command({
                Bucket: env.NEON_STORAGE_BUCKET,
                Prefix: SEED_PREFIX,
                ContinuationToken: token,
            }),
        );
        const keys = (page.Contents ?? []).flatMap((item) =>
            item.Key ? [item.Key] : [],
        );
        // oxlint-disable-next-line no-await-in-loop
        await forEachLimited(keys, UPLOAD_CONCURRENCY, (key) =>
            storage.send(
                new DeleteObjectCommand({
                    Bucket: env.NEON_STORAGE_BUCKET,
                    Key: key,
                }),
            ),
        );
        deleted += keys.length;
        if (deleted) process.stdout.write(`\rDeleted ${deleted} seeded images`);
        token = page.NextContinuationToken;
    } while (token);
    return deleted;
}

const { values } = parseArgs({
    options: {
        count: { type: "string", default: "50000" },
        clean: { type: "boolean", default: false },
    },
});

const db = drizzle({ client: neon(env.DATABASE_URL) });

if (values.clean) {
    // Rows first, so no photo is left pointing at a deleted image. Images are
    // found by prefix, so rerunning finishes an interrupted cleanup.
    const deleted = await db
        .delete(photos)
        .where(like(photos.objectKey, `${SEED_PREFIX}%`))
        .returning({ id: photos.id });
    await db.execute(sql`ANALYZE photos`);
    console.log(`Removed ${deleted.length} seeded photos.`);
    const images = await deleteSeedImages();
    console.log(images ? "." : "No seeded images to delete.");
    process.exit(0);
}

const count = Number.parseInt(values.count, 10);
if (!Number.isInteger(count) || count <= 0) {
    console.error("--count must be a positive whole number.");
    process.exit(1);
}

// Seeded photos belong to the user who owns the most photos, or the first user.
const owners = await db.execute<{ id: string }>(sql`
    SELECT u.id::text AS id
    FROM neon_auth."user" u
    LEFT JOIN photos p ON p.owner_id = u.id
    GROUP BY u.id, u."createdAt"
    ORDER BY count(p.id) DESC, u."createdAt"
    LIMIT 1
`);
const ownerId = owners.rows[0]?.id;
if (!ownerId) {
    console.error("Sign up in the app first: seeded photos need an owner.");
    process.exit(1);
}

// Deterministic random numbers, so every run produces the same layout.
let state = 0x9e_37_79_b9;
function random() {
    state = (state + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}
function gaussian() {
    return (
        Math.sqrt(-2 * Math.log(1 - random())) *
        Math.cos(2 * Math.PI * random())
    );
}
const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, value));

// [longitude, latitude] of places photos cluster around.
const CITIES: [number, number][] = [
    [-0.1276, 51.5072],
    [2.3522, 48.8566],
    [13.405, 52.52],
    [12.4964, 41.9028],
    [-3.7038, 40.4168],
    [4.9041, 52.3676],
    [18.0686, 59.3293],
    [28.9784, 41.0082],
    [37.6173, 55.7558],
    [31.2357, 30.0444],
    [3.3792, 6.5244],
    [36.8219, -1.2921],
    [18.4241, -33.9249],
    [55.2708, 25.2048],
    [72.8777, 19.076],
    [77.209, 28.6139],
    [100.5018, 13.7563],
    [103.8198, 1.3521],
    [116.4074, 39.9042],
    [121.4737, 31.2304],
    [139.6917, 35.6895],
    [126.978, 37.5665],
    [151.2093, -33.8688],
    [174.7633, -36.8485],
    [-74.006, 40.7128],
    [-87.6298, 41.8781],
    [-118.2437, 34.0522],
    [-122.4194, 37.7749],
    [-99.1332, 19.4326],
    [-46.6333, -23.5505],
    [-58.3816, -34.6037],
    [-77.0428, -12.0464],
];
// One very dense spot, where most of the load is.
const HOTSPOT: [number, number] = [6.7717, 48.8744];

function nextLocation(index: number): [number, number] {
    const share = index / count;
    // 10%: hotspot within a few kilometres.
    if (share < 0.1)
        return [
            HOTSPOT[0] + gaussian() * 0.02,
            HOTSPOT[1] + gaussian() * 0.015,
        ];
    // 5%: anywhere in the world.
    if (share < 0.15) return [random() * 360 - 180, random() * 160 - 80];
    // The rest: around a city, from the centre to the outskirts.
    const [longitude, latitude] = CITIES[
        Math.floor(random() * CITIES.length)
    ] ?? [0, 0];
    const spread = random() < 0.7 ? 0.05 : 0.4;
    return [longitude + gaussian() * spread, latitude + gaussian() * spread];
}

// A few placeholder images, so photos open with something to show.
const COLORS = [
    "#0f766e",
    "#1d4ed8",
    "#7c3aed",
    "#be123c",
    "#b45309",
    "#334155",
];
const placeholders = await Promise.all(
    COLORS.flatMap((color) =>
        [
            { width: 640, height: 480 },
            { width: 480, height: 640 },
        ].map(async ({ width, height }) => ({
            width,
            height,
            body: await sharp(
                Buffer.from(
                    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
                        <rect width="100%" height="100%" fill="${color}"/>
                        <text x="50%" y="50%" fill="#ffffff" font-family="sans-serif"
                            font-size="36" font-weight="600" text-anchor="middle">Test photo</text>
                        <text x="50%" y="58%" fill="#ffffff" fill-opacity="0.75"
                            font-family="sans-serif" font-size="20" text-anchor="middle">Seeded for load testing</text>
                    </svg>`,
                ),
            )
                .jpeg({ quality: 70, mozjpeg: true })
                .toBuffer(),
        })),
    ),
);

const now = Date.now();
const YEAR = 365 * 24 * 60 * 60 * 1000;
let stacked: [number, number] | null = null;

function nextPhoto(index: number) {
    let [longitude, latitude] = nextLocation(index);
    // Every 1,000th photo starts a stack of 4 taken at exactly the same spot.
    if (index % 1000 < 4 && index >= 1000) {
        if (index % 1000 === 0) stacked = [longitude, latitude];
        if (stacked) [longitude, latitude] = stacked;
    }
    const image =
        placeholders[Math.floor(random() * placeholders.length)] ??
        placeholders[0];
    if (!image) throw new Error("No placeholder images.");
    const row: typeof photos.$inferInsert = {
        id: randomUUID(),
        ownerId,
        objectKey: `${SEED_PREFIX}${randomUUID()}.jpg`,
        caption: "",
        latitude: clamp(latitude, -85, 85),
        longitude: clamp(longitude, -180, 180),
        width: image.width,
        height: image.height,
        contentType: "image/jpeg",
        byteSize: image.body.byteLength,
        createdAt: new Date(now - random() * YEAR),
    };
    return { row, body: image.body };
}

const started = performance.now();
for (let offset = 0; offset < count; offset += BATCH_SIZE) {
    const batch = Array.from(
        { length: Math.min(BATCH_SIZE, count - offset) },
        (_, index) => nextPhoto(offset + index),
    );
    // Images go up before their rows, so every saved photo has an image.
    // Batches run one after another to keep the load on Neon steady.
    // oxlint-disable-next-line no-await-in-loop
    await forEachLimited(batch, UPLOAD_CONCURRENCY, ({ row, body }) =>
        storage.send(
            new PutObjectCommand({
                Bucket: env.NEON_STORAGE_BUCKET,
                Key: row.objectKey,
                Body: body,
                ContentType: "image/jpeg",
            }),
        ),
    );
    // oxlint-disable-next-line no-await-in-loop
    await db.insert(photos).values(batch.map(({ row }) => row));
    process.stdout.write(
        `\rInserted ${offset + batch.length} of ${count} photos`,
    );
}
// Refresh planner statistics so tile queries use the spatial index.
await db.execute(sql`ANALYZE photos`);
console.log(
    `\nDone in ${((performance.now() - started) / 1000).toFixed(1)} s. Remove them with: pn db:seed --clean`,
);
