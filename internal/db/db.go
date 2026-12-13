// Package db holds the process-wide Postgres connection pool. In production one
// Go process serves every Go route, so they all share this pool.
package db

import (
	"context"
	"sync"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/env"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Pool connects lazily, on the first request that needs the database.
var Pool = sync.OnceValues(func() (*pgxpool.Pool, error) {
	config, err := env.Load()
	if err != nil {
		return nil, err
	}
	poolConfig, err := pgxpool.ParseConfig(config.DatabaseURL)
	if err != nil {
		return nil, err
	}
	// Neon's pooler multiplexes these onto server connections, so the cap
	// only needs to cover the requests one process serves at once. Opening a
	// connection costs several round trips (TLS, SCRAM), so a few stay warm.
	poolConfig.MaxConns = 64
	poolConfig.MinConns = 4
	poolConfig.MaxConnIdleTime = 5 * time.Minute
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return pgxpool.NewWithConfig(ctx, poolConfig)
})
