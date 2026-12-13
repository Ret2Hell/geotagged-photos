package auth

import (
	"errors"
	"log"
	"net/http"
	"strings"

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

// WriteUser returns the signed-in user for a state-changing request. Like
// route-session.ts it rejects cross-origin requests, then checks the session
// with Neon Auth instead of trusting the cached cookie, so a revoked session
// cannot write.
func WriteUser(w http.ResponseWriter, r *http.Request, signInMessage string) (User, bool) {
	if r.Header.Get("Origin") != ServerOrigin(r) {
		httpjson.Error(w, http.StatusForbidden, "Request origin is not allowed.")
		return User{}, false
	}
	user, ok, err := Fresh(r.Context(), r)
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
	return user, true
}

// ServerOrigin is the origin the request was sent to, like new URL(request.url)
// .origin in a JavaScript route: Next.js passes the scheme in
// X-Forwarded-Proto and keeps the Host header.
func ServerOrigin(r *http.Request) string {
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	if forwarded := r.Header.Get("X-Forwarded-Proto"); forwarded != "" {
		scheme, _, _ = strings.Cut(forwarded, ",")
		scheme = strings.TrimSpace(scheme)
	}
	return scheme + "://" + r.Host
}
