package auth

import (
	"errors"
	"log"
	"net/http"

	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
)

const verifySessionFailure = "Unable to verify your session. Please try again."

// ReadUser returns the signed-in user for a read request, refreshing the
// session_data cookie when it had expired, so Go routes need no proxy run.
// Otherwise it writes 401 (signed out) or 503 (session check failed).
func ReadUser(w http.ResponseWriter, r *http.Request, signInMessage string) (User, bool) {
	session, ok, err := Current(r.Context(), r)
	if err != nil {
		if !errors.Is(err, ErrUnavailable) {
			log.Printf("[auth] Session check failed: %T", err)
		}
		httpjson.Error(w, http.StatusServiceUnavailable, verifySessionFailure)
		return User{}, false
	}
	if !ok {
		httpjson.Error(w, http.StatusUnauthorized, signInMessage)
		return User{}, false
	}
	if session.Minted != nil {
		http.SetCookie(w, session.Minted)
	}
	return session.User, true
}
