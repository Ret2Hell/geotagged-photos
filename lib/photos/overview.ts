import "server-only";

import { sql } from "drizzle-orm";
import { db } from "../../db/index.ts";

export type LngLatBounds = [
    west: number,
    south: number,
    east: number,
    north: number,
];

export type PhotoOverview = {
    count: number;
    bounds: LngLatBounds | null;
    tileCacheKey: string;
};

export async function getPhotoOverview(): Promise<PhotoOverview> {
    const result = await db.execute<{
        count: number;
        west: number | null;
        south: number | null;
        east: number | null;
        north: number | null;
        latest: string | null;
    }>(sql`
        SELECT
            count(*)::int AS count,
            min(longitude) AS west,
            min(latitude) AS south,
            max(longitude) AS east,
            max(latitude) AS north,
            max(created_at)::text AS latest
        FROM photos
    `);
    const row = result.rows[0];
    const count = row?.count ?? 0;
    return {
        count,
        bounds:
            row && count > 0
                ? [row.west ?? 0, row.south ?? 0, row.east ?? 0, row.north ?? 0]
                : null,
        tileCacheKey: `${count}-${row?.latest ?? ""}`,
    };
}
