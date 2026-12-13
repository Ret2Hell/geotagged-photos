package db

import (
	"context"
	"sync"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/env"
	"github.com/jackc/pgx/v5/pgxpool"
)

var Pool = sync.OnceValues(func() (*pgxpool.Pool, error) {
	config, err := env.Load()
	if err != nil {
		return nil, err
	}
	poolConfig, err := pgxpool.ParseConfig(config.DatabaseURL)
	if err != nil {
		return nil, err
	}
	poolConfig.MaxConns = 64
	poolConfig.MinConns = 4
	poolConfig.MaxConnIdleTime = 5 * time.Minute
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return pgxpool.NewWithConfig(ctx, poolConfig)
})
