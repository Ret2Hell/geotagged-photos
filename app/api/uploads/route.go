package route

import (
	"encoding/json"
	"io"
	"math"
	"net/http"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/auth"
	"github.com/Ret2Hell/geotagged-photos/internal/db"
	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
	"github.com/Ret2Hell/geotagged-photos/internal/ids"
	"github.com/Ret2Hell/geotagged-photos/internal/storage"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

const (
	// Matches MAX_UPLOAD_BYTES in lib/photos/validation.ts.
	maxUploadBytes = 50 * 1024 * 1024
	uploadURLTTL   = 15 * time.Minute
	maxBodyBytes   = 64 << 10
	startFailure   = "The upload could not be started. Please try again."
)

type uploadRequest struct {
	Latitude  float64
	Longitude float64
	ByteSize  int64
}

func POST(w http.ResponseWriter, r *http.Request) {
	user, ok := auth.WriteUser(w, r, "Sign in to upload a photograph.")
	if !ok {
		return
	}
	input, ok := readUploadRequest(w, r)
	if !ok {
		httpjson.Error(w, http.StatusBadRequest, "Choose a JPEG photograph up to 50 MB with valid GPS coordinates.")
		return
	}

	id := ids.New()
	objectKey := "uploads/" + user.ID + "/" + id + ".jpg"
	pool, err := db.Pool()
	if err != nil {
		httpjson.Fail(w, "[uploads] Start failed", err, startFailure)
		return
	}
	client, err := storage.Get()
	if err != nil {
		httpjson.Fail(w, "[uploads] Start failed", err, startFailure)
		return
	}
	if _, err := pool.Exec(r.Context(), `
		INSERT INTO uploads (id, owner_id, object_key, latitude, longitude, byte_size)
		VALUES ($1, $2, $3, $4, $5, $6)`,
		id, user.ID, objectKey, input.Latitude, input.Longitude, input.ByteSize,
	); err != nil {
		httpjson.Fail(w, "[uploads] Start failed", err, startFailure)
		return
	}
	// Signing the size and type makes storage reject any other body.
	signed, err := client.Presign.PresignPutObject(r.Context(), &s3.PutObjectInput{
		Bucket:        aws.String(client.Bucket),
		Key:           aws.String(objectKey),
		ContentType:   aws.String("image/jpeg"),
		ContentLength: aws.Int64(input.ByteSize),
	}, s3.WithPresignExpires(uploadURLTTL))
	if err != nil {
		httpjson.Fail(w, "[uploads] Start failed", err, startFailure)
		return
	}

	w.Header().Set("Cache-Control", "private, no-store")
	httpjson.Write(w, http.StatusCreated, map[string]string{"id": id, "uploadUrl": signed.URL})
}

// readUploadRequest applies uploadRequestSchema: coordinates in range, a
// positive whole byte size up to 50 MB, and the JPEG content type.
func readUploadRequest(w http.ResponseWriter, r *http.Request) (uploadRequest, bool) {
	var input map[string]json.RawMessage
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil || json.Unmarshal(raw, &input) != nil {
		return uploadRequest{}, false
	}
	var (
		latitude, longitude, byteSize float64
		contentType                   string
	)
	if !field(input, "latitude", &latitude) || !field(input, "longitude", &longitude) ||
		!field(input, "byteSize", &byteSize) || !field(input, "contentType", &contentType) {
		return uploadRequest{}, false
	}
	if latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
		byteSize <= 0 || byteSize > maxUploadBytes || byteSize != math.Trunc(byteSize) ||
		contentType != "image/jpeg" {
		return uploadRequest{}, false
	}
	return uploadRequest{Latitude: latitude, Longitude: longitude, ByteSize: int64(byteSize)}, true
}

// field decodes a required key. Unlike zod, encoding/json would read a
// missing key as an error but null as the zero value, so null is refused here.
func field(input map[string]json.RawMessage, key string, value any) bool {
	raw, ok := input[key]
	return ok && string(raw) != "null" && json.Unmarshal(raw, value) == nil
}
