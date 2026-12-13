import "../lib/load-env.ts";

import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs, promisify } from "node:util";
import { neon } from "@neondatabase/serverless";
import { z } from "zod";

// Load-tests the read hot paths of a running app (`pn build && pn start`) with
// oha, signed in as BENCH_EMAIL. Neon Auth's signed session cookie lasts 60 s,
// so it is refreshed before every run to keep session checks local.

const run = promisify(execFile);

const { values } = parseArgs({
    options: {
        url: { type: "string", default: "http://localhost:3000" },
        duration: { type: "string", default: "20s" },
        warmup: { type: "string", default: "3s" },
        concurrency: { type: "string", default: "10,50" },
        label: { type: "string", default: "run" },
        only: { type: "string" },
        out: { type: "string" },
    },
});
const baseUrl = values.url.replace(/\/$/, "");
const email = process.env.BENCH_EMAIL;
const password = process.env.BENCH_PASSWORD;
const databaseUrl = process.env.DATABASE_URL;
if (!email || !password || !databaseUrl) {
    console.error("Set BENCH_EMAIL, BENCH_PASSWORD and DATABASE_URL.");
    process.exit(1);
}

const HOTSPOT: [number, number] = [6.7717, 48.8744];

function tileAt([longitude, latitude]: [number, number], zoom: number) {
    const n = 2 ** zoom;
    const radians = (latitude * Math.PI) / 180;
    const x = Math.floor(((longitude + 180) / 360) * n);
    const y = Math.floor(
        ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * n,
    );
    return `${zoom}/${x}/${y}`;
}

const sql = neon(databaseUrl);
const [busiest] = await sql`
    SELECT photo_id FROM comments GROUP BY photo_id ORDER BY count(*) DESC LIMIT 1
`;
const [anyPhoto] = await sql`SELECT id FROM photos LIMIT 1`;
const photoId = String(busiest?.photo_id ?? anyPhoto?.id ?? "");
if (!photoId) {
    console.error("The database has no photos to benchmark.");
    process.exit(1);
}

// The map requests tiles with the overview's cache key, as in getPhotoOverview.
const [overview] = await sql`
    SELECT count(*)::int AS count, max(created_at)::text AS latest FROM photos
`;
const tileVersion = encodeURIComponent(
    `${overview?.count ?? 0}-${overview?.latest ?? ""}`,
);
const tile = (zoom: number) =>
    `/api/tiles/${tileAt(HOTSPOT, zoom)}?v=${tileVersion}`;
// A random version per request, so no request is served from a tile cache.
const uncachedTile = (zoom: number) =>
    `/api/tiles/${tileAt(HOTSPOT, zoom)}\\?v=[a-z0-9]{16}`;

type Case = { name: string; path: string; randomUrl?: boolean };
const allCases: Case[] = [
    { name: "tile z2 (widest)", path: tile(2) },
    { name: "tile z8 (busiest)", path: tile(8) },
    { name: "tile z15 (points)", path: tile(15) },
    { name: "tile z2 uncached", path: uncachedTile(2), randomUrl: true },
    { name: "tile z8 uncached", path: uncachedTile(8), randomUrl: true },
    { name: "tile z15 uncached", path: uncachedTile(15), randomUrl: true },
    { name: "photo details", path: `/api/photos/${photoId}` },
    { name: "comments page", path: `/api/photos/${photoId}/comments` },
];
const cases = values.only
    ? allCases.filter(({ name }) => name.includes(values.only ?? ""))
    : allCases;

const cookies = new Map<string, string>();
function storeCookies(response: Response) {
    for (const header of response.headers.getSetCookie()) {
        const [pair = ""] = header.split(";");
        const index = pair.indexOf("=");
        if (index > 0) cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
}
const cookieHeader = () =>
    [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");

const signIn = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ email, password }),
});
if (!signIn.ok) {
    console.error(`Sign-in failed with ${signIn.status}.`);
    process.exit(1);
}
storeCookies(signIn);

async function refreshSession() {
    cookies.delete("__Secure-neon-auth.local.session_data");
    const response = await fetch(`${baseUrl}/api/auth/get-session`, {
        headers: { Cookie: cookieHeader(), Origin: baseUrl },
    });
    storeCookies(response);
    if (!response.ok || !cookies.has("__Secure-neon-auth.local.session_data"))
        throw new Error(`Session refresh failed with ${response.status}.`);
}

const ohaResult = z.object({
    summary: z.object({ successRate: z.number(), requestsPerSec: z.number() }),
    latencyPercentiles: z.record(z.string(), z.number()),
    statusCodeDistribution: z.record(z.string(), z.number()),
});

async function oha(
    { path, randomUrl }: Case,
    concurrency: number,
    duration: string,
) {
    const { stdout } = await run(
        "oha",
        [
            ...(randomUrl ? ["--rand-regex-url"] : []),
            "--no-tui",
            "--output-format",
            "json",
            "-z",
            duration,
            "-c",
            String(concurrency),
            "-H",
            `Cookie: ${cookieHeader()}`,
            `${baseUrl}${path}`,
        ],
        { maxBuffer: 64 * 1024 * 1024 },
    );
    return ohaResult.parse(JSON.parse(stdout));
}

const concurrencies = values.concurrency.split(",").map(Number);
const results = [];
for (const benchCase of cases) {
    const { name, path } = benchCase;
    for (const concurrency of concurrencies) {
        /* oxlint-disable no-await-in-loop -- runs must not overlap */
        await refreshSession();
        await oha(benchCase, concurrency, values.warmup);
        const result = await oha(benchCase, concurrency, values.duration);
        /* oxlint-enable no-await-in-loop */
        const ms = (key: string) =>
            Math.round((result.latencyPercentiles[key] ?? 0) * 10_000) / 10;
        const row = {
            name,
            path,
            concurrency,
            requestsPerSec: Math.round(result.summary.requestsPerSec * 10) / 10,
            p50Ms: ms("p50"),
            p99Ms: ms("p99"),
            successRate: result.summary.successRate,
            statusCodes: result.statusCodeDistribution,
        };
        results.push(row);
        console.log(
            `${name.padEnd(20)} c=${String(concurrency).padEnd(3)} ${String(row.requestsPerSec).padStart(7)} req/s  p50 ${String(row.p50Ms).padStart(6)} ms  p99 ${String(row.p99Ms).padStart(6)} ms  ${JSON.stringify(row.statusCodes)}`,
        );
    }
}

if (values.out) {
    await mkdir(dirname(values.out), { recursive: true });
    await writeFile(
        values.out,
        `${JSON.stringify(
            {
                label: values.label,
                date: new Date().toISOString(),
                baseUrl,
                duration: values.duration,
                results,
            },
            null,
            4,
        )}\n`,
    );
}
