import "server-only";

import { sql, type SQL } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { POINT_ZOOM, TILE_SIZE } from "./tile-config.ts";

const CELL_PIXELS = 64;
const CELLS = TILE_SIZE / CELL_PIXELS;
const MERGE_PIXELS = 48;
const GLOBE_ZOOM = 5;
const EXTENT = 4096;
const WORLD_SIZE = 40_075_016.685_578_49;

const groundDistancePosition = sql`ST_MakePoint(
    ST_X(ST_Transform(position, 4326)) * cos(radians(ST_Y(ST_Transform(position, 4326)))),
    ST_Y(ST_Transform(position, 4326))
)`;

export type TileCoordinates = { z: number; x: number; y: number };

export function photoTileQuery({ z, x, y }: TileCoordinates) {
    const tileSize = WORLD_SIZE / 2 ** z;
    const minX = -WORLD_SIZE / 2 + x * tileSize;
    const minY = WORLD_SIZE / 2 - (y + 1) * tileSize;
    const cellSize = tileSize / CELLS;
    const envelope = sql`ST_TileEnvelope(${z}, ${x}, ${y})`;

    if (z >= POINT_ZOOM)
        return tileFeatures(
            envelope,
            sql`
                SELECT 1 AS total, id AS first_id, location AS position
                FROM photos
                WHERE location && ${envelope}
            `,
        );

    const globe = z <= GLOBE_ZOOM;
    const mergeDistance = globe
        ? (MERGE_PIXELS * 360) / (TILE_SIZE * 2 ** z)
        : MERGE_PIXELS * (tileSize / TILE_SIZE);
    const mergePosition = globe ? groundDistancePosition : sql`position`;
    const centreInThisTile = sql`
        x >= ${minX} AND x < ${minX + tileSize}
        AND y >= ${minY} AND y < ${minY + tileSize}
    `;
    return tileFeatures(
        envelope,
        sql`
            WITH cells AS (
                SELECT
                    count(*)::int AS total,
                    (array_agg(id))[1] AS first_id,
                    ST_Centroid(ST_Collect(location)) AS position
                FROM photos
                WHERE location && ST_Expand(${envelope}, ${cellSize})
                GROUP BY
                    floor((ST_X(location) - ${minX}) / ${cellSize}),
                    floor((ST_Y(location) - ${minY}) / ${cellSize})
            ),
            neighbours AS (
                SELECT
                    *,
                    ST_ClusterDBSCAN(${mergePosition}, eps => ${mergeDistance}, minpoints => 1)
                        OVER () AS neighbourhood
                FROM cells
            ),
            merged AS (
                SELECT
                    sum(total)::int AS total,
                    (array_agg(first_id))[1] AS first_id,
                    sum(ST_X(position) * total) / sum(total) AS x,
                    sum(ST_Y(position) * total) / sum(total) AS y
                FROM neighbours
                GROUP BY neighbourhood
            )
            SELECT total, first_id, ST_SetSRID(ST_MakePoint(x, y), 3857) AS position
            FROM merged
            WHERE ${centreInThisTile}
        `,
    );
}

function tileFeatures(envelope: SQL, groups: SQL) {
    return sql`
        WITH groups AS (${groups})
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
                ST_AsMVTGeom(position, ${envelope}, ${EXTENT}, 0) AS geom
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
