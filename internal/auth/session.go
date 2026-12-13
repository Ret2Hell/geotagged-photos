// Package auth reads Neon Auth sessions the way the Neon Auth SDK does, so Go
// and the SDK (still used by pages and server actions) share one session
// cookie cache: a signed session_data cookie is trusted locally, and when it
// is missing or expired a new one is minted from the session token.
package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Ret2Hell/geotagged-photos/internal/env"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/sync/singleflight"
)

const (
	SessionTokenCookie = "__Secure-neon-auth.session_token"
	SessionDataCookie  = "__Secure-neon-auth.local.session_data"

	// Matches sessionDataTtl in lib/auth/server.ts.
	sessionDataTTL      = 60 * time.Second
	upstreamTimeout     = 5 * time.Second
	maxSessionBodyBytes = 1 << 20
)

var ErrUnavailable = errors.New("session check unavailable")

type User struct {
	ID   string
	Name string
}

type Session struct {
	User User
	// Minted is a fresh session_data cookie to send back, or nil when the
	// request's cookie was still valid.
	Minted *http.Cookie
}

type sessionPayload struct {
	Session *struct {
		ExpiresAt time.Time `json:"expiresAt"`
	} `json:"session"`
	User *struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"user"`
}

func (p sessionPayload) user() (User, bool) {
	if p.Session == nil || p.User == nil || p.User.ID == "" {
		return User{}, false
	}
	return User{ID: p.User.ID, Name: p.User.Name}, true
}

var (
	upstream = &http.Client{Timeout: upstreamTimeout}
	minting  singleflight.Group
)

// Current returns the request's session. ok is false when the request has no
// valid session; err is ErrUnavailable when Neon Auth could not be reached.
func Current(ctx context.Context, r *http.Request) (session Session, ok bool, err error) {
	config, err := env.Load()
	if err != nil {
		return Session{}, false, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	token, err := r.Cookie(SessionTokenCookie)
	if err != nil || token.Value == "" {
		return Session{}, false, nil
	}
	if user, ok := userFromCookie(r, config.NeonAuthCookieSecret); ok {
		return Session{User: user}, true, nil
	}
	// A page load can fire many requests with the same expired cookie; they
	// share one upstream call.
	result, err, _ := minting.Do(token.Value, func() (any, error) {
		return mint(ctx, config, token.Value)
	})
	if err != nil {
		return Session{}, false, err
	}
	session, ok = result.(Session)
	return session, ok && session.User.ID != "", nil
}

// userFromCookie verifies the session_data cookie, an HS256 JWT signed with
// the cookie secret.
func userFromCookie(r *http.Request, secret string) (User, bool) {
	cookie, err := r.Cookie(SessionDataCookie)
	if err != nil || cookie.Value == "" {
		return User{}, false
	}
	var claims struct {
		sessionPayload
		jwt.RegisteredClaims
	}
	_, err = jwt.ParseWithClaims(cookie.Value, &claims, func(*jwt.Token) (any, error) {
		return []byte(secret), nil
	}, jwt.WithValidMethods([]string{"HS256"}), jwt.WithExpirationRequired())
	if err != nil {
		return User{}, false
	}
	return claims.user()
}

// mint fetches the session for a token and signs it into a session_data
// cookie, like the SDK's mintSessionDataCookie.
func mint(ctx context.Context, config env.Config, token string) (Session, error) {
	body, err := fetchSession(ctx, config, token)
	if err != nil {
		return Session{}, err
	}
	var payload sessionPayload
	if err := json.Unmarshal(body, &payload); err != nil {
		return Session{}, fmt.Errorf("%w: invalid get-session JSON", ErrUnavailable)
	}
	user, ok := payload.user()
	if !ok {
		return Session{}, nil
	}

	now := time.Now()
	expiresAt := now.Add(sessionDataTTL)
	if payload.Session.ExpiresAt.Before(expiresAt) {
		expiresAt = payload.Session.ExpiresAt
	}
	var claims jwt.MapClaims
	if err := json.Unmarshal(body, &claims); err != nil {
		return Session{}, fmt.Errorf("%w: invalid get-session JSON", ErrUnavailable)
	}
	claims["iat"] = now.Unix()
	claims["exp"] = expiresAt.Unix()
	claims["sub"] = user.ID
	signed, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(config.NeonAuthCookieSecret))
	if err != nil {
		return Session{}, err
	}
	return Session{
		User: user,
		Minted: &http.Cookie{
			Name:     SessionDataCookie,
			Value:    signed,
			Path:     "/",
			MaxAge:   max(1, int(expiresAt.Sub(now).Seconds())),
			HttpOnly: true,
			Secure:   true,
			SameSite: http.SameSiteLaxMode,
		},
	}, nil
}

// Fresh asks Neon Auth for the session, bypassing the cookie cache, as the
// SDK's getSession({ query: { disableCookieCache: "true" } }) does for writes.
func Fresh(ctx context.Context, r *http.Request) (User, bool, error) {
	config, err := env.Load()
	if err != nil {
		return User{}, false, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	token, err := r.Cookie(SessionTokenCookie)
	if err != nil || token.Value == "" {
		return User{}, false, nil
	}
	request, cancel, err := sessionRequest(ctx, config, "?disableCookieCache=true")
	if err != nil {
		return User{}, false, err
	}
	defer cancel()
	request.Header.Set("Cookie", neonAuthCookies(r))
	if origin := requestOrigin(r); origin != "" {
		request.Header.Set("Origin", origin)
	}
	request.Header.Set("X-Neon-Auth-Proxy", "nextjs")
	body, err := readSession(request)
	if err != nil {
		return User{}, false, err
	}
	var payload sessionPayload
	if err := json.Unmarshal(body, &payload); err != nil {
		return User{}, false, fmt.Errorf("%w: invalid get-session JSON", ErrUnavailable)
	}
	user, ok := payload.user()
	return user, ok, nil
}

func sessionRequest(ctx context.Context, config env.Config, query string) (*http.Request, context.CancelFunc, error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), upstreamTimeout)
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, config.NeonAuthBaseURL+"/get-session"+query, nil)
	if err != nil {
		cancel()
		return nil, nil, err
	}
	return request, cancel, nil
}

func fetchSession(ctx context.Context, config env.Config, token string) ([]byte, error) {
	request, cancel, err := sessionRequest(ctx, config, "")
	if err != nil {
		return nil, err
	}
	defer cancel()
	request.Header.Set("Cookie", SessionTokenCookie+"="+token)
	return readSession(request)
}

func readSession(request *http.Request) ([]byte, error) {
	response, err := upstream.Do(request)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%w: get-session returned %d", ErrUnavailable, response.StatusCode)
	}
	var body bytes.Buffer
	if _, err := body.ReadFrom(http.MaxBytesReader(nil, response.Body, maxSessionBodyBytes)); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	if trimmed := strings.TrimSpace(body.String()); trimmed == "" || trimmed == "null" {
		return []byte("null"), nil
	}
	return body.Bytes(), nil
}

func neonAuthCookies(r *http.Request) string {
	var cookies []string
	for _, cookie := range r.Cookies() {
		if strings.HasPrefix(cookie.Name, "__Secure-neon-auth") {
			cookies = append(cookies, cookie.Name+"="+cookie.Value)
		}
	}
	return strings.Join(cookies, "; ")
}

// requestOrigin is the Origin header, else the origin of the Referer, as in the
// SDK's Next.js context.
func requestOrigin(r *http.Request) string {
	if origin := r.Header.Get("Origin"); origin != "" {
		return origin
	}
	if referer := r.Header.Get("Referer"); referer != "" {
		parts := strings.SplitN(referer, "/", 4)
		return strings.Join(parts[:min(3, len(parts))], "/")
	}
	return ""
}

// ExpiredSessionData deletes a session_data cookie left without a token.
func ExpiredSessionData() *http.Cookie {
	return &http.Cookie{
		Name:     SessionDataCookie,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	}
}
