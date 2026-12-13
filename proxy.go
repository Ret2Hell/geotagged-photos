package proxy

import (
	"net/http"
	"strings"

	"github.com/Ret2Hell/geotagged-photos/internal/auth"
	"nextjs.org/go/proxy"
)

// Go API routes check the session themselves, refreshing the cookie for reads
// (auth.ReadUser), so the proxy skips them and their requests avoid a proxy
// round trip: tiles, a photo's details and comments, starting and cancelling
// uploads, and the cleanup job. The TypeScript description and upload
// completion routes still go through it.
var Config = proxy.Config{
	Matcher: []proxy.Matcher{
		{Source: "/((?!_next/static|_next/image|favicon.ico|api/tiles/|api/photos/[^/]+(?:/comments)?$|api/uploads(?:/[^/]+)?$|api/cron/).*)"},
	},
}

const loginPath = "/auth/sign-in"

// Routes that never redirect to sign-in: the Neon Auth SDK's defaults (those
// this app can reach) plus the API, which answers 401 itself.
var publicRoutes = []string{
	"/api",
	"/auth/callback",
	"/auth/sign-in",
	"/auth/sign-up",
	"/auth/sign-out",
	"/auth/error",
	"/auth/redirect",
}

// Proxy keeps Neon Auth's signed session cookie fresh, as the SDK middleware
// did: pages and routes can then read the session locally. Signed-out visitors
// to app pages are sent to sign in.
func Proxy(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Path
	if isWithin(path, loginPath) {
		proxy.Next(w)
		return
	}
	session, signedIn, err := auth.Current(r.Context(), r)
	if err == nil && session.Minted != nil {
		// Also updates the cookie the page or route reads with cookies().
		http.SetCookie(w, session.Minted)
	}
	if signedIn || isPublic(path) {
		headers := r.Header.Clone()
		headers.Set("Host", r.Host)
		headers.Set("X-Neon-Auth-Middleware", "true")
		proxy.Next(w, proxy.WithRequestHeaders(headers))
		return
	}

	if _, err := r.Cookie(auth.SessionTokenCookie); err != nil {
		if _, err := r.Cookie(auth.SessionDataCookie); err == nil {
			http.SetCookie(w, auth.ExpiredSessionData())
		}
	}
	login := loginPath
	if r.URL.RawQuery != "" {
		login += "?" + r.URL.RawQuery
	}
	http.Redirect(w, r, login, http.StatusTemporaryRedirect)
}

func isPublic(path string) bool {
	for _, route := range publicRoutes {
		if isWithin(path, route) {
			return true
		}
	}
	return false
}

func isWithin(path, route string) bool {
	return path == route || strings.HasPrefix(path, route+"/")
}
