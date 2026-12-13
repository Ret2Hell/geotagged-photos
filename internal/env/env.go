// Package env reads the server configuration that Go route handlers share with
// lib/env.ts. Go handlers read the process environment directly: Next.js does
// not inline next.config values into them.
package env

import (
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
)

type Config struct {
	DatabaseURL          string
	NeonAuthBaseURL      string
	NeonAuthCookieSecret string
}

// Load validates the configuration once per process. Validation is lazy so a
// missing variable fails the requests that need it instead of server startup.
var Load = sync.OnceValues(func() (Config, error) {
	config := Config{
		DatabaseURL:          value("DATABASE_URL"),
		NeonAuthBaseURL:      strings.TrimRight(value("NEON_AUTH_BASE_URL"), "/"),
		NeonAuthCookieSecret: value("NEON_AUTH_COOKIE_SECRET"),
	}
	if err := requireURL("DATABASE_URL", config.DatabaseURL, "postgres", "postgresql"); err != nil {
		return Config{}, err
	}
	if err := requireURL("NEON_AUTH_BASE_URL", config.NeonAuthBaseURL, "https"); err != nil {
		return Config{}, err
	}
	if len(config.NeonAuthCookieSecret) < 32 {
		return Config{}, fmt.Errorf("NEON_AUTH_COOKIE_SECRET must be at least 32 characters")
	}
	return config, nil
})

func value(name string) string {
	return strings.TrimSpace(os.Getenv(name))
}

func requireURL(name, raw string, schemes ...string) error {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" {
		return fmt.Errorf("%s must be a URL", name)
	}
	for _, scheme := range schemes {
		if parsed.Scheme == scheme {
			return nil
		}
	}
	return fmt.Errorf("%s must use %s", name, strings.Join(schemes, " or "))
}
