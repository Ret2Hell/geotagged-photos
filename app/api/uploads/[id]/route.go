package route

import (
	"net/http"

	"github.com/Ret2Hell/geotagged-photos/internal/auth"
	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
	"github.com/Ret2Hell/geotagged-photos/internal/ids"
	"github.com/Ret2Hell/geotagged-photos/internal/uploads"
)

// DELETE cancels the user's unfinished upload. It answers 204 whether or not
// there was one, so it reveals nothing about other users' uploads.
func DELETE(w http.ResponseWriter, r *http.Request) {
	user, ok := auth.WriteUser(w, r, "Sign in to upload a photograph.")
	if !ok {
		return
	}
	if id := r.PathValue("id"); ids.Valid(id) {
		upload, found, err := uploads.Find(r.Context(), user.ID, id)
		if err == nil && found {
			err = uploads.DeleteFileThenRow(r.Context(), upload)
		}
		if err != nil {
			httpjson.Fail(w, "[uploads] Cancel failed", err, "The upload could not be cancelled.")
			return
		}
	}
	w.WriteHeader(http.StatusNoContent)
}
