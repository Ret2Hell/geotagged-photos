package route

import (
	"crypto/subtle"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
	"github.com/Ret2Hell/geotagged-photos/internal/uploads"
)

// Matches CRON_SECRET's minimum length in lib/env.ts; a shorter secret
// disables the job.
const minCronSecretLength = 16

// GET is called daily by Vercel Cron (see vercel.json). Neon doesn't enforce
// storage lifecycle rules, so abandoned uploads are removed here instead.
func GET(w http.ResponseWriter, r *http.Request) {
	if !authorized(r.Header.Get("Authorization")) {
		httpjson.Error(w, http.StatusUnauthorized, "Unauthorized.")
		return
	}
	result, err := uploads.CleanupStale(r.Context())
	if err != nil {
		httpjson.Fail(w, "[uploads] Cleanup failed", err, "Cleanup failed.")
		return
	}
	if result.Failed > 0 {
		log.Printf("[uploads] Some stale uploads failed cleanup: removed %d, failed %d", result.Removed, result.Failed)
	}
	httpjson.Write(w, http.StatusOK, result)
}

func authorized(header string) bool {
	secret := strings.TrimSpace(os.Getenv("CRON_SECRET"))
	if len(secret) < minCronSecretLength || header == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(header), []byte("Bearer "+secret)) == 1
}
