package route

import (
	"context"
	"errors"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/auth"
	"github.com/Ret2Hell/geotagged-photos/internal/db"
	"github.com/Ret2Hell/geotagged-photos/internal/describe"
	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
	"github.com/Ret2Hell/geotagged-photos/internal/ids"
	"github.com/Ret2Hell/geotagged-photos/internal/storage"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/jackc/pgx/v5"
)

const MaxDuration = 30

// The largest image sent to the AI models; display copies stay well under it.
const maxDisplayBytes = 3 * 1024 * 1024

const storageReadTimeout = 5 * time.Second

const describeFailure = "The AI description could not be generated. Your photograph is still saved."

type description struct {
	ID          string `json:"id"`
	Description string `json:"description"`
}

func POST(w http.ResponseWriter, r *http.Request) {
	user, ok := auth.WriteUser(w, r, "Sign in to generate a description.")
	if !ok {
		return
	}
	id := r.PathValue("id")
	if !ids.Valid(id) {
		httpjson.Error(w, http.StatusNotFound, "Photo not found.")
		return
	}
	// A description that is generated is saved even if the visitor leaves,
	// so a retry finds it instead of paying for another one.
	ctx := context.WithoutCancel(r.Context())
	status, body, err := generate(ctx, user.ID, id)
	if err != nil {
		log.Printf("[ai] Description failed: error=%T status=%d", err, describe.Status(err))
		httpjson.Error(w, http.StatusServiceUnavailable, describeFailure)
		return
	}
	if status == http.StatusOK {
		w.Header().Set("Cache-Control", "private, no-store")
	}
	httpjson.Write(w, status, body)
}

func generate(ctx context.Context, owner, id string) (int, any, error) {
	pool, err := db.Pool()
	if err != nil {
		return 0, nil, err
	}
	var objectKey, contentType string
	var saved *string
	err = pool.QueryRow(ctx, `
		SELECT object_key, content_type, ai_description
		FROM photos
		WHERE id = $1 AND owner_id = $2`, id, owner,
	).Scan(&objectKey, &contentType, &saved)
	if errors.Is(err, pgx.ErrNoRows) {
		return http.StatusNotFound, errorBody("Photo not found."), nil
	}
	if err != nil {
		return 0, nil, err
	}
	if saved != nil && *saved != "" {
		return http.StatusOK, description{ID: id, Description: *saved}, nil
	}
	if !describe.Enabled() {
		return http.StatusServiceUnavailable, errorBody(
			"AI descriptions are turned off because no AI API key is configured. Your photograph is still saved."), nil
	}

	image, rejection, err := readImage(ctx, objectKey)
	if err != nil {
		return 0, nil, err
	}
	if rejection != "" {
		return http.StatusBadRequest, errorBody(rejection), nil
	}
	generated, err := describe.Photo(ctx, image, contentType)
	if err != nil {
		return 0, nil, err
	}
	first, err := saveFirst(ctx, owner, id, generated)
	if err != nil {
		return 0, nil, err
	}
	return http.StatusOK, description{ID: id, Description: first}, nil
}

// readImage returns the display copy, or a message for the visitor when it
// cannot be described.
func readImage(ctx context.Context, key string) ([]byte, string, error) {
	client, err := storage.Get()
	if err != nil {
		return nil, "", err
	}
	ctx, cancel := context.WithTimeout(ctx, storageReadTimeout)
	defer cancel()
	object, err := client.S3.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(client.Bucket),
		Key:    aws.String(key),
	})
	if err != nil {
		return nil, "", err
	}
	defer object.Body.Close()
	if aws.ToInt64(object.ContentLength) > maxDisplayBytes {
		return nil, "This image is too large to describe.", nil
	}
	image, err := io.ReadAll(io.LimitReader(object.Body, maxDisplayBytes+1))
	if err != nil {
		return nil, "", err
	}
	if len(image) == 0 || len(image) > maxDisplayBytes {
		return nil, "The stored image could not be read.", nil
	}
	return image, "", nil
}

// saveFirst keeps the description that was saved first when two requests
// race, so every visitor sees the same one.
func saveFirst(ctx context.Context, owner, id, generated string) (string, error) {
	pool, err := db.Pool()
	if err != nil {
		return "", err
	}
	var saved *string
	err = pool.QueryRow(ctx, `
		UPDATE photos SET ai_description = $3
		WHERE id = $1 AND owner_id = $2 AND ai_description IS NULL
		RETURNING ai_description`, id, owner, generated,
	).Scan(&saved)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	if saved != nil && *saved != "" {
		return *saved, nil
	}
	err = pool.QueryRow(ctx, `SELECT ai_description FROM photos WHERE id = $1 AND owner_id = $2`,
		id, owner).Scan(&saved)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	if saved != nil {
		return *saved, nil
	}
	return generated, nil
}

func errorBody(message string) map[string]string {
	return map[string]string{"error": message}
}
