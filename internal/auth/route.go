package auth

import (
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
)

const verifySessionFailure = "Unable to verify your session. Please try again."

func ReadUser(w http.ResponseWriter, r *http.Request, signInMessage string) (User, bool) {
	session, ok, err := Current(r.Context(), r)
	if err != nil {
		if !errors.Is(err, ErrUnavailable) {
			log.Printf("[auth] Session check failed: %s", httpjson.Describe(err))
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

func WriteUser(w http.ResponseWriter, r *http.Request, signInMessage string) (User, bool) {
	if r.Header.Get("Origin") != ServerOrigin(r) {
		httpjson.Error(w, http.StatusForbidden, "Request origin is not allowed.")
		return User{}, false
	}
	user, ok, err := Fresh(r.Context(), r)
	if err != nil {
		if !errors.Is(err, ErrUnavailable) {
			log.Printf("[auth] Session check failed: %s", httpjson.Describe(err))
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
