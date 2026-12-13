// Package uploads manages photos uploaded straight to storage with a signed
// URL, like lib/photos/uploads.ts: each upload has a row until it is completed,
// cancelled or cleaned up.
package uploads

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/db"
	"github.com/Ret2Hell/geotagged-photos/internal/storage"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/jackc/pgx/v5"
)

const (
	staleAfter       = 24 * time.Hour
	cleanupBatchSize = 100
	// Deletions run in parallel, but within the database pool's capacity.
	cleanupParallelism = 8
)

type Upload struct {
	ID        string
	OwnerID   string
	ObjectKey string
	Latitude  float64
	Longitude float64
	ByteSize  int64
}

const columns = `id, owner_id, object_key, latitude, longitude, byte_size`

func scan(row pgx.Row) (Upload, error) {
	var u Upload
	err := row.Scan(&u.ID, &u.OwnerID, &u.ObjectKey, &u.Latitude, &u.Longitude, &u.ByteSize)
	return u, err
}

// Find returns the owner's upload, or ok false if there is none.
func Find(ctx context.Context, ownerID, id string) (upload Upload, ok bool, err error) {
	pool, err := db.Pool()
	if err != nil {
		return Upload{}, false, err
	}
	upload, err = scan(pool.QueryRow(ctx,
		`SELECT `+columns+` FROM uploads WHERE id = $1 AND owner_id = $2`, id, ownerID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Upload{}, false, nil
	}
	return upload, err == nil, err
}

// DeleteFileThenRow removes the uploaded file before the row, so a failure
// leaves the row for the cleanup job to retry.
func DeleteFileThenRow(ctx context.Context, upload Upload) error {
	if err := DeleteObject(ctx, upload.ObjectKey); err != nil {
		return err
	}
	pool, err := db.Pool()
	if err != nil {
		return err
	}
	_, err = pool.Exec(ctx, `DELETE FROM uploads WHERE id = $1`, upload.ID)
	return err
}

func DeleteObject(ctx context.Context, key string) error {
	client, err := storage.Get()
	if err != nil {
		return err
	}
	_, err = client.S3.DeleteObject(ctx, &s3.DeleteObjectInput{
		Bucket: aws.String(client.Bucket),
		Key:    aws.String(key),
	})
	return err
}

type CleanupResult struct {
	Removed int `json:"removed"`
	Failed  int `json:"failed"`
}

// CleanupStale removes up to a batch of uploads abandoned for over a day.
func CleanupStale(ctx context.Context) (CleanupResult, error) {
	pool, err := db.Pool()
	if err != nil {
		return CleanupResult{}, err
	}
	rows, err := pool.Query(ctx,
		`SELECT `+columns+` FROM uploads WHERE created_at < $1 LIMIT $2`,
		time.Now().Add(-staleAfter), cleanupBatchSize)
	if err != nil {
		return CleanupResult{}, err
	}
	stale, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Upload, error) {
		return scan(row)
	})
	if err != nil {
		return CleanupResult{}, err
	}

	var removed, failed atomic.Int64
	var wg sync.WaitGroup
	slots := make(chan struct{}, cleanupParallelism)
	for _, upload := range stale {
		wg.Go(func() {
			slots <- struct{}{}
			defer func() { <-slots }()
			if DeleteFileThenRow(ctx, upload) == nil {
				removed.Add(1)
			} else {
				failed.Add(1)
			}
		})
	}
	wg.Wait()
	return CleanupResult{Removed: int(removed.Load()), Failed: int(failed.Load())}, nil
}
