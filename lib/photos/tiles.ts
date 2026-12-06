import "server-only";

import { sql } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { POINT_ZOOM } from "./tile-config.ts";

// Each tile is split into a CELLS x CELLS grid; photos in a cell form one
// cluster. 10 cells on a 512 px tile is ~50 px, like the old clusterRadius.
const CELLS = 10;
const EXTENT = 4096;
const WORLD_SIZE = 40_075_016.685_578_49;

export type TileCoordinates = { z: number; x: number; y: number };

// SQL for one Mapbox Vector Tile with a "photos" layer. Single photos carry
// their `id`; clusters carry `point_count` and `point_count_abbreviated`.
export function photoTileQuery({ z, x, y }: TileCoordinates) {
    const tileSize = WORLD_SIZE / 2 ** z;
    const minX = -WORLD_SIZE / 2 + x * tileSize;
    const minY = WORLD_SIZE / 2 - (y + 1) * tileSize;
    const cellSize = tileSize / CELLS;
    // At POINT_ZOOM and beyond every photo is its own group.
    const group =
        z >= POINT_ZOOM
            ? sql`id`
            : sql`floor((ST_X(location) - ${minX}) / ${cellSize}), floor((ST_Y(location) - ${minY}) / ${cellSize})`;

    return sql`
        WITH groups AS (
            SELECT
                count(*)::int AS total,
                (array_agg(id))[1] AS first_id,
                ST_Centroid(ST_Collect(location)) AS position
            FROM photos
            WHERE location && ST_TileEnvelope(${z}, ${x}, ${y})
            GROUP BY ${group}
        )
        SELECT ST_AsMVT(features, 'photos', ${EXTENT}, 'geom') AS tile
        FROM (
            SELECT
                CASE WHEN total = 1 THEN first_id::text END AS id,
                CASE WHEN total > 1 THEN total END AS point_count,
                CASE
                    WHEN total = 1 THEN NULL
                    WHEN total >= 10000 THEN round(total / 1000.0)::int || 'k'
                    WHEN total >= 1000 THEN trim_scale(round(total / 1000.0, 1)) || 'k'
                    ELSE total::text
                END AS point_count_abbreviated,
                ST_AsMVTGeom(position, ST_TileEnvelope(${z}, ${x}, ${y}), ${EXTENT}, 0) AS geom
            FROM groups
        ) AS features
    `;
}

export async function getPhotoTile(coordinates: TileCoordinates) {
    const result = await db.execute<{ tile: Uint8Array | null }>(
        photoTileQuery(coordinates),
    );
    const tile = result.rows[0]?.tile;
    return tile ? new Uint8Array(tile) : new Uint8Array();
}

export type PhotoOverview = {
    count: number;
    // [west, south, east, north], or null when there are no photos.
    bounds: [number, number, number, number] | null;
    // Changes whenever photos are added or removed, so tile URLs can bust caches.
    version: string;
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
        version: `${count}-${row?.latest ?? ""}`,
    };
}
