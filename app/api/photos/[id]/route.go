package route

import (
	"errors"
	"net/http"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/auth"
	"github.com/Ret2Hell/geotagged-photos/internal/db"
	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
	"github.com/Ret2Hell/geotagged-photos/internal/ids"
	"github.com/Ret2Hell/geotagged-photos/internal/storage"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/jackc/pgx/v5"
)

// Matches SIGNED_IMAGE_URL_TTL_SECONDS in lib/photos/contracts.ts.
const signedImageURLTTL = 300 * time.Second

const loadFailure = "The photograph could not be loaded. Please try again."

type photoDetails struct {
	ID            string  `json:"id"`
	Latitude      float64 `json:"latitude"`
	Longitude     float64 `json:"longitude"`
	Width         int     `json:"width"`
	Height        int     `json:"height"`
	CreatedAt     string  `json:"createdAt"`
	AIDescription *string `json:"aiDescription"`
	ImageURL      string  `json:"imageUrl"`
}

func GET(w http.ResponseWriter, r *http.Request) {
	if _, ok := auth.ReadUser(w, r, "Sign in to view photographs."); !ok {
		return
	}
	id := r.PathValue("id")
	if !ids.Valid(id) {
		httpjson.Error(w, http.StatusNotFound, "Photo not found.")
		return
	}
	pool, err := db.Pool()
	if err != nil {
		httpjson.Fail(w, "[photos] Details failed", err, loadFailure)
		return
	}
	var (
		photo       photoDetails
		objectKey   string
		contentType string
		createdAt   time.Time
	)
	err = pool.QueryRow(r.Context(), `
		SELECT id, latitude, longitude, width, height, created_at, ai_description, object_key, content_type
		FROM photos
		WHERE id = $1`, id,
	).Scan(&photo.ID, &photo.Latitude, &photo.Longitude, &photo.Width, &photo.Height,
		&createdAt, &photo.AIDescription, &objectKey, &contentType)
	if errors.Is(err, pgx.ErrNoRows) {
		httpjson.Error(w, http.StatusNotFound, "Photo not found.")
		return
	}
	if err != nil {
		httpjson.Fail(w, "[photos] Details failed", err, loadFailure)
		return
	}
	photo.CreatedAt = httpjson.ISOTime(createdAt)

	client, err := storage.Get()
	if err != nil {
		httpjson.Fail(w, "[photos] Details failed", err, loadFailure)
		return
	}
	signed, err := client.Presign.PresignGetObject(r.Context(), &s3.GetObjectInput{
		Bucket:                     aws.String(client.Bucket),
		Key:                        aws.String(objectKey),
		ResponseContentType:        aws.String(contentType),
		ResponseContentDisposition: aws.String("inline"),
		ResponseCacheControl:       aws.String("private, max-age=60"),
	}, s3.WithPresignExpires(signedImageURLTTL))
	if err != nil {
		httpjson.Fail(w, "[photos] Details failed", err, loadFailure)
		return
	}
	photo.ImageURL = signed.URL

	w.Header().Set("Cache-Control", "private, no-store")
	httpjson.Write(w, http.StatusOK, photo)
}
