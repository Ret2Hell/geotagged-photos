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

const minCronSecretLength = 16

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
