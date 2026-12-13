// Package tiles builds the map's vector tiles in PostGIS: individual photos
// at the point zoom, clusters below it.
package tiles

import (
	"context"
	"math"
	"strings"

	"github.com/Ret2Hell/geotagged-photos/internal/db"
)

// PointZoom is the first zoom that shows individual photos and the deepest
// zoom served.
const PointZoom = 15

// Keep in step with lib/photos/tile-config.ts.
const (
	tileSize    = 512
	cellPixels  = 64
	cells       = tileSize / cellPixels
	mergePixels = 48
	globeZoom   = 5
	worldSize   = 40_075_016.685_578_49
)

type Coordinates struct{ Z, X, Y int }

// Individual photos at the point zoom; below it, photos are grouped into a
// grid of cells per tile and neighbouring cells are merged into clusters.
// Near the globe view, merge distances are measured on the ground in degrees.
const pointsQuery = `
WITH groups AS (
    SELECT 1 AS total, id AS first_id, location AS position
    FROM photos
    WHERE location && ST_TileEnvelope($1, $2, $3)
)` + tileFeatures

const clustersQuery = `
WITH cells AS (
    SELECT
        count(*)::int AS total,
        (array_agg(id))[1] AS first_id,
        ST_Centroid(ST_Collect(location)) AS position
    FROM photos
    WHERE location && ST_Expand(ST_TileEnvelope($1, $2, $3), $4::float8)
    GROUP BY
        floor((ST_X(location) - $5::float8) / $4::float8),
        floor((ST_Y(location) - $6::float8) / $4::float8)
),
neighbours AS (
    SELECT
        *,
        ST_ClusterDBSCAN(MERGE_POSITION, eps => $7::float8, minpoints => 1) OVER () AS neighbourhood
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
),
groups AS (
    SELECT total, first_id, ST_SetSRID(ST_MakePoint(x, y), 3857) AS position
    FROM merged
    WHERE x >= $5::float8 AND x < $5::float8 + $8::float8
        AND y >= $6::float8 AND y < $6::float8 + $8::float8
)` + tileFeatures

const tileFeatures = `
SELECT ST_AsMVT(features, 'photos', 4096, 'geom') AS tile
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
        ST_AsMVTGeom(position, ST_TileEnvelope($1, $2, $3), 4096, 0) AS geom
    FROM groups
) AS features`

const groundDistancePosition = `ST_MakePoint(
    ST_X(ST_Transform(position, 4326)) * cos(radians(ST_Y(ST_Transform(position, 4326)))),
    ST_Y(ST_Transform(position, 4326))
)`

var (
	globeClustersQuery = strings.Replace(clustersQuery, "MERGE_POSITION", groundDistancePosition, 1)
	mapClustersQuery   = strings.Replace(clustersQuery, "MERGE_POSITION", "position", 1)
)

// Query returns the SQL and arguments that build the tile.
func Query(t Coordinates) (string, []any) {
	if t.Z >= PointZoom {
		return pointsQuery, []any{t.Z, t.X, t.Y}
	}
	size := worldSize / math.Exp2(float64(t.Z))
	minX := -worldSize/2 + float64(t.X)*size
	minY := worldSize/2 - float64(t.Y+1)*size
	query, mergeDistance := mapClustersQuery, mergePixels*(size/tileSize)
	if t.Z <= globeZoom {
		query = globeClustersQuery
		mergeDistance = mergePixels * 360 / (tileSize * math.Exp2(float64(t.Z)))
	}
	return query, []any{t.Z, t.X, t.Y, size / cells, minX, minY, mergeDistance, size}
}

// Get builds a tile; an area without photos gives an empty tile.
func Get(ctx context.Context, t Coordinates) ([]byte, error) {
	pool, err := db.Pool()
	if err != nil {
		return nil, err
	}
	query, args := Query(t)
	var tile []byte
	err = pool.QueryRow(ctx, query, args...).Scan(&tile)
	return tile, err
}
