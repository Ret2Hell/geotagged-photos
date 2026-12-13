// Command bench-tiles times the map's tile queries in the database: a 3 × 3
// block of tiles around the busiest area at every zoom, then the plan of the
// slowest tile. Run it with `pn bench:tiles`, which loads .env.local.
package main

import (
	"context"
	"fmt"
	"log"
	"math"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/db"
	"github.com/Ret2Hell/geotagged-photos/internal/tiles"
)

func main() {
	log.SetFlags(0)
	if err := run(context.Background()); err != nil {
		log.Fatal(err)
	}
}

type timedTile struct {
	tile     tiles.Coordinates
	duration time.Duration
	bytes    int
}

func run(ctx context.Context) error {
	pool, err := db.Pool()
	if err != nil {
		return err
	}

	// The query the home page runs, from lib/photos/overview.ts.
	started := time.Now()
	var count int
	err = pool.QueryRow(ctx, `
		SELECT count(*)::int, min(longitude), min(latitude), max(longitude), max(latitude), max(created_at)::text
		FROM photos`).Scan(&count, nil, nil, nil, nil, nil)
	if err != nil {
		return err
	}
	fmt.Printf("%d photos; overview query %d ms\n", count, time.Since(started).Milliseconds())

	var longitude, latitude *float64
	err = pool.QueryRow(ctx, `
		SELECT avg(longitude), avg(latitude)
		FROM photos
		GROUP BY round(longitude::numeric, 2), round(latitude::numeric, 2)
		ORDER BY count(*) DESC
		LIMIT 1`).Scan(&longitude, &latitude)
	if err != nil || longitude == nil {
		fmt.Println("No photos to benchmark.")
		return nil
	}
	fmt.Printf("Busiest area: %.4f, %.4f\n\n", *latitude, *longitude)

	// Opens a connection and warms the database's caches.
	if _, err := tiles.Get(ctx, tiles.Coordinates{}); err != nil {
		return err
	}

	fmt.Println("zoom  tiles   p50 ms   p95 ms   max ms   largest tile")
	var slowest timedTile
	for z := range tiles.PointZoom + 1 {
		runs, err := timeAll(ctx, viewport(*longitude, *latitude, z))
		if err != nil {
			return err
		}
		durations := make([]time.Duration, len(runs))
		largest := 0
		for i, r := range runs {
			durations[i] = r.duration
			largest = max(largest, r.bytes)
			if r.duration > slowest.duration {
				slowest = r
			}
		}
		slices.Sort(durations)
		fmt.Printf("%4d %6d %8d %8d %8d %14s\n", z, len(runs),
			percentile(durations, 0.5).Milliseconds(),
			percentile(durations, 0.95).Milliseconds(),
			durations[len(durations)-1].Milliseconds(),
			fmt.Sprintf("%.1f KB", float64(largest)/1024))
	}

	query, args := tiles.Query(slowest.tile)
	rows, err := pool.Query(ctx, "EXPLAIN (ANALYZE, FORMAT TEXT) "+query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	fmt.Printf("\nSlowest tile %d/%d/%d, database side:\n", slowest.tile.Z, slowest.tile.X, slowest.tile.Y)
	interesting := regexp.MustCompile(`Index|Seq Scan|Execution Time|Planning Time`)
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			return err
		}
		if interesting.MatchString(line) {
			fmt.Println("  " + strings.TrimSpace(line))
		}
	}
	return rows.Err()
}

// timeAll builds the tiles in parallel, timing each one end to end.
func timeAll(ctx context.Context, coordinates []tiles.Coordinates) ([]timedTile, error) {
	runs := make([]timedTile, len(coordinates))
	errs := make([]error, len(coordinates))
	var wg sync.WaitGroup
	for i, tile := range coordinates {
		wg.Go(func() {
			started := time.Now()
			body, err := tiles.Get(ctx, tile)
			runs[i] = timedTile{tile: tile, duration: time.Since(started), bytes: len(body)}
			errs[i] = err
		})
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			return nil, err
		}
	}
	return runs, nil
}

// viewport returns the tile containing the point and its neighbours, about
// one screen, wrapping around the antimeridian.
func viewport(longitude, latitude float64, z int) []tiles.Coordinates {
	n := 1 << z
	radians := latitude * math.Pi / 180
	x := int(math.Floor((longitude + 180) / 360 * float64(n)))
	y := int(math.Floor((1 - math.Asinh(math.Tan(radians))/math.Pi) / 2 * float64(n)))
	var result []tiles.Coordinates
	for dx := -1; dx <= 1; dx++ {
		for dy := -1; dy <= 1; dy++ {
			tile := tiles.Coordinates{Z: z, X: ((x+dx)%n + n) % n, Y: y + dy}
			if tile.Y >= 0 && tile.Y < n && !slices.Contains(result, tile) {
				result = append(result, tile)
			}
		}
	}
	return result
}

func percentile(sorted []time.Duration, p float64) time.Duration {
	return sorted[min(len(sorted)-1, int(float64(len(sorted))*p))]
}
