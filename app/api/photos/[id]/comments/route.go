package route

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/auth"
	"github.com/Ret2Hell/geotagged-photos/internal/db"
	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
	"github.com/Ret2Hell/geotagged-photos/internal/ids"
	"github.com/Ret2Hell/geotagged-photos/internal/jstext"
	"github.com/jackc/pgx/v5"
)

const (
	pageSize = 20
	// Far above a 2,000-character comment in JSON, even fully \u-escaped.
	maxBodyBytes = 64 << 10
)

type comment struct {
	ID         string  `json:"id"`
	Body       string  `json:"body"`
	AuthorName *string `json:"authorName"`
	CreatedAt  string  `json:"createdAt"`
}

type commentPage struct {
	NewestFirst []comment `json:"newestFirst"`
	NextCursor  *string   `json:"nextCursor"`
}

// Ids are the cursors: they keep the row's exact position, where a timestamp
// sent back by the browser would lose Postgres's microseconds.
const pageQuery = `
	SELECT c.id, c.body, c.created_at, author.name
	FROM comments AS c
	LEFT JOIN "neon_auth"."user" AS author ON author.id = c.author_id
	WHERE c.photo_id = $1
		AND ($2::uuid IS NULL
			OR (c.created_at, c.id) < (SELECT created_at, id FROM comments WHERE id = $2::uuid))
	ORDER BY c.created_at DESC, c.id DESC
	LIMIT $3`

func GET(w http.ResponseWriter, r *http.Request) {
	if _, ok := auth.ReadUser(w, r, "Sign in to view comments."); !ok {
		return
	}
	id := r.PathValue("id")
	var before *string
	if values, ok := r.URL.Query()["before"]; ok {
		before = &values[0]
	}
	if !ids.Valid(id) || (before != nil && !ids.Valid(*before)) {
		httpjson.Error(w, http.StatusNotFound, "Comments not found.")
		return
	}

	page, err := commentsPage(r, id, before)
	if err != nil {
		httpjson.Fail(w, "[comments] Listing failed", err, "The comments could not be loaded. Please try again.")
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	httpjson.Write(w, http.StatusOK, page)
}

func commentsPage(r *http.Request, photoID string, before *string) (commentPage, error) {
	pool, err := db.Pool()
	if err != nil {
		return commentPage{}, err
	}
	rows, err := pool.Query(r.Context(), pageQuery, photoID, before, pageSize+1)
	if err != nil {
		return commentPage{}, err
	}
	page := commentPage{NewestFirst: []comment{}}
	var createdAt time.Time
	var c comment
	_, err = pgx.ForEachRow(rows, []any{&c.ID, &c.Body, &createdAt, &c.AuthorName}, func() error {
		c.CreatedAt = httpjson.ISOTime(createdAt)
		page.NewestFirst = append(page.NewestFirst, c)
		return nil
	})
	if err != nil {
		return commentPage{}, err
	}
	if len(page.NewestFirst) > pageSize {
		page.NewestFirst = page.NewestFirst[:pageSize]
		page.NextCursor = &page.NewestFirst[pageSize-1].ID
	}
	return page, nil
}

func POST(w http.ResponseWriter, r *http.Request) {
	user, ok := auth.WriteUser(w, r, "Sign in to add a comment.")
	if !ok {
		return
	}
	photoID := r.PathValue("id")
	if !ids.Valid(photoID) {
		httpjson.Error(w, http.StatusNotFound, "Photo not found.")
		return
	}
	body, ok := readCommentBody(w, r)
	if !ok {
		httpjson.Error(w, http.StatusBadRequest, "Write a comment between 1 and 2,000 characters.")
		return
	}

	pool, err := db.Pool()
	if err != nil {
		httpjson.Fail(w, "[comments] Creation failed", err, "The comment could not be saved. Please try again.")
		return
	}
	// Checks the photo exists and inserts in one round trip: no row means
	// there is no such photo.
	var created comment
	var createdAt time.Time
	err = pool.QueryRow(r.Context(), `
		INSERT INTO comments (photo_id, author_id, body)
		SELECT id, $2::uuid, $3::varchar FROM photos WHERE id = $1
		RETURNING id, body, created_at`, photoID, user.ID, body,
	).Scan(&created.ID, &created.Body, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		httpjson.Error(w, http.StatusNotFound, "Photo not found.")
		return
	}
	if err != nil {
		httpjson.Fail(w, "[comments] Creation failed", err, "The comment could not be saved. Please try again.")
		return
	}
	created.CreatedAt = httpjson.ISOTime(createdAt)
	if user.Name != "" {
		created.AuthorName = &user.Name
	}
	httpjson.Write(w, http.StatusCreated, created)
}

// readCommentBody applies commentInputSchema: a JSON object whose body is a
// string of 1 to 2,000 characters after trimming.
func readCommentBody(w http.ResponseWriter, r *http.Request) (string, bool) {
	// A map, because struct decoding would also accept "Body" or "BODY".
	var input map[string]json.RawMessage
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	if err != nil || json.Unmarshal(raw, &input) != nil {
		return "", false
	}
	var value string
	if json.Unmarshal(input["body"], &value) != nil {
		return "", false
	}
	body := jstext.Trim(value)
	length := textLength(body)
	return body, length >= 1 && length <= 2000
}
